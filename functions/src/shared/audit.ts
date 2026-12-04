import { FieldValue } from 'firebase-admin/firestore';
import { db } from './auth';

export interface AuditEntry {
  actorId: string;
  action: string;
  targetType: string;
  targetId: string;
  scope: 'global' | 'school';
  schoolId?: string;
  metadata?: Record<string, unknown>;
}

export async function writeAuditLog(entry: AuditEntry): Promise<void> {
  await db.collection('auditLogs').add({
    ...entry,
    createdAt: FieldValue.serverTimestamp(),
  });
}

export async function createSystemNotification(params: {
  recipientId: string;
  type: string;
  title: string;
  body: string;
  targetType?: string;
  targetId?: string;
}): Promise<void> {
  await db.collection('notifications').add({
    ...params,
    read: false,
    createdAt: FieldValue.serverTimestamp(),
  });
}
