import * as admin from 'firebase-admin';
import { HttpsError, type CallableRequest } from 'firebase-functions/v2/https';

if (admin.apps.length === 0) {
  admin.initializeApp();
}

export const db = admin.firestore();
export const authAdmin = admin.auth();
export const storageAdmin = admin.storage();

export type UserRole = 'super_admin' | 'school_admin' | 'project_leader' | 'student';
export type AccountStatus = 'pending' | 'approved' | 'rejected' | 'suspended';

export interface CallerContext {
  uid: string;
  role: UserRole;
  schoolId?: string;
  accountStatus: AccountStatus;
}

export async function requireCaller(request: CallableRequest): Promise<CallerContext> {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Authentication is required.');
  }

  const uid = request.auth.uid;
  const userSnap = await db.collection('users').doc(uid).get();
  if (!userSnap.exists) {
    throw new HttpsError('permission-denied', 'User profile not found.');
  }

  const data = userSnap.data()!;
  const role = (request.auth.token.role as UserRole | undefined) ?? (data.role as UserRole) ?? 'student';
  const accountStatus =
    (request.auth.token.accountStatus as AccountStatus | undefined) ??
    (data.accountStatus as AccountStatus) ??
    'pending';
  const schoolId = (request.auth.token.schoolId as string | undefined) ?? (data.schoolId as string | undefined);

  return { uid, role, schoolId, accountStatus };
}

export async function requireApprovedCaller(request: CallableRequest): Promise<CallerContext> {
  const caller = await requireCaller(request);
  if (!request.auth?.token.email_verified) {
    throw new HttpsError('permission-denied', 'Email verification is required.');
  }
  if (caller.accountStatus !== 'approved') {
    throw new HttpsError('permission-denied', 'Approved account status is required.');
  }
  return caller;
}

export async function requireSuperAdmin(request: CallableRequest): Promise<CallerContext> {
  const caller = await requireApprovedCaller(request);
  if (caller.role !== 'super_admin') {
    throw new HttpsError('permission-denied', 'Super Admin privileges required.');
  }
  return caller;
}

export async function requireAdminForSchool(request: CallableRequest, targetSchoolId: string): Promise<CallerContext> {
  const caller = await requireApprovedCaller(request);
  if (caller.role === 'super_admin') return caller;
  if (caller.role === 'school_admin' && caller.schoolId === targetSchoolId) return caller;
  throw new HttpsError('permission-denied', 'You are not authorized to administer this school.');
}
