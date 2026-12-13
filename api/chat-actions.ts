import type { VercelRequest, VercelResponse } from '@vercel/node';
import { FieldValue } from 'firebase-admin/firestore';
import { z } from 'zod';
import {
  ApiError,
  createSystemNotification,
  getAdminServices,
  handleApiError,
  requireApprovedCaller,
} from './_lib/firebaseAdmin';

const actionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('notifyChatRequest'),
    requestId: z.string().min(1),
    event: z.enum(['sent', 'accepted', 'declined', 'canceled']),
  }),
  z.object({
    action: z.literal('removeConnection'),
    targetUid: z.string().min(1),
  }),
]);

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const caller = await requireApprovedCaller(req);
    const parsed = actionSchema.parse(req.body ?? {});
    const { db } = getAdminServices();

    if (parsed.action === 'notifyChatRequest') {
      const reqSnap = await db.collection('chatRequests').doc(parsed.requestId).get();
      if (!reqSnap.exists) {
        throw new ApiError(404, 'Chat request not found.');
      }
      const reqData = reqSnap.data()!;
      const fromUid = String(reqData.fromUid ?? '');
      const toUid = String(reqData.toUid ?? '');
      const fromName = String(reqData.fromName ?? 'A student');
      const toName = String(reqData.toName ?? 'A student');

      if ((parsed.event === 'sent' || parsed.event === 'canceled') && caller.uid !== fromUid) {
        throw new ApiError(403, 'Only the request sender can trigger this notification.');
      }
      if ((parsed.event === 'accepted' || parsed.event === 'declined') && caller.uid !== toUid) {
        throw new ApiError(403, 'Only the request recipient can trigger this notification.');
      }

      const recipientId = parsed.event === 'sent' || parsed.event === 'canceled' ? toUid : fromUid;
      const typeMap = {
        sent: 'chat_request',
        accepted: 'chat_request_accepted',
        declined: 'chat_request_declined',
        canceled: 'chat_request_canceled',
      } as const;
      const notifType = typeMap[parsed.event];

      // Avoid duplicate unread notifications for the same request & event
      const existing = await db
        .collection('notifications')
        .where('recipientId', '==', recipientId)
        .where('type', '==', notifType)
        .where('targetId', '==', parsed.requestId)
        .where('read', '==', false)
        .limit(1)
        .get();

      if (existing.empty) {
        const copy = {
          sent: {
            title: 'New Chat Request',
            body: `${fromName} sent you a chat request.`,
          },
          accepted: {
            title: 'Chat Request Accepted',
            body: `${toName} accepted your chat request. You can now message each other.`,
          },
          declined: {
            title: 'Chat Request Declined',
            body: `${toName} declined your chat request.`,
          },
          canceled: {
            title: 'Chat Request Canceled',
            body: `${fromName} canceled their pending chat request.`,
          },
        }[parsed.event];

        await createSystemNotification({
          recipientId,
          type: notifType,
          title: copy.title,
          body: copy.body,
          targetType: 'chat_request',
          targetId: parsed.requestId,
        });
      }

      return res.json({ ok: true });
    }

    if (parsed.action === 'removeConnection') {
      const targetUid = parsed.targetUid;
      if (targetUid === caller.uid) {
        throw new ApiError(400, 'Cannot remove connection with yourself.');
      }

      const batch = db.batch();
      batch.update(db.collection('users').doc(caller.uid), {
        connectionIds: FieldValue.arrayRemove(targetUid),
        updatedAt: FieldValue.serverTimestamp(),
      });
      batch.update(db.collection('users').doc(targetUid), {
        connectionIds: FieldValue.arrayRemove(caller.uid),
        updatedAt: FieldValue.serverTimestamp(),
      });

      const reqIds = [`${caller.uid}_${targetUid}`, `${targetUid}_${caller.uid}`];
      for (const reqId of reqIds) {
        const snap = await db.collection('chatRequests').doc(reqId).get();
        if (snap.exists && snap.data()?.status === 'accepted') {
          batch.delete(snap.ref);
        }
      }

      await batch.commit();
      return res.json({ ok: true });
    }

    return res.status(400).json({ error: 'Unsupported action.' });
  } catch (err) {
    return handleApiError(res, err);
  }
}
