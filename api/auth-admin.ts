import type { VercelRequest, VercelResponse } from '@vercel/node';
import { FieldValue } from 'firebase-admin/firestore';
import { z } from 'zod';
import {
  ApiError,
  createSystemNotification,
  getAdminServices,
  handleApiError,
  requireAdminForDepartment,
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

const assignDepartmentAdminSchema = z.object({
  uid: z.string().min(1),
  schoolId: z.string().optional(),
  department: z.string().trim().min(1).max(80),
  revoke: z.boolean().optional(),
});

const createDepartmentAdminSchema = z.object({
  fullName: z.string().trim().min(2).max(80),
  email: z.string().trim().email(),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters.')
    .regex(/[A-Z]/, 'Include at least one uppercase letter.')
    .regex(/[a-z]/, 'Include at least one lowercase letter.')
    .regex(/[0-9]/, 'Include at least one number.'),
  schoolId: z.string().optional(),
  department: z.string().trim().min(1).max(80),
});

const updateStudentAcademicSchema = z.object({
  uid: z.string().min(1),
  grade: z.string().trim().max(40).optional(),
  department: z.string().trim().max(80).optional(),
  section: z.string().trim().max(40).optional(),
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

async function generateUniqueUsername(
  db: FirebaseFirestore.Firestore,
  fullName: string,
  uid: string,
  reservedSet?: Set<string>
): Promise<string> {
  const parts = fullName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, '')
    .split(/\s+/)
    .filter(Boolean);
  const rawBase = (parts.length >= 2 ? `${parts[0]}.${parts[parts.length - 1]}` : parts[0] || 'student')
    .replace(/^\.+|\.+$/g, '')
    .slice(0, 22);
  const base = rawBase.length >= 2 ? rawBase : 'student';

  for (let attempt = 0; attempt < 20; attempt += 1) {
    const candidate = attempt === 0 ? base : `${base}${attempt + 1}`;
    if (reservedSet?.has(candidate)) continue;
    const snap = await db.collection('users').where('username', '==', candidate).limit(1).get();
    if (snap.empty || snap.docs[0].id === uid) {
      reservedSet?.add(candidate);
      return candidate;
    }
  }

  const fallback = `${base.slice(0, 14)}_${uid.slice(0, 5)}`;
  reservedSet?.add(fallback);
  return fallback;
}

async function syncClaimsAndUser(
  uid: string,
  role: UserRole,
  accountStatus: string,
  schoolId?: string,
  department?: string
) {
  const { auth, db } = getAdminServices();
  await auth.setCustomUserClaims(uid, {
    role,
    accountStatus,
    ...(schoolId ? { schoolId } : {}),
    ...(department ? { department } : {}),
  });
  await db.collection('users').doc(uid).set(
    {
      role,
      accountStatus,
      ...(schoolId ? { schoolId } : {}),
      ...(department ? { department } : {}),
      updatedAt: FieldValue.serverTimestamp(),
    },
    { merge: true }
  );
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const { action, ...payload } = req.body ?? {};
    const { db, auth } = getAdminServices();

    if (action === 'listRegistrationRequests') {
      const caller = await requireApprovedCaller(req);
      if (caller.role !== 'super_admin' && caller.role !== 'school_admin') {
        throw new ApiError(403, 'Admin privileges required.');
      }
      const requestedSchoolId = typeof payload.schoolId === 'string' && payload.schoolId ? payload.schoolId : undefined;
      const effectiveSchoolId = caller.role === 'school_admin' ? caller.schoolId : requestedSchoolId;

      const q = effectiveSchoolId
        ? db.collection('registrationRequests').where('schoolId', '==', effectiveSchoolId).limit(150)
        : db.collection('registrationRequests').limit(150);

      const [snap, pendingUsersSnap, verifiedUsersSnap] = await Promise.all([
        q.get(),
        effectiveSchoolId
          ? db
              .collection('users')
              .where('accountStatus', '==', 'pending')
              .where('schoolId', '==', effectiveSchoolId)
              .limit(150)
              .get()
          : db.collection('users').where('accountStatus', '==', 'pending').limit(150).get(),
        !effectiveSchoolId
          ? db.collection('users').where('emailVerified', '==', true).limit(150).get()
          : Promise.resolve(null),
      ]);

      const itemsMap = new Map<
        string,
        Record<string, unknown> & {
          id: string;
          uid?: string;
          status?: string;
          emailVerified?: boolean;
          submittedAt?: { _seconds?: number; seconds?: number };
        }
      >();

      for (const d of snap.docs) {
        itemsMap.set(d.id, {
          id: d.id,
          ...(d.data() as Record<string, unknown>),
        });
      }

      // Backfill any pending or partial users in `users` missing from `registrationRequests`
      const candidateUserDocs = [...pendingUsersSnap.docs, ...(verifiedUsersSnap?.docs ?? [])];
      for (const u of candidateUserDocs) {
        if (itemsMap.has(u.id)) continue;
        const ud = u.data();
        if (ud.role === 'super_admin' || ud.role === 'school_admin') continue;
        if (ud.accountStatus === 'approved') continue;

        let authEmail = (ud.email as string | undefined) ?? '';
        let authName = (ud.fullName as string | undefined) ?? '';
        let authVerified = Boolean(ud.emailVerified);
        if (!authEmail || !authName) {
          const authRec = await auth.getUser(u.id).catch(() => null);
          if (authRec) {
            authEmail = authEmail || authRec.email || '';
            authName = authName || authRec.displayName || authEmail.split('@')[0] || 'Student';
            authVerified = authVerified || authRec.emailVerified;
          }
        }

        const backfilled = {
          uid: u.id,
          fullName: authName || 'Student',
          email: authEmail,
          schoolId: (ud.schoolId as string | undefined) ?? '',
          schoolName: (ud.schoolName as string | undefined) ?? '',
          grade: (ud.grade as string | undefined) ?? '',
          department: (ud.department as string | undefined) ?? '',
          section: (ud.section as string | undefined) ?? '',
          bio: (ud.bio as string | undefined) ?? '',
          interests: Array.isArray(ud.interests) ? ud.interests : [],
          emailVerified: authVerified,
          status: 'pending',
          submittedAt: ud.createdAt ?? ud.updatedAt ?? FieldValue.serverTimestamp(),
        };
        await db.collection('registrationRequests').doc(u.id).set(backfilled, { merge: true }).catch(() => null);
        if (!ud.accountStatus) {
          await db
            .collection('users')
            .doc(u.id)
            .set(
              {
                uid: u.id,
                fullName: backfilled.fullName,
                email: backfilled.email,
                role: 'student',
                accountStatus: 'pending',
                emailVerified: authVerified,
                updatedAt: FieldValue.serverTimestamp(),
              },
              { merge: true }
            )
            .catch(() => null);
        }
        itemsMap.set(u.id, { id: u.id, ...backfilled });
      }

      const items = Array.from(itemsMap.values());

      const unflaggedPending = items.filter((r) => r.status === 'pending' && r.emailVerified !== true);
      if (unflaggedPending.length > 0) {
        const identifiers = unflaggedPending.slice(0, 100).map((r) => ({ uid: r.uid || r.id }));
        const usersResult = await auth.getUsers(identifiers).catch(() => ({ users: [] }));
        const verifiedUids = new Set(usersResult.users.filter((u) => u.emailVerified).map((u) => u.uid));
        if (verifiedUids.size > 0) {
          const batch = db.batch();
          for (const item of items) {
            const uid = item.uid || item.id;
            if (verifiedUids.has(uid)) {
              item.emailVerified = true;
              batch.set(db.collection('registrationRequests').doc(item.id), { emailVerified: true }, { merge: true });
              batch.set(db.collection('users').doc(uid), { emailVerified: true }, { merge: true });
            }
          }
          await batch.commit().catch(() => null);
        }
      }

      const visible = items
        .filter((r) => r.status !== 'pending' || r.emailVerified === true)
        .sort((a, b) => {
          const ta = a.submittedAt?._seconds ?? a.submittedAt?.seconds ?? 0;
          const tb = b.submittedAt?._seconds ?? b.submittedAt?.seconds ?? 0;
          return tb - ta;
        });

      return res.json({ requests: visible });
    }

    if (action === 'erasePendingUsers') {
      const caller = await requireSuperAdmin(req);
      const [pendingReqsSnap, pendingUsersSnap] = await Promise.all([
        db.collection('registrationRequests').where('status', '==', 'pending').get(),
        db.collection('users').where('accountStatus', '==', 'pending').get(),
      ]);

      const pendingUids = new Set<string>();
      for (const d of pendingReqsSnap.docs) {
        pendingUids.add((d.data().uid as string | undefined) || d.id);
      }
      for (const d of pendingUsersSnap.docs) {
        const data = d.data();
        if (data.role !== 'super_admin' && data.role !== 'school_admin') {
          pendingUids.add(d.id);
        }
      }

      let erasedCount = 0;
      for (const uid of pendingUids) {
        const userSnap = await db.collection('users').doc(uid).get();
        const userData = userSnap.data();
        if (userData && (userData.role === 'super_admin' || userData.role === 'school_admin' || userData.accountStatus === 'approved')) {
          continue;
        }
        await auth.deleteUser(uid).catch(() => null);
        await db.collection('users').doc(uid).delete().catch(() => null);
        await db.collection('registrationRequests').doc(uid).delete().catch(() => null);
        erasedCount += 1;
      }

      await writeAuditLog({
        actorId: caller.uid,
        action: 'ERASE_PENDING_USERS',
        targetType: 'system',
        targetId: 'pending_users',
        scope: 'global',
        metadata: { erasedCount },
      });

      return res.json({ erasedCount });
    }

    if (action === 'ensureRegistrationProfile') {
      const header = req.headers.authorization;
      if (!header || !header.startsWith('Bearer ')) {
        throw new ApiError(401, 'Authentication is required.');
      }
      const token = header.slice('Bearer '.length).trim();
      const decoded = await auth.verifyIdToken(token);
      const authUser = await auth.getUser(decoded.uid);
      const uid = decoded.uid;
      const p = (payload.profile as Record<string, unknown> | undefined) ?? {};

      const userRef = db.collection('users').doc(uid);
      const reqRef = db.collection('registrationRequests').doc(uid);
      const [userSnap, reqSnap] = await Promise.all([userRef.get(), reqRef.get()]);

      const fullName = String(p.fullName ?? authUser.displayName ?? authUser.email?.split('@')[0] ?? 'Student').trim();
      const email = String(p.email ?? authUser.email ?? '').trim();
      const schoolId = String(p.schoolId ?? '').trim();
      const schoolName = String(p.schoolName ?? '').trim();
      const grade = String(p.grade ?? '').trim();
      const department = String(p.department ?? '').trim();
      const section = String(p.section ?? '').trim();
      const bio = String(p.bio ?? '').trim();
      const interests = Array.isArray(p.interests)
        ? p.interests.filter((i): i is string => typeof i === 'string').slice(0, 20)
        : [];

      if (!userSnap.exists) {
        const username = await generateUniqueUsername(db, fullName, uid);
        await userRef.set({
          uid,
          fullName,
          username,
          email,
          photoURL: '',
          schoolId,
          schoolName,
          grade,
          department,
          section,
          bio,
          interests,
          skills: [],
          role: 'student',
          accountStatus: 'pending',
          emailVerified: Boolean(authUser.emailVerified),
          messagingPrivacy: 'school',
          profileVisibility: 'school',
          showSchool: true,
          onlineStatusPreference: true,
          showActivity: true,
          allowDiscovery: true,
          blockedUserIds: [],
          connectionIds: [],
          badges: [],
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });
      }

      if (!reqSnap.exists) {
        await reqRef.set({
          uid,
          fullName,
          email,
          schoolId,
          schoolName,
          grade,
          department,
          section,
          bio,
          interests,
          emailVerified: Boolean(authUser.emailVerified),
          status: 'pending',
          submittedAt: FieldValue.serverTimestamp(),
        });
      }

      return res.json({ ok: true });
    }

    if (action === 'markEmailVerified') {
      const header = req.headers.authorization;
      if (!header || !header.startsWith('Bearer ')) {
        throw new ApiError(401, 'Authentication is required.');
      }
      const token = header.slice('Bearer '.length).trim();
      const decoded = await auth.verifyIdToken(token);
      const authUser = await auth.getUser(decoded.uid);
      if (!authUser.emailVerified) {
        throw new ApiError(400, 'Your email is not verified yet.');
      }

      const uid = decoded.uid;
      const userRef = db.collection('users').doc(uid);
      const reqRef = db.collection('registrationRequests').doc(uid);
      const [userSnap, reqSnap] = await Promise.all([userRef.get(), reqRef.get()]);
      const alreadyVerified = reqSnap.exists && reqSnap.data()?.emailVerified === true;
      const fallback = (payload.fallbackProfile as Record<string, unknown> | undefined) ?? {};

      const existingUser = userSnap.data() ?? {};
      const resolvedFullName =
        (existingUser.fullName as string | undefined) ||
        (fallback.fullName as string | undefined) ||
        authUser.displayName ||
        authUser.email?.split('@')[0] ||
        'Student';
      const resolvedEmail =
        (existingUser.email as string | undefined) ||
        (fallback.email as string | undefined) ||
        authUser.email ||
        '';
      const resolvedSchoolId =
        (existingUser.schoolId as string | undefined) || (fallback.schoolId as string | undefined) || '';

      await userRef.set(
        {
          uid,
          ...(!existingUser.fullName ? { fullName: resolvedFullName } : {}),
          ...(!existingUser.email ? { email: resolvedEmail } : {}),
          ...(!existingUser.schoolId && resolvedSchoolId ? { schoolId: resolvedSchoolId } : {}),
          ...(!existingUser.schoolName && fallback.schoolName ? { schoolName: fallback.schoolName } : {}),
          ...(!existingUser.grade && fallback.grade ? { grade: fallback.grade } : {}),
          ...(!existingUser.department && fallback.department ? { department: fallback.department } : {}),
          ...(!existingUser.section && fallback.section ? { section: fallback.section } : {}),
          ...(!existingUser.role ? { role: 'student' } : {}),
          ...(!existingUser.accountStatus ? { accountStatus: 'pending' } : {}),
          emailVerified: true,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
      const userData = {
        ...fallback,
        ...existingUser,
        fullName: resolvedFullName,
        email: resolvedEmail,
        schoolId: resolvedSchoolId,
      } as Record<string, unknown>;
      if (reqSnap.exists) {
        await reqRef.set({ emailVerified: true }, { merge: true });
      } else if ((userData.accountStatus ?? 'pending') === 'pending') {
        await reqRef.set({
          uid,
          fullName: resolvedFullName,
          email: resolvedEmail,
          schoolId: resolvedSchoolId,
          schoolName: userData.schoolName ?? '',
          grade: userData.grade ?? '',
          department: userData.department ?? '',
          section: userData.section ?? '',
          bio: userData.bio ?? '',
          interests: Array.isArray(userData.interests) ? userData.interests : [],
          emailVerified: true,
          status: 'pending',
          submittedAt: FieldValue.serverTimestamp(),
        });
      }

      if (alreadyVerified) {
        return res.json({ emailVerified: true, alreadyVerified: true });
      }

      const schoolId = userData.schoolId as string | undefined;
      const fullName = (userData.fullName as string | undefined) || 'A new student';

      // Notify Super Admins and scoped University Admins
      const [superAdminsSnap, schoolAdminsSnap] = await Promise.all([
        db.collection('users').where('role', '==', 'super_admin').get(),
        schoolId
          ? db.collection('users').where('role', '==', 'school_admin').where('schoolId', '==', schoolId).get()
          : Promise.resolve(null),
      ]);

      const adminIds = new Set<string>();
      superAdminsSnap.docs.forEach((d) => adminIds.add(d.id));
      schoolAdminsSnap?.docs.forEach((d) => adminIds.add(d.id));

      await Promise.all(
        Array.from(adminIds).map((adminId) =>
          createSystemNotification({
            recipientId: adminId,
            type: 'new_registration',
            title: 'New Registration Request',
            body: `${fullName} verified their email and is waiting for approval.`,
            targetType: 'admin_approvals',
            targetId: uid,
          })
        )
      );

      return res.json({ emailVerified: true });
    }

    if (action === 'approveRegistration' || action === 'rejectRegistration') {
      const { uid, note } = reviewSchema.parse(payload);
      const reqRef = db.collection('registrationRequests').doc(uid);
      const reqSnap = await reqRef.get();
      if (!reqSnap.exists) throw new ApiError(404, 'Registration request not found.');
      const reqData = reqSnap.data()!;
      const caller = await requireAdminForSchool(req, reqData.schoolId);

      if (action === 'approveRegistration') {
        if (reqData.status === 'approved') return res.json({ status: 'already_approved' });
        await auth.updateUser(uid, { disabled: false }).catch(() => null);
        const [userSnap, approverSnap] = await Promise.all([
          db.collection('users').doc(uid).get(),
          db.collection('users').doc(caller.uid).get(),
        ]);
        const approverName = String(approverSnap.data()?.fullName ?? 'Administrator');
        const currentRole = (userSnap.data()?.role as UserRole | undefined) ?? 'student';
        const safeRole: UserRole = currentRole === 'super_admin' ? 'super_admin' : currentRole;
        const targetFullName = String(userSnap.data()?.fullName ?? reqData.fullName ?? 'Student');

        let assignedUsername = String(userSnap.data()?.username ?? '').trim().toLowerCase();
        let needsUsername = assignedUsername.length < 2;
        if (!needsUsername) {
          const dupSnap = await db.collection('users').where('username', '==', assignedUsername).limit(2).get();
          if (dupSnap.docs.some((d) => d.id !== uid)) {
            needsUsername = true;
          }
        }
        if (needsUsername) {
          assignedUsername = await generateUniqueUsername(db, targetFullName, uid);
        }

        if (!userSnap.exists) {
          await db.collection('users').doc(uid).set({
            uid,
            fullName: targetFullName,
            username: assignedUsername,
            email: reqData.email ?? '',
            photoURL: '',
            schoolId: reqData.schoolId ?? '',
            schoolName: reqData.schoolName ?? '',
            grade: reqData.grade ?? '',
            department: reqData.department ?? '',
            section: reqData.section ?? '',
            bio: reqData.bio ?? '',
            interests: Array.isArray(reqData.interests) ? reqData.interests : [],
            skills: [],
            role: safeRole,
            accountStatus: 'approved',
            emailVerified: true,
            messagingPrivacy: 'school',
            profileVisibility: 'school',
            showSchool: true,
            onlineStatusPreference: true,
            showActivity: true,
            allowDiscovery: true,
            blockedUserIds: [],
            connectionIds: [],
            badges: [],
            approvedBy: caller.uid,
            approvedByName: approverName,
            approvedAt: FieldValue.serverTimestamp(),
            createdAt: FieldValue.serverTimestamp(),
            updatedAt: FieldValue.serverTimestamp(),
          });
        } else {
          await db.collection('users').doc(uid).set(
            {
              username: assignedUsername,
              approvedBy: caller.uid,
              approvedByName: approverName,
              approvedAt: FieldValue.serverTimestamp(),
              updatedAt: FieldValue.serverTimestamp(),
            },
            { merge: true }
          );
        }

        await syncClaimsAndUser(uid, safeRole, 'approved', reqData.schoolId);
        await reqRef.update({
          status: 'approved',
          reviewedBy: caller.uid,
          reviewedByName: approverName,
          reviewedAt: FieldValue.serverTimestamp(),
          reviewNote: note ?? '',
        });
        await createSystemNotification({
          recipientId: uid,
          type: 'registration_approved',
          title: 'Registration Approved',
          body: `Welcome to StudyHub! Your account (@${assignedUsername}) was approved by ${approverName}.`,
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
          metadata: { note: note ?? '', username: assignedUsername, approvedByName: approverName },
        });
        return res.json({ status: 'approved', username: assignedUsername, approvedByName: approverName });
      } else {
        // Disable Auth & erase from users, while keeping rejected request in Approval tab so it can be re-approved
        await auth.updateUser(uid, { disabled: true }).catch(() => null);
        await db.collection('users').doc(uid).delete();
        await reqRef.update({
          status: 'rejected',
          reviewedBy: caller.uid,
          reviewedAt: FieldValue.serverTimestamp(),
          reviewNote: note ?? '',
        });
        await writeAuditLog({
          actorId: caller.uid,
          action: 'REJECT_REGISTRATION',
          targetType: 'user',
          targetId: uid,
          scope: caller.role === 'super_admin' ? 'global' : 'school',
          schoolId: reqData.schoolId,
          metadata: { note: note ?? '', erasedFromUsers: true },
        });
        return res.json({ status: 'rejected' });
      }
    }

    if (action === 'suspendUser') {
      const { uid, reason } = uidSchema.parse(payload);
      const caller = await requireApprovedCaller(req);
      const userSnap = await db.collection('users').doc(uid).get();
      if (!userSnap.exists) throw new ApiError(404, 'User not found.');
      const target = userSnap.data()!;
      if (target.role === 'super_admin') throw new ApiError(403, 'Cannot suspend the Super Admin.');
      if (caller.role !== 'super_admin' && (caller.role !== 'school_admin' || caller.schoolId !== target.schoolId)) {
        throw new ApiError(403, 'Insufficient permissions.');
      }

      await auth.revokeRefreshTokens(uid).catch(() => null);
      await auth.updateUser(uid, { disabled: true }).catch(() => null);
      await syncClaimsAndUser(
        uid,
        (target.role as UserRole | undefined) ?? 'student',
        'suspended',
        target.schoolId as string | undefined,
        target.department as string | undefined
      );
      await db.collection('users').doc(uid).set(
        {
          accountStatus: 'suspended',
          suspendedReason: reason ?? '',
          suspendedAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );

      await writeAuditLog({
        actorId: caller.uid,
        action: 'SUSPEND_USER',
        targetType: 'user',
        targetId: uid,
        scope: caller.role === 'super_admin' ? 'global' : 'school',
        schoolId: target.schoolId,
        ...(target.department ? { department: String(target.department) } : {}),
        metadata: { ...(reason ? { reason } : {}) },
      });
      return res.json({ status: 'suspended' });
    }

    if (action === 'reactivateUser') {
      const { uid } = uidSchema.parse(payload);
      const caller = await requireApprovedCaller(req);
      const userSnap = await db.collection('users').doc(uid).get();
      if (!userSnap.exists) throw new ApiError(404, 'User not found.');
      const target = userSnap.data()!;
      if (caller.role !== 'super_admin' && (caller.role !== 'school_admin' || caller.schoolId !== target.schoolId)) {
        throw new ApiError(403, 'Insufficient permissions.');
      }

      await auth.updateUser(uid, { disabled: false }).catch(() => null);
      await syncClaimsAndUser(
        uid,
        (target.role as UserRole | undefined) ?? 'student',
        'approved',
        target.schoolId as string | undefined,
        target.department as string | undefined
      );
      await db.collection('users').doc(uid).set(
        {
          accountStatus: 'approved',
          suspendedReason: FieldValue.delete(),
          suspendedAt: FieldValue.delete(),
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
      await createSystemNotification({
        recipientId: uid,
        type: 'account_reactivated',
        title: 'Account Reactivated',
        body: 'Your StudyHub account has been reactivated by an administrator.',
      });
      await writeAuditLog({
        actorId: caller.uid,
        action: 'REACTIVATE_USER',
        targetType: 'user',
        targetId: uid,
        scope: caller.role === 'super_admin' ? 'global' : 'school',
        schoolId: target.schoolId,
        ...(target.department ? { department: String(target.department) } : {}),
      });
      return res.json({ status: 'approved' });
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

    if (action === 'assignDepartmentAdmin') {
      const caller = await requireApprovedCaller(req);
      if (caller.role !== 'super_admin' && caller.role !== 'school_admin') {
        throw new ApiError(403, 'Only Super Admins or University Admins can assign Department Sub-Admins.');
      }

      const parsed = assignDepartmentAdminSchema.parse(payload);
      const targetSchoolId = caller.role === 'school_admin' ? caller.schoolId : parsed.schoolId;
      if (!targetSchoolId) {
        throw new ApiError(400, 'University selection is required.');
      }

      const schoolSnap = await db.collection('schools').doc(targetSchoolId).get();
      if (!schoolSnap.exists) {
        throw new ApiError(404, 'Selected university was not found.');
      }
      const schoolData = schoolSnap.data()!;
      const schoolDepts = Array.isArray(schoolData.departments) ? (schoolData.departments as string[]) : [];
      if (
        !parsed.revoke &&
        schoolDepts.length > 0 &&
        !schoolDepts.some((d) => d.trim().toLowerCase() === parsed.department.toLowerCase())
      ) {
        throw new ApiError(400, 'Selected department does not belong to this university.');
      }

      const userSnap = await db.collection('users').doc(parsed.uid).get();
      if (!userSnap.exists) throw new ApiError(404, 'User not found.');
      const target = userSnap.data()!;
      if (target.role === 'super_admin') throw new ApiError(403, 'Cannot change Super Admin role.');
      if (caller.role === 'school_admin') {
        if (target.role === 'school_admin') {
          throw new ApiError(403, 'University Admins cannot modify other University Admins.');
        }
        if (target.schoolId && target.schoolId !== caller.schoolId) {
          throw new ApiError(403, 'Cannot manage users from another university.');
        }
      }

      const nextRole: UserRole = parsed.revoke ? 'student' : 'department_admin';
      await syncClaimsAndUser(
        parsed.uid,
        nextRole,
        target.accountStatus ?? 'approved',
        targetSchoolId,
        parsed.department
      );
      if (schoolData.name) {
        await db.collection('users').doc(parsed.uid).set({ schoolName: schoolData.name }, { merge: true });
      }
      await createSystemNotification({
        recipientId: parsed.uid,
        type: 'role_updated',
        title: parsed.revoke ? 'Department Sub-Admin Role Revoked' : 'Assigned as Department Sub-Admin',
        body: parsed.revoke
          ? `Your Department Sub-Admin role for ${parsed.department} has been revoked.`
          : `You have been assigned as Department Sub-Admin for ${parsed.department}.`,
      });
      await writeAuditLog({
        actorId: caller.uid,
        action: parsed.revoke ? 'REVOKE_DEPARTMENT_ADMIN' : 'ASSIGN_DEPARTMENT_ADMIN',
        targetType: 'user',
        targetId: parsed.uid,
        scope: caller.role === 'super_admin' ? 'global' : 'school',
        schoolId: targetSchoolId,
        department: parsed.department,
      });
      return res.json({ role: nextRole, schoolId: targetSchoolId, department: parsed.department });
    }

    if (action === 'createDepartmentAdminAccount') {
      const caller = await requireApprovedCaller(req);
      if (caller.role !== 'super_admin' && caller.role !== 'school_admin') {
        throw new ApiError(403, 'Only Super Admins or University Admins can create Department Sub-Admin accounts.');
      }

      const parsed = createDepartmentAdminSchema.parse(payload);
      const targetSchoolId = caller.role === 'school_admin' ? caller.schoolId : parsed.schoolId;
      if (!targetSchoolId) {
        throw new ApiError(400, 'University selection is required.');
      }

      const schoolSnap = await db.collection('schools').doc(targetSchoolId).get();
      if (!schoolSnap.exists) {
        throw new ApiError(404, 'Selected university was not found.');
      }
      const schoolData = schoolSnap.data()!;
      const schoolDepts = Array.isArray(schoolData.departments) ? (schoolData.departments as string[]) : [];
      if (
        schoolDepts.length > 0 &&
        !schoolDepts.some((d) => d.trim().toLowerCase() === parsed.department.toLowerCase())
      ) {
        throw new ApiError(400, 'Selected department does not belong to this university.');
      }

      const [authUser, approverSnap] = await Promise.all([
        auth.createUser({
          email: parsed.email,
          password: parsed.password,
          displayName: parsed.fullName,
          emailVerified: true,
        }),
        db.collection('users').doc(caller.uid).get(),
      ]);

      const approverName = String(approverSnap.data()?.fullName ?? 'Administrator');
      const username = await generateUniqueUsername(db, parsed.fullName, authUser.uid);

      await db.collection('users').doc(authUser.uid).set({
        uid: authUser.uid,
        fullName: parsed.fullName,
        username,
        email: parsed.email,
        photoURL: '',
        schoolId: targetSchoolId,
        schoolName: String(schoolData.name ?? ''),
        grade: '',
        department: parsed.department,
        section: '',
        bio: '',
        interests: [],
        skills: [],
        role: 'department_admin',
        accountStatus: 'approved',
        emailVerified: true,
        messagingPrivacy: 'school',
        profileVisibility: 'school',
        showSchool: true,
        onlineStatusPreference: true,
        showActivity: true,
        allowDiscovery: true,
        blockedUserIds: [],
        connectionIds: [],
        badges: [],
        approvedBy: caller.uid,
        approvedByName: approverName,
        approvedAt: FieldValue.serverTimestamp(),
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });

      await auth.setCustomUserClaims(authUser.uid, {
        role: 'department_admin',
        accountStatus: 'approved',
        schoolId: targetSchoolId,
        department: parsed.department,
      });

      await writeAuditLog({
        actorId: caller.uid,
        action: 'CREATE_DEPARTMENT_ADMIN',
        targetType: 'user',
        targetId: authUser.uid,
        scope: caller.role === 'super_admin' ? 'global' : 'school',
        schoolId: targetSchoolId,
        department: parsed.department,
        metadata: { email: parsed.email, fullName: parsed.fullName },
      });

      return res.json({
        uid: authUser.uid,
        role: 'department_admin',
        schoolId: targetSchoolId,
        department: parsed.department,
      });
    }

    if (action === 'updateStudentAcademicInfo') {
      const parsed = updateStudentAcademicSchema.parse(payload);
      const targetRef = db.collection('users').doc(parsed.uid);
      const targetSnap = await targetRef.get();
      if (!targetSnap.exists) throw new ApiError(404, 'Student not found.');
      const target = targetSnap.data()!;

      const caller = await requireAdminForDepartment(
        req,
        String(target.schoolId ?? ''),
        String(target.department ?? '')
      );

      if (parsed.uid === caller.uid && caller.role === 'department_admin') {
        throw new ApiError(403, 'Department Sub-Admins cannot modify their own academic assignment.');
      }
      if (
        caller.role === 'department_admin' &&
        (target.role === 'super_admin' || target.role === 'school_admin' || target.role === 'department_admin')
      ) {
        throw new ApiError(403, 'Department Sub-Admins cannot manage administrator accounts.');
      }
      if (
        caller.role === 'department_admin' &&
        parsed.department !== undefined &&
        parsed.department.trim().toLowerCase() !== String(caller.department ?? '').trim().toLowerCase()
      ) {
        throw new ApiError(403, 'Department Sub-Admins cannot reassign students to another department.');
      }

      const updates: Record<string, unknown> = {
        updatedAt: FieldValue.serverTimestamp(),
      };
      if (parsed.grade !== undefined) updates.grade = parsed.grade;
      if (parsed.section !== undefined) updates.section = parsed.section;
      if (parsed.department !== undefined && (caller.role === 'super_admin' || caller.role === 'school_admin')) {
        updates.department = parsed.department;
      }

      await targetRef.update(updates);
      await writeAuditLog({
        actorId: caller.uid,
        action: 'UPDATE_STUDENT_ACADEMIC_INFO',
        targetType: 'user',
        targetId: parsed.uid,
        scope: caller.role === 'super_admin' ? 'global' : 'school',
        schoolId: String(target.schoolId ?? ''),
        department: String(updates.department ?? target.department ?? ''),
        metadata: {
          ...(parsed.grade !== undefined ? { grade: parsed.grade } : {}),
          ...(parsed.section !== undefined ? { section: parsed.section } : {}),
        },
      });
      return res.json({ ok: true });
    }

    if (action === 'backfillUniqueUsernames') {
      const caller = await requireSuperAdmin(req);
      const [usersSnap, reqSnap] = await Promise.all([
        db.collection('users').get(),
        db.collection('registrationRequests').get(),
      ]);

      const usersById = new Map<string, FirebaseFirestore.DocumentData>();
      for (const d of usersSnap.docs) {
        usersById.set(d.id, d.data());
      }

      const requestsByUid = new Map<string, FirebaseFirestore.DocumentData>();
      for (const r of reqSnap.docs) {
        requestsByUid.set(r.id, r.data());
      }

      const used = new Set<string>();
      const userUpdates: Array<{ uid: string; data: Record<string, unknown> }> = [];
      const reqUpdates: Array<{ id: string; data: Record<string, unknown> }> = [];

      for (const d of usersSnap.docs) {
        const data = d.data();
        const patch: Record<string, unknown> = {};
        const existing = String(data.username ?? '').trim().toLowerCase();

        if (existing.length >= 2 && !used.has(existing)) {
          used.add(existing);
        } else {
          const next = await generateUniqueUsername(db, String(data.fullName ?? 'student'), d.id, used);
          patch.username = next;
        }

        const reqDoc = requestsByUid.get(d.id);
        if (data.accountStatus === 'approved' && !data.approvedByName) {
          const reviewerUid = String(data.approvedBy || reqDoc?.reviewedBy || '').trim();
          if (reviewerUid) {
            const reviewerData = usersById.get(reviewerUid);
            const reviewerName = String(
              reviewerData?.fullName || reviewerData?.email || 'Admin'
            ).trim();
            patch.approvedBy = reviewerUid;
            patch.approvedByName = reviewerName;
            if (!data.approvedAt && reqDoc?.reviewedAt) {
              patch.approvedAt = reqDoc.reviewedAt;
            }
          }
        }

        if (Object.keys(patch).length > 0) {
          patch.updatedAt = FieldValue.serverTimestamp();
          userUpdates.push({ uid: d.id, data: patch });
        }
      }

      for (const r of reqSnap.docs) {
        const rData = r.data();
        const reviewerUid = String(rData.reviewedBy || '').trim();
        if (reviewerUid && !rData.reviewedByName) {
          const reviewerData = usersById.get(reviewerUid);
          const reviewerName = String(
            reviewerData?.fullName || reviewerData?.email || 'Admin'
          ).trim();
          reqUpdates.push({
            id: r.id,
            data: { reviewedByName: reviewerName },
          });
        }
      }

      for (let i = 0; i < userUpdates.length; i += 400) {
        const batch = db.batch();
        for (const item of userUpdates.slice(i, i + 400)) {
          batch.update(db.collection('users').doc(item.uid), item.data);
        }
        await batch.commit();
      }

      for (let i = 0; i < reqUpdates.length; i += 400) {
        const batch = db.batch();
        for (const item of reqUpdates.slice(i, i + 400)) {
          batch.update(db.collection('registrationRequests').doc(item.id), item.data);
        }
        await batch.commit();
      }

      await writeAuditLog({
        actorId: caller.uid,
        action: 'BACKFILL_UNIQUE_USERNAMES',
        targetType: 'users',
        targetId: 'all',
        scope: 'global',
        metadata: {
          updatedCount: userUpdates.length,
          updatedRequestsCount: reqUpdates.length,
        },
      });

      return res.json({ updatedCount: userUpdates.length });
    }

    throw new ApiError(400, 'Unknown action.');
  } catch (err) {
    return handleApiError(res, err);
  }
}
