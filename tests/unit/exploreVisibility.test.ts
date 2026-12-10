import { describe, expect, it } from 'vitest';
import {
  isStudentDiscoverableToViewer,
  validateDiscoveryAcademicInfo,
} from '@/services/communityService';
import { validateChatRequestSend } from '@/services/communicationService';

describe('Explore University & Department Visibility', () => {
  const viewer = {
    uid: 'viewer-1',
    schoolId: 'aau',
    department: 'Computer Science',
    blockedUserIds: [],
  };

  const baseStudent = {
    uid: 'student-2',
    schoolId: 'aau',
    department: 'Computer Science',
    allowDiscovery: true,
    profileVisibility: 'school' as const,
    accountStatus: 'approved' as const,
    blockedUserIds: [],
  };

  it('1. Same university + same department + same year -> Visible', () => {
    expect(isStudentDiscoverableToViewer(baseStudent, viewer, 'student')).toBe(true);
  });

  it('2. Same university + same department + different year -> Visible (case-insensitive dept)', () => {
    expect(
      isStudentDiscoverableToViewer(
        { ...baseStudent, department: 'computer science' },
        viewer,
        'student'
      )
    ).toBe(true);
  });

  it('3. Same university + different department -> Hidden', () => {
    expect(
      isStudentDiscoverableToViewer(
        { ...baseStudent, department: 'Software Engineering' },
        viewer,
        'student'
      )
    ).toBe(false);
  });

  it('4. Different university + same department -> Hidden', () => {
    expect(
      isStudentDiscoverableToViewer(
        { ...baseStudent, schoolId: 'astu' },
        viewer,
        'student'
      )
    ).toBe(false);
  });

  it('4b. Different university + different department -> Hidden', () => {
    expect(
      isStudentDiscoverableToViewer(
        { ...baseStudent, schoolId: 'astu', department: 'Law' },
        viewer,
        'student'
      )
    ).toBe(false);
  });

  it('4c. Missing university or missing department -> Not discoverable', () => {
    expect(
      isStudentDiscoverableToViewer(
        { ...baseStudent, schoolId: '' },
        viewer,
        'student'
      )
    ).toBe(false);
    expect(
      isStudentDiscoverableToViewer(
        { ...baseStudent, department: '' },
        viewer,
        'student'
      )
    ).toBe(false);
  });

  it('5. Hidden profile (allowDiscovery=false or profileVisibility=private) -> Not discoverable', () => {
    expect(
      isStudentDiscoverableToViewer(
        { ...baseStudent, allowDiscovery: false },
        viewer,
        'student'
      )
    ).toBe(false);
    expect(
      isStudentDiscoverableToViewer(
        { ...baseStudent, profileVisibility: 'private' },
        viewer,
        'student'
      )
    ).toBe(false);
  });

  it('6. Missing Year/Batch -> Still discoverable if university and department match', () => {
    const check = validateDiscoveryAcademicInfo(
      { schoolId: 'aau', department: 'Computer Science' },
      { id: 'aau', status: 'active' }
    );
    expect(check.valid).toBe(true);
    expect(isStudentDiscoverableToViewer(baseStudent, viewer, 'student')).toBe(true);
  });

  it('validates university and department before enabling discovery', () => {
    expect(validateDiscoveryAcademicInfo({ schoolId: '', department: 'Computer Science' }).valid).toBe(false);
    expect(validateDiscoveryAcademicInfo({ schoolId: 'aau', department: '' }).valid).toBe(false);
    expect(
      validateDiscoveryAcademicInfo(
        { schoolId: 'aau', department: 'Law' },
        { id: 'aau', status: 'active', departments: ['Computer Science', 'Software Engineering'] }
      ).valid
    ).toBe(false);
    expect(
      validateDiscoveryAcademicInfo(
        { schoolId: 'aau', department: 'Computer Science' },
        { id: 'aau', status: 'inactive' }
      ).valid
    ).toBe(false);
  });

  it('7. Chat requests across different universities and departments remain permitted', () => {
    expect(
      validateChatRequestSend({
        senderUid: 'student-aau-cs',
        recipientUid: 'student-astu-law',
        existingOutgoingStatus: null,
        existingIncomingStatus: null,
      }).allowed
    ).toBe(true);
  });

  it('8. Admins (super_admin, school_admin, department_admin) can see private profiles within their scope', () => {
    const privateStudent = {
      ...baseStudent,
      profileVisibility: 'private' as const,
      allowDiscovery: false,
    };

    // Regular student cannot see private profile
    expect(isStudentDiscoverableToViewer(privateStudent, viewer, 'student')).toBe(false);

    // Super Admin can see private profiles across all universities and departments
    expect(
      isStudentDiscoverableToViewer(
        { ...privateStudent, schoolId: 'astu', department: 'Law' },
        { uid: 'sa-1', schoolId: '', department: '', blockedUserIds: [] },
        'super_admin'
      )
    ).toBe(true);

    // University Admin can see private profiles within their own university (any department), not other universities
    expect(
      isStudentDiscoverableToViewer(
        { ...privateStudent, department: 'Law' },
        { uid: 'ua-1', schoolId: 'aau', department: '', blockedUserIds: [] },
        'school_admin'
      )
    ).toBe(true);
    expect(
      isStudentDiscoverableToViewer(
        { ...privateStudent, schoolId: 'astu' },
        { uid: 'ua-1', schoolId: 'aau', department: '', blockedUserIds: [] },
        'school_admin'
      )
    ).toBe(false);

    // Department Sub-Admin can see private profiles within their own university + department only
    expect(
      isStudentDiscoverableToViewer(
        privateStudent,
        { uid: 'da-1', schoolId: 'aau', department: 'Computer Science', blockedUserIds: [] },
        'department_admin'
      )
    ).toBe(true);
    expect(
      isStudentDiscoverableToViewer(
        { ...privateStudent, department: 'Law' },
        { uid: 'da-1', schoolId: 'aau', department: 'Computer Science', blockedUserIds: [] },
        'department_admin'
      )
    ).toBe(false);
  });
});
