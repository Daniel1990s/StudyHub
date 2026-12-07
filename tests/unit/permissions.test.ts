import { describe, expect, it } from 'vitest';
import { canCreateProjects, canModerateSchool, isAdminRole } from '@/constants/roles';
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
    expect(isAdminRole('school_admin')).toBe(true);
    expect(isAdminRole('project_leader')).toBe(false);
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
