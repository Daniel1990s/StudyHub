import type { AccountStatus, UserRole } from '@/types';

export const ROLE_LABELS: Record<UserRole, string> = {
  super_admin: 'Super Admin',
  school_admin: 'University Admin',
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
  return role === 'super_admin' || role === 'school_admin';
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
