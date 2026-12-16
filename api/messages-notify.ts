import type { VercelRequest, VercelResponse } from '@vercel/node';
import { FieldValue } from 'firebase-admin/firestore';
import { z } from 'zod';
import {
  ApiError,
  getAdminServices,
  handleApiError,
  requireApprovedCaller,
  sendPushToUsers,
} from './_lib/firebaseAdmin';

const notifySchema = z.object({
  conversationId: z.string().min(1),
  preview: z.string().max(120).optional(),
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
    const { conversationId, preview } = notifySchema.parse(req.body ?? {});
    const { db } = getAdminServices();

    const convRef = db.collection('conversations').doc(conversationId);
    const convSnap = await convRef.get();
    if (!convSnap.exists) throw new ApiError(404, 'Conversation not found.');
    const conv = convSnap.data()!;

    const participants = (conv.participantIds as string[] | undefined) ?? [];
    if (!participants.includes(caller.uid) && caller.role !== 'super_admin') {
      throw new ApiError(403, 'You are not a participant in this conversation.');
    }

    const recipients = participants.filter((id) => id !== caller.uid);
    if (recipients.length > 0) {
      const updates: Record<string, unknown> = {};
      for (const recipientId of recipients) {
        updates[`unreadCounts.${recipientId}`] = FieldValue.increment(1);
      }
      await convRef.update(updates);

      // Unarchive / restore deleted thread on incoming message unless muted
      await Promise.all(
        recipients.map(async (recipientId) => {
          const prefRef = db.collection('conversationPreferences').doc(`${conversationId}_${recipientId}`);
          const prefSnap = await prefRef.get();
          if (!prefSnap.exists) return;
          const pref = prefSnap.data() ?? {};
          const patch: Record<string, unknown> = {};
          if (pref.isArchived === true && pref.isMuted !== true) {
            patch.isArchived = false;
          }
          if (pref.isDeleted === true) {
            patch.isDeleted = false;
          }
          if (Object.keys(patch).length > 0) {
            patch.updatedAt = FieldValue.serverTimestamp();
            await prefRef.set(patch, { merge: true });
          }
        })
      );

      const unmutedRecipients: string[] = [];
      await Promise.all(
        recipients.map(async (recipientId) => {
          const prefSnap = await db.collection('conversationPreferences').doc(`${conversationId}_${recipientId}`).get();
          if (!prefSnap.exists || prefSnap.data()?.isMuted !== true) {
            unmutedRecipients.push(recipientId);
          }
        })
      );
      if (unmutedRecipients.length > 0) {
        const senderSnap = await db.collection('users').doc(caller.uid).get();
        const senderName = String(senderSnap.data()?.fullName || 'New Message');
        const withPreview: string[] = [];
        const withoutPreview: string[] = [];
        await Promise.all(
          unmutedRecipients.map(async (recipientId) => {
            const rSnap = await db.collection('users').doc(recipientId).get();
            if (rSnap.data()?.notificationPreviews === false) {
              withoutPreview.push(recipientId);
            } else {
              withPreview.push(recipientId);
            }
          })
        );
        const title = conv.type === 'group' ? String(conv.title || 'Group Message') : senderName;
        if (withPreview.length > 0) {
          await sendPushToUsers(withPreview, {
            title,
            body: preview ? preview : 'Sent you a message',
            data: {
              type: 'new_message',
              targetType: 'message',
              targetId: conversationId,
            },
          });
        }
        if (withoutPreview.length > 0) {
          await sendPushToUsers(withoutPreview, {
            title,
            body: 'You have a new message',
            data: {
              type: 'new_message',
              targetType: 'message',
              targetId: conversationId,
            },
          });
        }
      }
    }

    return res.json({ updated: recipients.length });
  } catch (err) {
    return handleApiError(res, err);
  }
}
