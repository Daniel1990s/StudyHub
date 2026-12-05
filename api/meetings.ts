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
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const caller = await requireApprovedCaller(req);
    const { action, ...payload } = req.body ?? {};
    const { db } = getAdminServices();

    if (action === 'createMeeting') {
      const data = createMeetingSchema.parse(payload);
      if (caller.role !== 'super_admin') {
        if (data.projectId) {
          const m = await db.collection('projects').doc(data.projectId).collection('members').doc(caller.uid).get();
          if (!m.exists || m.data()?.status !== 'active') {
            throw new ApiError(403, 'Must be an active project member.');
          }
        }
        if (data.groupId) {
          const m = await db.collection('studyGroups').doc(data.groupId).collection('members').doc(caller.uid).get();
          if (!m.exists || m.data()?.status !== 'active') {
            throw new ApiError(403, 'Must be an active study group member.');
          }
        }
      }

      const userSnap = await db.collection('users').doc(caller.uid).get();
      const hostName = userSnap.data()?.fullName ?? 'Student';
      const roomName = `studyhub-${Date.now()}-${caller.uid.slice(0, 6)}`;

      const meetingRef = await db.collection('meetings').add({
        title: data.title,
        description: data.description ?? '',
        hostId: caller.uid,
        hostName,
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

      return res.json({ meetingId: meetingRef.id, roomName });
    }

    if (action === 'generateLiveKitToken') {
      const { meetingId } = meetingIdSchema.parse(payload);
      const key = process.env.LIVEKIT_API_KEY;
      const secret = process.env.LIVEKIT_API_SECRET;
      if (!key || !secret) {
        throw new ApiError(503, 'LiveKit server secrets (LIVEKIT_API_KEY, LIVEKIT_API_SECRET) are not configured.');
      }

      const meetingSnap = await db.collection('meetings').doc(meetingId).get();
      if (!meetingSnap.exists) throw new ApiError(404, 'Meeting not found.');
      const meeting = meetingSnap.data()!;
      if (meeting.status === 'ended') throw new ApiError(400, 'This meeting has already ended.');

      let authorized =
        caller.role === 'super_admin' ||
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
      });

      if (meeting.status === 'scheduled' && meeting.hostId === caller.uid) {
        await meetingSnap.ref.update({ status: 'live' });
      }

      return res.json({ token: await at.toJwt(), roomName: meeting.liveKitRoomName });
    }

    if (action === 'endMeeting') {
      const { meetingId } = meetingIdSchema.parse(payload);
      const ref = db.collection('meetings').doc(meetingId);
      const snap = await ref.get();
      if (!snap.exists) throw new ApiError(404, 'Meeting not found.');
      if (snap.data()?.hostId !== caller.uid && caller.role !== 'super_admin') {
        throw new ApiError(403, 'Only the meeting host can end this meeting.');
      }
      await ref.update({ status: 'ended' });
      return res.json({ ok: true });
    }

    throw new ApiError(400, 'Unknown action.');
  } catch (err) {
    return handleApiError(res, err);
  }
}
