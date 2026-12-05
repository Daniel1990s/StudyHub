import type { VercelRequest, VercelResponse } from '@vercel/node';
import { FieldValue } from 'firebase-admin/firestore';
import { z } from 'zod';
import {
  ApiError,
  createSystemNotification,
  getAdminServices,
  handleApiError,
  requireAdminForSchool,
  requireApprovedCaller,
  requireSuperAdmin,
  writeAuditLog,
  type UserRole,
} from './_lib/firebaseAdmin';

const reviewSchema = z.object({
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

const updateUsernameSchema = z.object({
  uid: z.string().min(1),
  username: z
    .string()
    .trim()
    .toLowerCase()
    .min(2, 'Username must be at least 2 characters.')
    .max(40, 'Username must be 40 characters or less.')
    .regex(/^[a-z0-9._-]+$/, 'Username may only contain lowercase letters, numbers, dots, underscores, and hyphens.'),
});

async function syncClaimsAndUser(uid: string, role: UserRole, accountStatus: string, schoolId?: string) {
  const { auth, db } = getAdminServices();
  await auth.setCustomUserClaims(uid, {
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

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const { action, ...payload } = req.body ?? {};
    const { db, auth } = getAdminServices();

    if (action === 'approveRegistration' || action === 'rejectRegistration') {
      const { uid, note } = reviewSchema.parse(payload);
      const reqRef = db.collection('registrationRequests').doc(uid);
      const reqSnap = await reqRef.get();
      if (!reqSnap.exists) throw new ApiError(404, 'Registration request not found.');
      const reqData = reqSnap.data()!;
      const caller = await requireAdminForSchool(req, reqData.schoolId);

      if (action === 'approveRegistration') {
        if (reqData.status === 'approved') return res.json({ status: 'already_approved' });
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
        return res.json({ status: 'approved' });
      } else {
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
        return res.json({ status: 'rejected' });
      }
    }

    if (action === 'suspendUser' || action === 'reactivateUser') {
      const { uid, reason } = uidSchema.parse(payload);
      const caller = await requireApprovedCaller(req);
      const userSnap = await db.collection('users').doc(uid).get();
      if (!userSnap.exists) throw new ApiError(404, 'User not found.');
      const target = userSnap.data()!;
      if (target.role === 'super_admin') throw new ApiError(403, 'Cannot suspend the Super Admin.');
      if (caller.role !== 'super_admin' && (caller.role !== 'school_admin' || caller.schoolId !== target.schoolId)) {
        throw new ApiError(403, 'Insufficient permissions.');
      }

      const nextStatus = action === 'suspendUser' ? 'suspended' : 'approved';
      await syncClaimsAndUser(uid, target.role as UserRole, nextStatus, target.schoolId);
      if (action === 'suspendUser') await auth.revokeRefreshTokens(uid);

      await writeAuditLog({
        actorId: caller.uid,
        action: action === 'suspendUser' ? 'SUSPEND_USER' : 'REACTIVATE_USER',
        targetType: 'user',
        targetId: uid,
        scope: caller.role === 'super_admin' ? 'global' : 'school',
        schoolId: target.schoolId,
        metadata: reason ? { reason } : undefined,
      });
      return res.json({ status: nextStatus });
    }

    if (action === 'assignSchoolAdmin') {
      const caller = await requireSuperAdmin(req);
      const { uid, schoolId, revoke } = assignSchoolAdminSchema.parse(payload);
      const userSnap = await db.collection('users').doc(uid).get();
      if (!userSnap.exists) throw new ApiError(404, 'User not found.');
      const target = userSnap.data()!;
      if (target.role === 'super_admin') throw new ApiError(400, 'Cannot change Super Admin role.');

      const nextRole: UserRole = revoke ? 'student' : 'school_admin';
      await syncClaimsAndUser(uid, nextRole, target.accountStatus ?? 'approved', schoolId);
      await createSystemNotification({
        recipientId: uid,
        type: 'role_updated',
        title: revoke ? 'School Admin Role Revoked' : 'Assigned as School Admin',
        body: revoke ? 'Your School Admin privileges have been updated.' : 'You have been assigned as a School Admin.',
      });
      await writeAuditLog({
        actorId: caller.uid,
        action: revoke ? 'REVOKE_SCHOOL_ADMIN' : 'ASSIGN_SCHOOL_ADMIN',
        targetType: 'user',
        targetId: uid,
        scope: 'global',
        schoolId,
      });
      return res.json({ role: nextRole });
    }

    if (action === 'assignProjectLeader' || action === 'revokeProjectLeader') {
      const { uid } = uidSchema.parse(payload);
      const userSnap = await db.collection('users').doc(uid).get();
      if (!userSnap.exists) throw new ApiError(404, 'User not found.');
      const target = userSnap.data()!;
      const caller = await requireAdminForSchool(req, target.schoolId);

      if (target.role === 'super_admin' || target.role === 'school_admin') {
        throw new ApiError(400, 'Cannot overwrite admin role.');
      }
      const nextRole: UserRole = action === 'assignProjectLeader' ? 'project_leader' : 'student';
      await syncClaimsAndUser(uid, nextRole, target.accountStatus ?? 'approved', target.schoolId);
      await writeAuditLog({
        actorId: caller.uid,
        action: action === 'assignProjectLeader' ? 'ASSIGN_PROJECT_LEADER' : 'REVOKE_PROJECT_LEADER',
        targetType: 'user',
        targetId: uid,
        scope: caller.role === 'super_admin' ? 'global' : 'school',
        schoolId: target.schoolId,
      });
      return res.json({ role: nextRole });
    }

    if (action === 'updateUsername') {
      const caller = await requireSuperAdmin(req);
      const { uid, username } = updateUsernameSchema.parse(payload);

      const userRef = db.collection('users').doc(uid);
      const userSnap = await userRef.get();
      if (!userSnap.exists) throw new ApiError(404, 'User not found.');

      const existing = await db.collection('users').where('username', '==', username).limit(1).get();
      if (!existing.empty && existing.docs[0].id !== uid) {
        throw new ApiError(409, 'That username is already taken.');
      }

      await userRef.update({
        username,
        updatedAt: FieldValue.serverTimestamp(),
      });

      await writeAuditLog({
        actorId: caller.uid,
        action: 'UPDATE_USERNAME',
        targetType: 'user',
        targetId: uid,
        scope: 'global',
        metadata: { username },
      });

      return res.json({ username });
    }

    throw new ApiError(400, 'Unknown action.');
  } catch (err) {
    return handleApiError(res, err);
  }
}
