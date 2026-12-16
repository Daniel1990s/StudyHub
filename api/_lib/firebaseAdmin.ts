import { cert, getApp, getApps, initializeApp, type ServiceAccount } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';
import type { VercelRequest, VercelResponse } from '@vercel/node';

function initAdmin() {
  if (getApps().length > 0) return getApp();

  const rawKey = process.env.FIREBASE_SERVICE_ACCOUNT_KEY;
  if (!rawKey) {
    throw new Error('FIREBASE_SERVICE_ACCOUNT_KEY environment variable is not configured.');
  }

  let serviceAccount: ServiceAccount;
  try {
    const jsonStr = rawKey.trim().startsWith('{')
      ? rawKey
      : Buffer.from(rawKey, 'base64').toString('utf8');
    serviceAccount = JSON.parse(jsonStr) as ServiceAccount;
  } catch {
    throw new Error('FIREBASE_SERVICE_ACCOUNT_KEY must be valid JSON or base64-encoded JSON.');
  }

  return initializeApp({
    credential: cert(serviceAccount),
  });
}

export function getAdminServices() {
  const app = initAdmin();
  return {
    db: getFirestore(app),
    auth: getAuth(app),
  };
}

export type UserRole = 'super_admin' | 'school_admin' | 'department_admin' | 'project_leader' | 'student';
export type AccountStatus = 'pending' | 'approved' | 'rejected' | 'suspended';

export interface CallerContext {
  uid: string;
  role: UserRole;
  schoolId?: string;
  department?: string;
  accountStatus: AccountStatus;
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function requireApprovedCaller(req: VercelRequest): Promise<CallerContext> {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    throw new ApiError(401, 'Authentication is required.');
  }
  const token = header.slice('Bearer '.length).trim();
  const { auth, db } = getAdminServices();

  const decoded = await auth.verifyIdToken(token);
  if (!decoded.email_verified) {
    throw new ApiError(403, 'Email verification is required.');
  }

  const userSnap = await db.collection('users').doc(decoded.uid).get();
  if (!userSnap.exists) {
    throw new ApiError(403, 'User profile not found.');
  }
  const data = userSnap.data()!;
  const role = (decoded.role as UserRole | undefined) ?? (data.role as UserRole) ?? 'student';
  const accountStatus =
    (decoded.accountStatus as AccountStatus | undefined) ?? (data.accountStatus as AccountStatus) ?? 'pending';
  const schoolId = (decoded.schoolId as string | undefined) ?? (data.schoolId as string | undefined);
  const department = (decoded.department as string | undefined) ?? (data.department as string | undefined);

  if (accountStatus !== 'approved') {
    throw new ApiError(403, 'Approved account status is required.');
  }

  return { uid: decoded.uid, role, schoolId, department, accountStatus };
}

export async function requireSuperAdmin(req: VercelRequest): Promise<CallerContext> {
  const caller = await requireApprovedCaller(req);
  if (caller.role !== 'super_admin') {
    throw new ApiError(403, 'Super Admin privileges required.');
  }
  return caller;
}

export async function requireAdminForSchool(req: VercelRequest, targetSchoolId: string): Promise<CallerContext> {
  const caller = await requireApprovedCaller(req);
  if (caller.role === 'super_admin') return caller;
  if (caller.role === 'school_admin' && caller.schoolId === targetSchoolId) return caller;
  throw new ApiError(403, 'You are not authorized to administer this school.');
}

export async function requireAdminForDepartment(
  req: VercelRequest,
  targetSchoolId: string,
  targetDepartment: string
): Promise<CallerContext> {
  const caller = await requireApprovedCaller(req);
  if (caller.role === 'super_admin') return caller;
  if (caller.role === 'school_admin' && caller.schoolId === targetSchoolId) return caller;
  if (
    caller.role === 'department_admin' &&
    caller.schoolId === targetSchoolId &&
    caller.department?.trim().toLowerCase() === targetDepartment.trim().toLowerCase()
  ) {
    return caller;
  }
  throw new ApiError(403, 'You are not authorized to administer this department.');
}

export async function writeAuditLog(entry: {
  actorId: string;
  action: string;
  targetType: string;
  targetId: string;
  scope: 'global' | 'school';
  schoolId?: string;
  department?: string;
  metadata?: Record<string, unknown>;
}) {
  const { db } = getAdminServices();
  await db.collection('auditLogs').add({
    ...entry,
    createdAt: FieldValue.serverTimestamp(),
  });
}

export async function sendPushToUsers(
  recipientIds: string[],
  payload: {
    title: string;
    body: string;
    data?: Record<string, string>;
  }
) {
  if (recipientIds.length === 0) return;
  try {
    const app = initAdmin();
    const db = getFirestore(app);
    const messaging = getMessaging(app);

    const tokenEntries: Array<{ uid: string; docId: string; token: string }> = [];
    for (let i = 0; i < recipientIds.length; i += 25) {
      const chunk = recipientIds.slice(i, i + 25);
      const snaps = await Promise.all(
        chunk.map((uid) => db.collection('users').doc(uid).collection('pushTokens').get())
      );
      snaps.forEach((snap, idx) => {
        const uid = chunk[idx];
        snap.docs.forEach((d) => {
          const token = String(d.data()?.token ?? '').trim();
          if (token) tokenEntries.push({ uid, docId: d.id, token });
        });
      });
    }

    if (tokenEntries.length === 0) return;

    for (let i = 0; i < tokenEntries.length; i += 500) {
      const batchEntries = tokenEntries.slice(i, i + 500);
      const response = await messaging.sendEachForMulticast({
        tokens: batchEntries.map((e) => e.token),
        notification: {
          title: payload.title,
          body: payload.body,
        },
        data: payload.data ?? {},
      });

      const invalidDeletions: Promise<unknown>[] = [];
      response.responses.forEach((r, idx) => {
        if (!r.success) {
          const code = r.error?.code;
          if (
            code === 'messaging/registration-token-not-registered' ||
            code === 'messaging/invalid-registration-token'
          ) {
            const entry = batchEntries[idx];
            invalidDeletions.push(
              db.collection('users').doc(entry.uid).collection('pushTokens').doc(entry.docId).delete()
            );
          }
        }
      });
      if (invalidDeletions.length > 0) {
        await Promise.allSettled(invalidDeletions);
      }
    }
  } catch (err) {
    console.warn('[StudyHub Push]', err);
  }
}

export async function createSystemNotification(params: {
  recipientId: string;
  type: string;
  title: string;
  body: string;
  targetType?: string;
  targetId?: string;
}) {
  const { db } = getAdminServices();
  await db.collection('notifications').add({
    ...params,
    read: false,
    createdAt: FieldValue.serverTimestamp(),
  });
  await sendPushToUsers([params.recipientId], {
    title: params.title,
    body: params.body,
    data: {
      type: params.type,
      targetType: params.targetType ?? params.type,
      targetId: params.targetId ?? '',
    },
  });
}

export function handleApiError(res: VercelResponse, err: unknown) {
  if (err instanceof ApiError) {
    return res.status(err.status).json({ error: err.message });
  }
  if (err && typeof err === 'object' && 'name' in err && err.name === 'ZodError') {
    return res.status(400).json({ error: 'Invalid request payload.' });
  }
  console.error('[StudyHub API Error]', err);
  const message = err instanceof Error ? err.message : 'Internal server error';
  return res.status(500).json({ error: message });
}
