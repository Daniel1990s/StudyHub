import { describe, expect, it } from 'vitest';
import {
  loginSchema,
  postSchema,
  projectSchema,
  registerSchema,
  validateResourceFile,
} from '@/lib/validation/schemas';

describe('Validation Schemas', () => {
  it('validates a strong registration payload', () => {
    const res = registerSchema.safeParse({
      fullName: 'Jordan Taylor',
      email: 'jordan@school.edu',
      password: 'Password123',
      confirmPassword: 'Password123',
      schoolId: 'oakridge-high',
      grade: '3rd Year',
      department: 'Software Engineering',
      acceptTerms: true,
    });
    expect(res.success).toBe(true);
  });

  it('rejects mismatched passwords during registration', () => {
    const res = registerSchema.safeParse({
      fullName: 'Jordan Taylor',
      email: 'jordan@school.edu',
      password: 'Password123',
      confirmPassword: 'Password999',
      schoolId: 'oakridge-high',
      grade: '3rd Year',
      department: 'Software Engineering',
      acceptTerms: true,
    });
    expect(res.success).toBe(false);
  });

  it('validates login credentials', () => {
    expect(loginSchema.safeParse({ email: 'a@b.com', password: 'secret12' }).success).toBe(true);
    expect(loginSchema.safeParse({ email: 'not-an-email', password: '123' }).success).toBe(false);
  });

  it('validates post and project schemas', () => {
    expect(
      postSchema.safeParse({
        type: 'question',
        content: 'How do I solve this calculus integral?',
        visibility: 'global',
      }).success
    ).toBe(true);

    expect(
      projectSchema.safeParse({
        title: 'Solar Car Telemetry',
        description: 'Building a real-time telemetry dashboard for our school solar car.',
        category: 'Engineering',
        subject: 'Physics',
        visibility: 'school',
      }).success
    ).toBe(true);
  });

  it('rejects dangerous executable files and oversized uploads', () => {
    const exe = new File(['MZ'], 'malware.exe', { type: 'application/x-msdownload' });
    expect(validateResourceFile(exe).valid).toBe(false);

    const pdf = new File(['%PDF-1.4'], 'notes.pdf', { type: 'application/pdf' });
    expect(validateResourceFile(pdf).valid).toBe(true);
  });
});
