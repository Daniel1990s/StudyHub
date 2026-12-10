import { describe, expect, it } from 'vitest';
import {
  canAssignDepartmentAdmin,
  canCreateProjects,
  canModerateDepartment,
  canModerateSchool,
  isAdminRole,
} from '@/constants/roles';
import { canMessageUser } from '@/services/communicationService';

describe('Role & Permission Utilities', () => {
  it('enforces project creation privileges', () => {
    expect(canCreateProjects('student')).toBe(false);
    expect(canCreateProjects('school_admin')).toBe(false);
    expect(canCreateProjects('project_leader')).toBe(true);
    expect(canCreateProjects('super_admin')).toBe(true);
  });

  it('enforces school-scoped moderation', () => {
    expect(canModerateSchool('super_admin', 'school-a', 'school-b')).toBe(true);
    expect(canModerateSchool('school_admin', 'school-a', 'school-a')).toBe(true);
    expect(canModerateSchool('school_admin', 'school-a', 'school-b')).toBe(false);
    expect(canModerateSchool('student', 'school-a', 'school-a')).toBe(false);
    expect(canModerateSchool('department_admin', 'school-a', 'school-a')).toBe(false);
    expect(isAdminRole('school_admin')).toBe(true);
    expect(isAdminRole('department_admin')).toBe(true);
    expect(isAdminRole('project_leader')).toBe(false);
    expect(isAdminRole('student')).toBe(false);
  });

  it('enforces department sub-admin scoping and assignment hierarchy', () => {
    // Department Sub-Admin accesses their assigned department within their university
    expect(
      canModerateDepartment('department_admin', 'aau', 'Computer Science', 'aau', 'computer science')
    ).toBe(true);

    // Department Sub-Admin cannot access another department
    expect(
      canModerateDepartment('department_admin', 'aau', 'Computer Science', 'aau', 'Software Engineering')
    ).toBe(false);

    // Department Sub-Admin cannot access another university
    expect(
      canModerateDepartment('department_admin', 'aau', 'Computer Science', 'astu', 'Computer Science')
    ).toBe(false);

    // University Admin can moderate any department in their university, not another university
    expect(canModerateDepartment('school_admin', 'aau', undefined, 'aau', 'Law')).toBe(true);
    expect(canModerateDepartment('school_admin', 'aau', undefined, 'astu', 'Law')).toBe(false);

    // Super Admin can moderate any university and department
    expect(canModerateDepartment('super_admin', undefined, undefined, 'astu', 'Law')).toBe(true);

    // Assignment hierarchy: Super Admin (any school), University Admin (own school), Sub-Admin & Student (never)
    expect(canAssignDepartmentAdmin('super_admin', undefined, 'astu')).toBe(true);
    expect(canAssignDepartmentAdmin('school_admin', 'aau', 'aau')).toBe(true);
    expect(canAssignDepartmentAdmin('school_admin', 'aau', 'astu')).toBe(false);
    expect(canAssignDepartmentAdmin('department_admin', 'aau', 'aau')).toBe(false);
    expect(canAssignDepartmentAdmin('student', 'aau', 'aau')).toBe(false);
  });

  it('enforces student messaging privacy and blocks', () => {
    const sender = { uid: 'u1', schoolId: 's1', blockedUserIds: [], connectionIds: [] };
    const schoolOnlyRecipient = {
      uid: 'u2',
      schoolId: 's2',
      messagingPrivacy: 'school' as const,
      blockedUserIds: [],
      connectionIds: [],
    };

    expect(canMessageUser(sender, { ...schoolOnlyRecipient, uid: 'u1' }).allowed).toBe(false);
    expect(canMessageUser(sender, schoolOnlyRecipient).allowed).toBe(false);
    expect(canMessageUser(sender, schoolOnlyRecipient, true).allowed).toBe(true);
    expect(
      canMessageUser(sender, { ...schoolOnlyRecipient, schoolId: 's1', blockedUserIds: ['u1'] }).allowed
    ).toBe(false);
    expect(
      canMessageUser(sender, { ...schoolOnlyRecipient, messagingPrivacy: 'connections', connectionIds: ['u1'] }).allowed
    ).toBe(true);
    expect(
      canMessageUser(sender, { ...schoolOnlyRecipient, messagingPrivacy: 'nobody' }).allowed
    ).toBe(false);
    expect(
      canMessageUser(
        { ...sender, role: 'super_admin' },
        { ...schoolOnlyRecipient, messagingPrivacy: 'nobody' }
      ).allowed
    ).toBe(true);
  });
});
