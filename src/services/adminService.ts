import {
  collection,
  doc,
  getCountFromServer,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import { callApi } from '@/lib/api/client';
import { requireDb } from '@/lib/firebase/config';
import type {
  AuditLog,
  ContentReport,
  PlatformSettings,
  RegistrationRequest,
  School,
  UserProfile,
} from '@/types';

export async function callApproveRegistration(uid: string, note?: string) {
  return callApi('/api/auth-admin', { action: 'approveRegistration', uid, note });
}

export async function callRejectRegistration(uid: string, note?: string) {
  return callApi('/api/auth-admin', { action: 'rejectRegistration', uid, note });
}

export async function callErasePendingUsers() {
  return callApi<{ erasedCount: number }>('/api/auth-admin', { action: 'erasePendingUsers' });
}

export async function callSuspendUser(uid: string, reason?: string) {
  return callApi('/api/auth-admin', { action: 'suspendUser', uid, reason });
}

export async function callReactivateUser(uid: string) {
  return callApi('/api/auth-admin', { action: 'reactivateUser', uid });
}

export async function callAssignSchoolAdmin(uid: string, schoolId: string, revoke = false) {
  return callApi('/api/auth-admin', { action: 'assignSchoolAdmin', uid, schoolId, revoke });
}

export async function callAssignDepartmentAdmin(params: {
  uid: string;
  schoolId?: string;
  department: string;
  revoke?: boolean;
}) {
  return callApi('/api/auth-admin', { action: 'assignDepartmentAdmin', ...params });
}

export async function callCreateDepartmentAdminAccount(params: {
  fullName: string;
  email: string;
  password: string;
  schoolId?: string;
  department: string;
}) {
  return callApi<{ uid: string; role: string; schoolId: string; department: string }>('/api/auth-admin', {
    action: 'createDepartmentAdminAccount',
    ...params,
  });
}

export async function callUpdateStudentAcademicInfo(params: {
  uid: string;
  grade?: string;
  department?: string;
  section?: string;
}) {
  return callApi('/api/auth-admin', { action: 'updateStudentAcademicInfo', ...params });
}

export async function callUpdateSchoolDepartments(departments: string[], schoolId?: string) {
  return callApi<{ departments: string[] }>('/api/platform-admin', {
    action: 'updateSchoolDepartments',
    schoolId,
    departments,
  });
}

export async function callAssignProjectLeader(uid: string) {
  return callApi('/api/auth-admin', { action: 'assignProjectLeader', uid });
}

export async function callRevokeProjectLeader(uid: string) {
  return callApi('/api/auth-admin', { action: 'revokeProjectLeader', uid });
}

export async function callUpdateUsername(uid: string, username: string) {
  return callApi<{ username: string }>('/api/auth-admin', { action: 'updateUsername', uid, username });
}

export async function callBackfillUniqueUsernames() {
  return callApi<{ updatedCount: number }>('/api/auth-admin', { action: 'backfillUniqueUsernames' });
}

export async function callCreateSchool(data: {
  name: string;
  slug: string;
  location?: string;
  description?: string;
}) {
  return callApi('/api/platform-admin', { action: 'createSchool', ...data });
}

export async function callUpdateSchool(data: {
  schoolId: string;
  name?: string;
  status?: 'active' | 'inactive';
  location?: string;
  description?: string;
}) {
  return callApi('/api/platform-admin', { action: 'updateSchool', ...data });
}

export async function callUpdatePlatformSettings(settings: PlatformSettings) {
  return callApi('/api/platform-admin', { action: 'updatePlatformSettings', ...settings });
}

export async function callReviewReport(
  reportId: string,
  action: 'dismiss' | 'remove_content' | 'restrict_content',
  note?: string
) {
  return callApi('/api/platform-admin', { action: 'reviewReport', reportId, reportAction: action, note });
}

export async function fetchPlatformOverviewStats(schoolId?: string) {
  const db = requireDb();
  const scopeFilter = schoolId ? [where('schoolId', '==', schoolId)] : [];

  const [usersSnap, approvedSnap, pendingSnap, projectsSnap, groupsSnap, resourcesSnap, openReportsSnap] =
    await Promise.all([
      getCountFromServer(query(collection(db, 'users'), ...scopeFilter)),
      getCountFromServer(query(collection(db, 'users'), ...scopeFilter, where('accountStatus', '==', 'approved'))),
      getCountFromServer(
        query(collection(db, 'registrationRequests'), ...scopeFilter, where('status', '==', 'pending'))
      ),
      getCountFromServer(query(collection(db, 'projects'), ...scopeFilter)),
      getCountFromServer(query(collection(db, 'studyGroups'), ...scopeFilter)),
      getCountFromServer(query(collection(db, 'resources'), ...scopeFilter)),
      getCountFromServer(query(collection(db, 'reports'), ...scopeFilter, where('status', '==', 'open'))),
    ]);

  const schoolsCount = schoolId
    ? 1
    : (await getCountFromServer(collection(db, 'schools'))).data().count;

  return {
    totalUsers: usersSnap.data().count,
    approvedStudents: approvedSnap.data().count,
    pendingRegistrations: pendingSnap.data().count,
    totalSchools: schoolsCount,
    activeProjects: projectsSnap.data().count,
    studyGroups: groupsSnap.data().count,
    resourcesUploaded: resourcesSnap.data().count,
    openReports: openReportsSnap.data().count,
  };
}

export async function fetchRegistrationRequests(schoolId?: string): Promise<RegistrationRequest[]> {
  try {
    const res = await callApi<{ requests: RegistrationRequest[] }>('/api/auth-admin', {
      action: 'listRegistrationRequests',
      ...(schoolId ? { schoolId } : {}),
    });
    return res.requests ?? [];
  } catch (err) {
    console.error('listRegistrationRequests failed, falling back to Firestore:', err);
    const db = requireDb();
    const q = schoolId
      ? query(collection(db, 'registrationRequests'), where('schoolId', '==', schoolId), limit(150))
      : query(collection(db, 'registrationRequests'), limit(150));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...d.data() }) as RegistrationRequest & { emailVerified?: boolean })
      .filter((r) => r.status !== 'pending' || r.emailVerified === true)
      .sort((a, b) => {
        const ta = (a.submittedAt as { seconds?: number } | undefined)?.seconds ?? 0;
        const tb = (b.submittedAt as { seconds?: number } | undefined)?.seconds ?? 0;
        return tb - ta;
      });
  }
}

export async function fetchAdminUsers(schoolId?: string): Promise<UserProfile[]> {
  const db = requireDb();
  const q = schoolId
    ? query(collection(db, 'users'), where('schoolId', '==', schoolId), limit(150))
    : query(collection(db, 'users'), limit(150));
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ uid: d.id, ...d.data() }) as UserProfile);
}

export async function fetchAllSchools(role?: string): Promise<School[]> {
  const db = requireDb();
  const q =
    role === 'super_admin'
      ? query(collection(db, 'schools'), orderBy('name', 'asc'), limit(100))
      : query(collection(db, 'schools'), where('status', '==', 'active'), limit(100));
  const snap = await getDocs(q);
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() }) as School)
    .sort((a, b) => (a.name ?? '').localeCompare(b.name ?? ''));
}

export async function fetchReports(schoolId?: string): Promise<ContentReport[]> {
  const db = requireDb();
  const q = schoolId
    ? query(collection(db, 'reports'), where('schoolId', '==', schoolId), orderBy('createdAt', 'desc'), limit(100))
    : query(collection(db, 'reports'), orderBy('createdAt', 'desc'), limit(100));
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }) as ContentReport);
}

export async function fetchAuditLogs(schoolId?: string, department?: string): Promise<AuditLog[]> {
  const db = requireDb();
  const q =
    schoolId && department
      ? query(
          collection(db, 'auditLogs'),
          where('schoolId', '==', schoolId),
          where('department', '==', department),
          orderBy('createdAt', 'desc'),
          limit(100)
        )
      : schoolId
        ? query(collection(db, 'auditLogs'), where('schoolId', '==', schoolId), orderBy('createdAt', 'desc'), limit(100))
        : query(collection(db, 'auditLogs'), orderBy('createdAt', 'desc'), limit(100));
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }) as AuditLog);
}

export async function fetchDepartmentReports(schoolId: string, department: string): Promise<ContentReport[]> {
  const db = requireDb();
  const q = query(
    collection(db, 'reports'),
    where('schoolId', '==', schoolId),
    where('department', '==', department),
    orderBy('createdAt', 'desc'),
    limit(100)
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }) as ContentReport);
}

export async function fetchDepartmentStudents(schoolId: string, department: string): Promise<UserProfile[]> {
  const db = requireDb();
  const q = query(
    collection(db, 'users'),
    where('schoolId', '==', schoolId),
    where('accountStatus', '==', 'approved'),
    limit(200)
  );
  const snap = await getDocs(q);
  const targetDept = department.trim().toLowerCase();
  return snap.docs
    .map((d) => ({ uid: d.id, ...d.data() }) as UserProfile)
    .filter((u) => (u.department ?? '').trim().toLowerCase() === targetDept);
}

export async function fetchPlatformSettings(): Promise<PlatformSettings> {
  const db = requireDb();
  const snap = await getDoc(doc(db, 'platformSettings', 'global'));
  if (!snap.exists()) {
    return {
      platformName: 'StudyHub',
      registrationEnabled: true,
      maintenanceMode: false,
      featureFlags: {
        globalCommunity: true,
        liveKitMeetings: true,
        polls: true,
        studyGroups: true,
      },
    };
  }
  return snap.data() as PlatformSettings;
}
