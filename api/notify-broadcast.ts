import type { VercelRequest, VercelResponse } from '@vercel/node';
import { FieldValue } from 'firebase-admin/firestore';
import { z } from 'zod';
import { ApiError, getAdminServices, handleApiError, requireApprovedCaller, sendPushToUsers } from './_lib/firebaseAdmin';

const broadcastSchema = z.object({
  type: z.enum(['announcement', 'poll', 'meeting', 'resource', 'event', 'project', 'study_group']),
  title: z.string().trim().min(1).max(160),
  body: z.string().trim().min(1).max(300),
  scope: z.enum(['global', 'school']),
  schoolId: z.string().nullable().optional(),
  targetType: z.string().min(1),
  targetId: z.string().min(1),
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
    const data = broadcastSchema.parse(req.body ?? {});
    const { db } = getAdminServices();

    if (data.type === 'announcement' || data.type === 'meeting') {
      if (caller.role !== 'super_admin' && caller.role !== 'school_admin') {
        throw new ApiError(403, 'Admin privileges required.');
      }
    }

    const usersQuery =
      data.scope === 'school' && data.schoolId
        ? db
            .collection('users')
            .where('accountStatus', '==', 'approved')
            .where('schoolId', '==', data.schoolId)
            .limit(450)
        : db.collection('users').where('accountStatus', '==', 'approved').limit(450);

    const usersSnap = await usersQuery.get();
    const recipients = usersSnap.docs.filter((d) => d.id !== caller.uid);

    // Batch write notifications in chunks of 400
    for (let i = 0; i < recipients.length; i += 400) {
      const batch = db.batch();
      for (const u of recipients.slice(i, i + 400)) {
        const ref = db.collection('notifications').doc();
        batch.set(ref, {
          recipientId: u.id,
          type: `new_${data.type}`,
          title: data.title,
          body: data.body,
          targetType: data.targetType,
          targetId: data.targetId,
          read: false,
          createdAt: FieldValue.serverTimestamp(),
        });
      }
      await batch.commit();
    }

    await sendPushToUsers(
      recipients.map((u) => u.id),
      {
        title: data.title,
        body: data.body,
        data: {
          type: `new_${data.type}`,
          targetType: data.targetType,
          targetId: data.targetId,
        },
      }
    );

    return res.json({ notified: recipients.length });
  } catch (err) {
    return handleApiError(res, err);
  }
}
