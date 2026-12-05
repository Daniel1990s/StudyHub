import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createSystemNotification, getAdminServices, handleApiError } from './_lib/firebaseAdmin.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  try {
    // Optional CRON_SECRET verification when invoked by Vercel Cron
    const cronSecret = process.env.CRON_SECRET;
    if (cronSecret && req.headers.authorization !== `Bearer ${cronSecret}`) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const { db } = getAdminServices();
    const now = new Date();
    const in24h = new Date(now.getTime() + 24 * 60 * 60 * 1000);

    const upcomingEvents = await db
      .collection('events')
      .where('startAt', '>=', now)
      .where('startAt', '<=', in24h)
      .limit(100)
      .get();

    let sent = 0;
    for (const docSnap of upcomingEvents.docs) {
      const ev = docSnap.data();
      if (ev.createdBy) {
        await createSystemNotification({
          recipientId: ev.createdBy,
          type: 'deadline_reminder',
          title: 'Upcoming Reminder',
          body: `"${ev.title}" is scheduled within the next 24 hours.`,
          targetType: 'calendar',
          targetId: docSnap.id,
        });
        sent += 1;
      }
    }

    return res.json({ remindersSent: sent });
  } catch (err) {
    return handleApiError(res, err);
  }
}
