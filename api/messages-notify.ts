import type { VercelRequest, VercelResponse } from '@vercel/node';
import { z } from 'zod';
import {
  ApiError,
  createSystemNotification,
  getAdminServices,
  handleApiError,
  requireApprovedCaller,
} from './_lib/firebaseAdmin';

const notifySchema = z.object({
  conversationId: z.string().min(1),
  preview: z.string().max(120),
});

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const caller = await requireApprovedCaller(req);
    const { conversationId, preview } = notifySchema.parse(req.body ?? {});
    const { db } = getAdminServices();

    const convSnap = await db.collection('conversations').doc(conversationId).get();
    if (!convSnap.exists) throw new ApiError(404, 'Conversation not found.');
    const conv = convSnap.data()!;

    const participants = (conv.participantIds as string[] | undefined) ?? [];
    if (!participants.includes(caller.uid) && caller.role !== 'super_admin') {
      throw new ApiError(403, 'You are not a participant in this conversation.');
    }

    const recipients = participants.filter((id) => id !== caller.uid);
    await Promise.all(
      recipients.map((recipientId) =>
        createSystemNotification({
          recipientId,
          type: conv.type === 'group' ? 'new_group_message' : 'new_direct_message',
          title: conv.type === 'group' ? conv.title || 'New Group Message' : 'New Direct Message',
          body: preview || 'Sent an attachment',
          targetType: 'conversation',
          targetId: conversationId,
        })
      )
    );

    return res.json({ notified: recipients.length });
  } catch (err) {
    return handleApiError(res, err);
  }
}
