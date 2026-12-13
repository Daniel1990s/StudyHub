import type { VercelRequest, VercelResponse } from '@vercel/node';
import { FieldValue } from 'firebase-admin/firestore';
import { z } from 'zod';
import {
  ApiError,
  getAdminServices,
  handleApiError,
  requireApprovedCaller,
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
    const { conversationId } = notifySchema.parse(req.body ?? {});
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
    }

    return res.json({ updated: recipients.length });
  } catch (err) {
    return handleApiError(res, err);
  }
}
