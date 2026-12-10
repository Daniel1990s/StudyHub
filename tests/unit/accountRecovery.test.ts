import { describe, expect, it } from 'vitest';
import {
  normalizeSecurityAnswer,
  validateSecurityQuestionsSetup,
} from '@/constants/securityQuestions';
import {
  hashSecurityAnswer,
  hashToken,
  validatePasswordStrength,
  verifySecurityAnswer,
  verifyToken,
} from '../../api/_lib/recoveryCrypto';

describe('Account Recovery & Security Questions', () => {
  it('accepts three distinct security questions with matching answers', () => {
    const res = validateSecurityQuestionsSetup([
      { questionId: 'q1', answer: 'Addis Primary', confirmAnswer: '  addis   primary ' },
      { questionId: 'q2', answer: 'Emerald', confirmAnswer: 'emerald' },
      { questionId: 'q3', answer: 'Inception', confirmAnswer: 'INCEPTION' },
    ]);
    expect(res.valid).toBe(true);
  });

  it('rejects fewer than three questions, duplicate questions, missing answers, and mismatched confirmations', () => {
    // Fewer than 3
    expect(
      validateSecurityQuestionsSetup([
        { questionId: 'q1', answer: 'Alpha', confirmAnswer: 'Alpha' },
        { questionId: 'q2', answer: 'Blue', confirmAnswer: 'Blue' },
      ]).valid
    ).toBe(false);

    // Duplicate questions
    const dup = validateSecurityQuestionsSetup([
      { questionId: 'q1', answer: 'Alpha', confirmAnswer: 'Alpha' },
      { questionId: 'q1', answer: 'Beta', confirmAnswer: 'Beta' },
      { questionId: 'q3', answer: 'Gamma', confirmAnswer: 'Gamma' },
    ]);
    expect(dup.valid).toBe(false);
    expect(dup.reason).toContain('duplicate');

    // Missing/too short answer
    expect(
      validateSecurityQuestionsSetup([
        { questionId: 'q1', answer: ' ', confirmAnswer: ' ' },
        { questionId: 'q2', answer: 'Blue', confirmAnswer: 'Blue' },
        { questionId: 'q3', answer: 'Matrix', confirmAnswer: 'Matrix' },
      ]).valid
    ).toBe(false);

    // Mismatched confirmation
    expect(
      validateSecurityQuestionsSetup([
        { questionId: 'q1', answer: 'Alpha', confirmAnswer: 'Alpha' },
        { questionId: 'q2', answer: 'Blue', confirmAnswer: 'Green' },
        { questionId: 'q3', answer: 'Matrix', confirmAnswer: 'Matrix' },
      ]).valid
    ).toBe(false);
  });

  it('hashes normalized answers with unique salts and verifies securely', () => {
    expect(normalizeSecurityAnswer('  My   First  School ')).toBe('my first school');

    const h1 = hashSecurityAnswer('  Blue Sky ');
    const h2 = hashSecurityAnswer('blue sky');

    // Unique salts produce distinct hashes
    expect(h1.salt).not.toBe(h2.salt);
    expect(h1.hash).not.toBe(h2.hash);
    expect(h1.hash).not.toContain('blue');

    // Correct normalized answers pass
    expect(verifySecurityAnswer('BLUE   SKY', h1.salt, h1.hash)).toBe(true);
    expect(verifySecurityAnswer('blue sky', h2.salt, h2.hash)).toBe(true);

    // Incorrect answers fail
    expect(verifySecurityAnswer('red sky', h1.salt, h1.hash)).toBe(false);
    expect(verifySecurityAnswer('', h1.salt, h1.hash)).toBe(false);
  });

  it('verifies recovery reset tokens using timing-safe SHA-256 comparison', () => {
    const token = 'secret-recovery-token-123';
    const tokenHash = hashToken(token);
    expect(tokenHash).not.toBe(token);
    expect(verifyToken(token, tokenHash)).toBe(true);
    expect(verifyToken('wrong-token', tokenHash)).toBe(false);
    expect(verifyToken('', tokenHash)).toBe(false);
  });

  it('enforces password strength and confirmation match on password reset', () => {
    expect(validatePasswordStrength('StrongPass1', 'StrongPass1').valid).toBe(true);
    expect(validatePasswordStrength('short1A', 'short1A').valid).toBe(false);
    expect(validatePasswordStrength('alllowercase1', 'alllowercase1').valid).toBe(false);
    expect(validatePasswordStrength('ALLUPPERCASE1', 'ALLUPPERCASE1').valid).toBe(false);
    expect(validatePasswordStrength('NoNumbersHere', 'NoNumbersHere').valid).toBe(false);
    expect(validatePasswordStrength('StrongPass1', 'DifferentPass1').valid).toBe(false);
  });
});
