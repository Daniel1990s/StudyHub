import { onDocumentCreated } from 'firebase-functions/v2/firestore';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { db } from '../shared/auth';
import { createSystemNotification } from '../shared/audit';

export const onChatMessageCreated = onDocumentCreated(
  'conversations/{conversationId}/messages/{messageId}',
  async (event) => {
    const msg = event.data?.data();
    if (!msg) return;

    const convSnap = await db.collection('conversations').doc(event.params.conversationId).get();
    if (!convSnap.exists) return;
    const conv = convSnap.data()!;

    const recipients = (conv.participantIds as string[] | undefined)?.filter((id) => id !== msg.senderId) ?? [];
    for (const recipientId of recipients) {
      await createSystemNotification({
        recipientId,
        type: conv.type === 'group' ? 'new_group_message' : 'new_direct_message',
        title: conv.type === 'group' ? conv.title || 'New Group Message' : 'New Direct Message',
        body: (msg.text as string)?.slice(0, 120) || 'Sent an attachment',
        targetType: 'conversation',
        targetId: event.params.conversationId,
      });
    }
  }
);

export const sendDeadlineReminders = onSchedule('every 24 hours', async () => {
  const now = new Date();
  const in24h = new Date(now.getTime() + 24 * 60 * 60 * 1000);

  const upcomingEvents = await db
    .collection('events')
    .where('startAt', '>=', now)
    .where('startAt', '<=', in24h)
    .limit(100)
    .get();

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
    }
  }
});
