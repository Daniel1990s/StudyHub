import type { AccountStatus, UserRole } from '@/types';

export const ROLE_LABELS: Record<UserRole, string> = {
  super_admin: 'Super Admin',
  school_admin: 'University Admin',
  department_admin: 'Department Sub-Admin',
  project_leader: 'Project Leader',
  student: 'Student',
};

export const STATUS_LABELS: Record<AccountStatus, string> = {
  pending: 'Pending Approval',
  approved: 'Approved',
  rejected: 'Rejected',
  suspended: 'Suspended',
};

export function isAdminRole(role?: UserRole | null): boolean {
  return role === 'super_admin' || role === 'school_admin' || role === 'department_admin';
}

export function canCreateProjects(role?: UserRole | null): boolean {
  return role === 'project_leader' || role === 'super_admin';
}

export function canModerateSchool(role?: UserRole | null, userSchoolId?: string | null, targetSchoolId?: string | null): boolean {
  if (role === 'super_admin') return true;
  if (role === 'school_admin' && userSchoolId && targetSchoolId) {
    return userSchoolId === targetSchoolId;
  }
  return false;
}

export function canModerateDepartment(
  role?: UserRole | null,
  userSchoolId?: string | null,
  userDepartment?: string | null,
  targetSchoolId?: string | null,
  targetDepartment?: string | null
): boolean {
  if (role === 'super_admin') return true;
  if (role === 'school_admin' && userSchoolId && targetSchoolId) {
    return userSchoolId === targetSchoolId;
  }
  if (
    role === 'department_admin' &&
    userSchoolId &&
    targetSchoolId &&
    userDepartment?.trim() &&
    targetDepartment?.trim()
  ) {
    return (
      userSchoolId === targetSchoolId &&
      userDepartment.trim().toLowerCase() === targetDepartment.trim().toLowerCase()
    );
  }
  return false;
}

export function canAssignDepartmentAdmin(
  actorRole?: UserRole | null,
  actorSchoolId?: string | null,
  targetSchoolId?: string | null
): boolean {
  if (actorRole === 'super_admin') return Boolean(targetSchoolId?.trim());
  if (actorRole === 'school_admin' && actorSchoolId && targetSchoolId) {
    return actorSchoolId === targetSchoolId;
  }
  return false;
}
