import { FieldValue } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { z } from 'zod';
import {
  authAdmin,
  db,
  requireAdminForSchool,
  requireApprovedCaller,
  requireSuperAdmin,
  type UserRole,
} from '../shared/auth';
import { createSystemNotification, writeAuditLog } from '../shared/audit';

const reviewRegistrationSchema = z.object({
  uid: z.string().min(1),
  note: z.string().max(500).optional(),
});

const uidSchema = z.object({
  uid: z.string().min(1),
  reason: z.string().max(500).optional(),
});

const assignSchoolAdminSchema = z.object({
  uid: z.string().min(1),
  schoolId: z.string().min(1),
  revoke: z.boolean().optional(),
});

async function syncClaimsAndUser(uid: string, role: UserRole, accountStatus: string, schoolId?: string) {
  await authAdmin.setCustomUserClaims(uid, {
    role,
    accountStatus,
    ...(schoolId ? { schoolId } : {}),
  });
  await db.collection('users').doc(uid).set(
    {
      role,
      accountStatus,
      ...(schoolId ? { schoolId } : {}),
      updatedAt: FieldValue.serverTimestamp(),
    },
    { merge: true }
  );
}

export const approveRegistration = onCall(async (request) => {
  const { uid, note } = reviewRegistrationSchema.parse(request.data);
  const reqRef = db.collection('registrationRequests').doc(uid);
  const reqSnap = await reqRef.get();
  if (!reqSnap.exists) {
    throw new HttpsError('not-found', 'Registration request not found.');
  }
  const reqData = reqSnap.data()!;
  const caller = await requireAdminForSchool(request, reqData.schoolId);

  if (reqData.status === 'approved') {
    return { status: 'already_approved' };
  }

  const userSnap = await db.collection('users').doc(uid).get();
  const currentRole = (userSnap.data()?.role as UserRole | undefined) ?? 'student';
  const safeRole: UserRole = currentRole === 'super_admin' ? 'super_admin' : currentRole;

  await syncClaimsAndUser(uid, safeRole, 'approved', reqData.schoolId);

  await reqRef.update({
    status: 'approved',
    reviewedBy: caller.uid,
    reviewedAt: FieldValue.serverTimestamp(),
    reviewNote: note ?? '',
  });

  await createSystemNotification({
    recipientId: uid,
    type: 'registration_approved',
    title: 'Registration Approved',
    body: 'Welcome to StudyHub! Your student account has been approved.',
    targetType: 'dashboard',
    targetId: 'home',
  });

  await writeAuditLog({
    actorId: caller.uid,
    action: 'APPROVE_REGISTRATION',
    targetType: 'user',
    targetId: uid,
    scope: caller.role === 'super_admin' ? 'global' : 'school',
    schoolId: reqData.schoolId,
    metadata: { note: note ?? '' },
  });

  return { status: 'approved' };
});

export const rejectRegistration = onCall(async (request) => {
  const { uid, note } = reviewRegistrationSchema.parse(request.data);
  const reqRef = db.collection('registrationRequests').doc(uid);
  const reqSnap = await reqRef.get();
  if (!reqSnap.exists) {
    throw new HttpsError('not-found', 'Registration request not found.');
  }
  const reqData = reqSnap.data()!;
  const caller = await requireAdminForSchool(request, reqData.schoolId);

  await syncClaimsAndUser(uid, 'student', 'rejected', reqData.schoolId);

  await reqRef.update({
    status: 'rejected',
    reviewedBy: caller.uid,
    reviewedAt: FieldValue.serverTimestamp(),
    reviewNote: note ?? '',
  });

  await createSystemNotification({
    recipientId: uid,
    type: 'registration_rejected',
    title: 'Registration Not Approved',
    body: note ? `Reason: ${note}` : 'Your registration request was not approved.',
    targetType: 'pending',
    targetId: uid,
  });

  await writeAuditLog({
    actorId: caller.uid,
    action: 'REJECT_REGISTRATION',
    targetType: 'user',
    targetId: uid,
    scope: caller.role === 'super_admin' ? 'global' : 'school',
    schoolId: reqData.schoolId,
    metadata: { note: note ?? '' },
  });

  return { status: 'rejected' };
});

export const suspendUser = onCall(async (request) => {
  const { uid, reason } = uidSchema.parse(request.data);
  const caller = await requireApprovedCaller(request);

  const userSnap = await db.collection('users').doc(uid).get();
  if (!userSnap.exists) throw new HttpsError('not-found', 'User not found.');
  const target = userSnap.data()!;

  if (target.role === 'super_admin') {
    throw new HttpsError('permission-denied', 'Cannot suspend the Super Admin.');
  }

  if (caller.role !== 'super_admin') {
    if (caller.role !== 'school_admin' || caller.schoolId !== target.schoolId) {
      throw new HttpsError('permission-denied', 'Insufficient permissions to suspend this user.');
    }
  }

  await syncClaimsAndUser(uid, target.role as UserRole, 'suspended', target.schoolId);
  await authAdmin.revokeRefreshTokens(uid);

  await writeAuditLog({
    actorId: caller.uid,
    action: 'SUSPEND_USER',
    targetType: 'user',
    targetId: uid,
    scope: caller.role === 'super_admin' ? 'global' : 'school',
    schoolId: target.schoolId,
    metadata: { reason: reason ?? '' },
  });

  return { status: 'suspended' };
});

export const reactivateUser = onCall(async (request) => {
  const { uid } = uidSchema.parse(request.data);
  const caller = await requireApprovedCaller(request);

  const userSnap = await db.collection('users').doc(uid).get();
  if (!userSnap.exists) throw new HttpsError('not-found', 'User not found.');
  const target = userSnap.data()!;

  if (caller.role !== 'super_admin') {
    if (caller.role !== 'school_admin' || caller.schoolId !== target.schoolId) {
      throw new HttpsError('permission-denied', 'Insufficient permissions.');
    }
  }

  await syncClaimsAndUser(uid, target.role as UserRole, 'approved', target.schoolId);

  await writeAuditLog({
    actorId: caller.uid,
    action: 'REACTIVATE_USER',
    targetType: 'user',
    targetId: uid,
    scope: caller.role === 'super_admin' ? 'global' : 'school',
    schoolId: target.schoolId,
  });

  return { status: 'approved' };
});

export const assignSchoolAdmin = onCall(async (request) => {
  const caller = await requireSuperAdmin(request);
  const { uid, schoolId, revoke } = assignSchoolAdminSchema.parse(request.data);

  const userSnap = await db.collection('users').doc(uid).get();
  if (!userSnap.exists) throw new HttpsError('not-found', 'User not found.');
  const target = userSnap.data()!;

  if (target.role === 'super_admin') {
    throw new HttpsError('failed-precondition', 'Cannot change Super Admin role.');
  }

  const nextRole: UserRole = revoke ? 'student' : 'school_admin';
  await syncClaimsAndUser(uid, nextRole, target.accountStatus ?? 'approved', schoolId);

  await createSystemNotification({
    recipientId: uid,
    type: 'role_updated',
    title: revoke ? 'School Admin Role Revoked' : 'Assigned as School Admin',
    body: revoke
      ? 'Your School Admin privileges have been updated.'
      : 'You have been assigned as a School Admin.',
  });

  await writeAuditLog({
    actorId: caller.uid,
    action: revoke ? 'REVOKE_SCHOOL_ADMIN' : 'ASSIGN_SCHOOL_ADMIN',
    targetType: 'user',
    targetId: uid,
    scope: 'global',
    schoolId,
  });

  return { role: nextRole };
});

export const assignProjectLeader = onCall(async (request) => {
  const { uid } = uidSchema.parse(request.data);
  const userSnap = await db.collection('users').doc(uid).get();
  if (!userSnap.exists) throw new HttpsError('not-found', 'User not found.');
  const target = userSnap.data()!;

  const caller = await requireAdminForSchool(request, target.schoolId);
  if (target.role === 'super_admin' || target.role === 'school_admin') {
    throw new HttpsError('failed-precondition', 'Cannot overwrite admin role with project_leader.');
  }

  await syncClaimsAndUser(uid, 'project_leader', target.accountStatus ?? 'approved', target.schoolId);

  await createSystemNotification({
    recipientId: uid,
    type: 'role_updated',
    title: 'Project Leader Privileges Granted',
    body: 'You can now create and manage projects on StudyHub.',
    targetType: 'projects',
    targetId: 'all',
  });

  await writeAuditLog({
    actorId: caller.uid,
    action: 'ASSIGN_PROJECT_LEADER',
    targetType: 'user',
    targetId: uid,
    scope: caller.role === 'super_admin' ? 'global' : 'school',
    schoolId: target.schoolId,
  });

  return { role: 'project_leader' };
});

export const revokeProjectLeader = onCall(async (request) => {
  const { uid } = uidSchema.parse(request.data);
  const userSnap = await db.collection('users').doc(uid).get();
  if (!userSnap.exists) throw new HttpsError('not-found', 'User not found.');
  const target = userSnap.data()!;

  const caller = await requireAdminForSchool(request, target.schoolId);
  if (target.role !== 'project_leader') {
    throw new HttpsError('failed-precondition', 'User is not a Project Leader.');
  }

  await syncClaimsAndUser(uid, 'student', target.accountStatus ?? 'approved', target.schoolId);

  await writeAuditLog({
    actorId: caller.uid,
    action: 'REVOKE_PROJECT_LEADER',
    targetType: 'user',
    targetId: uid,
    scope: caller.role === 'super_admin' ? 'global' : 'school',
    schoolId: target.schoolId,
  });

  return { role: 'student' };
});
