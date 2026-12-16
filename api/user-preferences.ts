import type { VercelRequest, VercelResponse } from '@vercel/node';
import { FieldValue } from 'firebase-admin/firestore';
import { z } from 'zod';
import {
  getAdminServices,
  handleApiError,
  requireApprovedCaller,
} from './_lib/firebaseAdmin';

const preferencesSchema = z
  .object({
    messagingPrivacy: z.enum(['everyone', 'school', 'connections', 'nobody']).optional(),
    profileVisibility: z.enum(['public', 'school', 'private']).optional(),
    homeLayout: z.enum(['chats_first', 'dashboard_first', 'hybrid']).optional(),
    showSchool: z.boolean().optional(),
    onlineStatusPreference: z.boolean().optional(),
    lastSeenVisibility: z.boolean().optional(),
    readReceipts: z.boolean().optional(),
    groupAddPrivacy: z.enum(['everyone', 'school', 'connections', 'nobody']).optional(),
    notificationSounds: z.boolean().optional(),
    notificationPreviews: z.boolean().optional(),
    messageNotifications: z.boolean().optional(),
    meetingNotifications: z.boolean().optional(),
    communityNotifications: z.boolean().optional(),
    allowDiscovery: z.boolean().optional(),
    showActivity: z.boolean().optional(),
  })
  .strict();

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const caller = await requireApprovedCaller(req);
    const parsed = preferencesSchema.parse(req.body ?? {});

    if (Object.keys(parsed).length === 0) {
      return res.json({ ok: true });
    }

    const { db } = getAdminServices();
    await db
      .collection('users')
      .doc(caller.uid)
      .set(
        {
          ...parsed,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );

    return res.json({ ok: true, updated: parsed });
  } catch (err) {
    return handleApiError(res, err);
  }
}
