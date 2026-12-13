import type { VercelRequest, VercelResponse } from '@vercel/node';
import { FieldValue } from 'firebase-admin/firestore';
import { AccessToken } from 'livekit-server-sdk';
import { z } from 'zod';
import {
  ApiError,
  createSystemNotification,
  getAdminServices,
  handleApiError,
  requireApprovedCaller,
} from './_lib/firebaseAdmin';

const createMeetingSchema = z.object({
  title: z.string().trim().min(3).max(100),
  description: z.string().trim().max(500).optional(),
  scope: z.enum(['global', 'school', 'project', 'study_group']).default('global'),
  projectId: z.string().optional(),
  groupId: z.string().optional(),
  invitedUserIds: z.array(z.string()).max(50).optional(),
  scheduledAt: z.string().min(1),
  duration: z.number().min(10).max(240),
});

const meetingIdSchema = z.object({
  meetingId: z.string().min(1),
});

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const caller = await requireApprovedCaller(req);
    const { action, ...payload } = req.body ?? {};
    const { db } = getAdminServices();

    if (action === 'createMeeting') {
      if (caller.role !== 'super_admin' && caller.role !== 'school_admin') {
        throw new ApiError(403, 'Only Super Admin and University Admins can schedule meetings.');
      }
      const data = createMeetingSchema.parse(payload);
      const effectiveScope = caller.role === 'super_admin' ? data.scope : data.scope === 'global' ? 'school' : data.scope;

      const userSnap = await db.collection('users').doc(caller.uid).get();
      const hostName = userSnap.data()?.fullName ?? 'Admin';
      const roomName = `studyhub-${Date.now()}-${caller.uid.slice(0, 6)}`;

      const meetingRef = await db.collection('meetings').add({
        title: data.title,
        description: data.description ?? '',
        hostId: caller.uid,
        hostName,
        scope: effectiveScope,
        projectId: data.projectId ?? null,
        groupId: data.groupId ?? null,
        schoolId: caller.schoolId ?? null,
        invitedUserIds: Array.from(new Set([caller.uid, ...(data.invitedUserIds ?? [])])),
        scheduledAt: new Date(data.scheduledAt),
        duration: data.duration,
        liveKitRoomName: roomName,
        status: 'scheduled',
        createdAt: FieldValue.serverTimestamp(),
      });

      // Also create a calendar event for global/school meetings so it appears on Calendar & Home
      if (effectiveScope === 'global' || effectiveScope === 'school') {
        await db.collection('events').add({
          title: data.title,
          description: data.description ?? '',
          eventType: 'meeting',
          startAt: new Date(data.scheduledAt),
          endAt: null,
          scope: effectiveScope,
          schoolId: caller.schoolId ?? null,
          createdBy: caller.uid,
          createdAt: FieldValue.serverTimestamp(),
        });
      }

      // Notify invited or scoped users
      if (effectiveScope === 'global' || effectiveScope === 'school') {
        const usersQuery =
          effectiveScope === 'school' && caller.schoolId
            ? db
                .collection('users')
                .where('accountStatus', '==', 'approved')
                .where('schoolId', '==', caller.schoolId)
                .limit(300)
            : db.collection('users').where('accountStatus', '==', 'approved').limit(300);

        const usersSnap = await usersQuery.get();
        const batch = db.batch();
        for (const u of usersSnap.docs) {
          if (u.id === caller.uid) continue;
          const nRef = db.collection('notifications').doc();
          batch.set(nRef, {
            recipientId: u.id,
            type: 'meeting_invitation',
            title: 'New Meeting Scheduled',
            body: `${hostName} scheduled "${data.title}".`,
            targetType: 'meeting',
            targetId: meetingRef.id,
            read: false,
            createdAt: FieldValue.serverTimestamp(),
          });
        }
        await batch.commit();
      } else {
        for (const recipientId of data.invitedUserIds ?? []) {
          if (recipientId !== caller.uid) {
            await createSystemNotification({
              recipientId,
              type: 'meeting_invitation',
              title: 'Meeting Invitation',
              body: `${hostName} invited you to "${data.title}".`,
              targetType: 'meeting',
              targetId: meetingRef.id,
            });
          }
        }
      }

      return res.json({ meetingId: meetingRef.id, roomName });
    }

    if (action === 'generateLiveKitToken') {
      const { meetingId } = meetingIdSchema.parse(payload);
      const key = process.env.LIVEKIT_API_KEY;
      const secret = process.env.LIVEKIT_API_SECRET;

      const meetingSnap = await db.collection('meetings').doc(meetingId).get();
      if (!meetingSnap.exists) throw new ApiError(404, 'Meeting not found.');
      const meeting = meetingSnap.data()!;
      if (meeting.status === 'ended') throw new ApiError(400, 'This meeting has already ended.');

      let authorized =
        caller.role === 'super_admin' ||
        meeting.scope === 'global' ||
        (meeting.scope === 'school' && meeting.schoolId && meeting.schoolId === caller.schoolId) ||
        meeting.hostId === caller.uid ||
        (meeting.invitedUserIds ?? []).includes(caller.uid);

      if (!authorized && meeting.projectId) {
        const m = await db.collection('projects').doc(meeting.projectId).collection('members').doc(caller.uid).get();
        authorized = m.exists && m.data()?.status === 'active';
      }
      if (!authorized && meeting.groupId) {
        const m = await db.collection('studyGroups').doc(meeting.groupId).collection('members').doc(caller.uid).get();
        authorized = m.exists && m.data()?.status === 'active';
      }
      if (!authorized) throw new ApiError(403, 'You are not authorized to join this meeting.');

      const isHost = meeting.hostId === caller.uid;
      if (meeting.status === 'scheduled' && (isHost || caller.role === 'super_admin' || caller.role === 'school_admin')) {
        await meetingSnap.ref.update({ status: 'live' });
      }

      if (!key || !secret) {
        return res.json({ provider: 'vdo', roomName: meeting.liveKitRoomName, isHost });
      }

      const userSnap = await db.collection('users').doc(caller.uid).get();
      const participantName = userSnap.data()?.fullName ?? 'Student';

      const at = new AccessToken(key, secret, {
        identity: caller.uid,
        name: participantName,
        ttl: '2h',
      });
      at.addGrant({
        roomJoin: true,
        room: meeting.liveKitRoomName,
        canPublish: true,
        canSubscribe: true,
        canPublishData: true,
        roomAdmin: isHost,
      });

      return res.json({ provider: 'livekit', token: await at.toJwt(), roomName: meeting.liveKitRoomName, isHost });
    }

    if (action === 'endMeeting') {
      const { meetingId } = meetingIdSchema.parse(payload);
      const ref = db.collection('meetings').doc(meetingId);
      const snap = await ref.get();
      if (!snap.exists) throw new ApiError(404, 'Meeting not found.');
      if (snap.data()?.hostId !== caller.uid && caller.role !== 'super_admin') {
        throw new ApiError(403, 'Only the meeting host or Super Admin can end this meeting.');
      }
      await ref.update({ status: 'ended' });
      return res.json({ ok: true });
    }

    if (action === 'deleteMeeting') {
      if (caller.role !== 'super_admin') {
        throw new ApiError(403, 'Only Super Admin can delete meetings.');
      }
      const { meetingId } = meetingIdSchema.parse(payload);
      const ref = db.collection('meetings').doc(meetingId);
      const snap = await ref.get();
      if (!snap.exists) throw new ApiError(404, 'Meeting not found.');
      await ref.delete();
      return res.json({ ok: true });
    }

    throw new ApiError(400, 'Unknown action.');
  } catch (err) {
    return handleApiError(res, err);
  }
}
