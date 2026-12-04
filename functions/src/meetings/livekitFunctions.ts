import { FieldValue } from 'firebase-admin/firestore';
import { defineSecret } from 'firebase-functions/params';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { AccessToken } from 'livekit-server-sdk';
import { z } from 'zod';
import { db, requireApprovedCaller } from '../shared/auth';
import { createSystemNotification } from '../shared/audit';

const livekitApiKey = defineSecret('LIVEKIT_API_KEY');
const livekitApiSecret = defineSecret('LIVEKIT_API_SECRET');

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

export const createMeeting = onCall(async (request) => {
  const caller = await requireApprovedCaller(request);
  const data = createMeetingSchema.parse(request.data);

  if (data.projectId) {
    const memberSnap = await db
      .collection('projects')
      .doc(data.projectId)
      .collection('members')
      .doc(caller.uid)
      .get();
    if (!memberSnap.exists || memberSnap.data()?.status !== 'active') {
      throw new HttpsError('permission-denied', 'Must be an active project member to schedule a project meeting.');
    }
  }

  if (data.groupId) {
    const memberSnap = await db
      .collection('studyGroups')
      .doc(data.groupId)
      .collection('members')
      .doc(caller.uid)
      .get();
    if (!memberSnap.exists || memberSnap.data()?.status !== 'active') {
      throw new HttpsError('permission-denied', 'Must be an active study group member to schedule a group meeting.');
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

  return { meetingId: meetingRef.id, roomName };
});

export const generateLiveKitToken = onCall(
  { secrets: [livekitApiKey, livekitApiSecret] },
  async (request) => {
    const caller = await requireApprovedCaller(request);
    const { meetingId } = meetingIdSchema.parse(request.data);

    const key = livekitApiKey.value();
    const secret = livekitApiSecret.value();
    if (!key || !secret) {
      throw new HttpsError(
        'failed-precondition',
        'LiveKit server secrets (LIVEKIT_API_KEY, LIVEKIT_API_SECRET) are not configured.'
      );
    }

    const meetingSnap = await db.collection('meetings').doc(meetingId).get();
    if (!meetingSnap.exists) {
      throw new HttpsError('not-found', 'Meeting not found.');
    }
    const meeting = meetingSnap.data()!;
    if (meeting.status === 'ended') {
      throw new HttpsError('failed-precondition', 'This meeting has already ended.');
    }

    let authorized = meeting.hostId === caller.uid || (meeting.invitedUserIds ?? []).includes(caller.uid);

    if (!authorized && meeting.projectId) {
      const m = await db
        .collection('projects')
        .doc(meeting.projectId)
        .collection('members')
        .doc(caller.uid)
        .get();
      authorized = m.exists && m.data()?.status === 'active';
    }

    if (!authorized && meeting.groupId) {
      const m = await db
        .collection('studyGroups')
        .doc(meeting.groupId)
        .collection('members')
        .doc(caller.uid)
        .get();
      authorized = m.exists && m.data()?.status === 'active';
    }

    if (!authorized) {
      throw new HttpsError('permission-denied', 'You are not authorized to join this meeting.');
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
    });

    if (meeting.status === 'scheduled' && meeting.hostId === caller.uid) {
      await meetingSnap.ref.update({ status: 'live' });
    }

    return {
      token: await at.toJwt(),
      roomName: meeting.liveKitRoomName,
    };
  }
);

export const endMeeting = onCall(async (request) => {
  const caller = await requireApprovedCaller(request);
  const { meetingId } = meetingIdSchema.parse(request.data);
  const ref = db.collection('meetings').doc(meetingId);
  const snap = await ref.get();
  if (!snap.exists) throw new HttpsError('not-found', 'Meeting not found.');

  if (snap.data()?.hostId !== caller.uid && caller.role !== 'super_admin') {
    throw new HttpsError('permission-denied', 'Only the meeting host can end this meeting.');
  }

  await ref.update({ status: 'ended' });
  return { ok: true };
});
