import crypto from 'node:crypto';

export const SECURITY_QUESTIONS_MAP: Record<string, string> = {
  q1: 'What was the name of your first school?',
  q2: 'What is your favorite color?',
  q3: 'What is your favorite movie title?',
  q4: 'What is your nickname?',
  q5: 'What was the name of the first town you lived in?',
  q6: 'What was your favorite childhood book?',
};

export const MIN_SECURITY_QUESTIONS = 3;
export const MAX_RECOVERY_ATTEMPTS = 5;
export const RECOVERY_SESSION_TTL_MS = 10 * 60 * 1000;
export const RECOVERY_START_RATE_LIMIT_MAX = 5;
export const RECOVERY_START_RATE_WINDOW_MS = 15 * 60 * 1000;

export function normalizeAnswer(answer: string): string {
  return answer
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

export function hashSecurityAnswer(answer: string): { salt: string; hash: string } {
  const normalized = normalizeAnswer(answer);
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(normalized, salt, 64).toString('hex');
  return { salt, hash: derived };
}

export function verifySecurityAnswer(answer: string, salt: string, expectedHashHex: string): boolean {
  const normalized = normalizeAnswer(answer);
  if (!normalized || !salt || !expectedHashHex) return false;
  const derived = crypto.scryptSync(normalized, salt, 64);
  const expected = Buffer.from(expectedHashHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function verifyToken(token: string, expectedHashHex: string): boolean {
  if (!token || !expectedHashHex) return false;
  const actual = Buffer.from(hashToken(token), 'hex');
  const expected = Buffer.from(expectedHashHex, 'hex');
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

export function validatePasswordStrength(
  password: string,
  confirmPassword: string
): { valid: boolean; reason?: string } {
  if (password.length < 8) {
    return { valid: false, reason: 'Password must be at least 8 characters.' };
  }
  if (!/[A-Z]/.test(password)) {
    return { valid: false, reason: 'Password must include at least one uppercase letter.' };
  }
  if (!/[a-z]/.test(password)) {
    return { valid: false, reason: 'Password must include at least one lowercase letter.' };
  }
  if (!/[0-9]/.test(password)) {
    return { valid: false, reason: 'Password must include at least one number.' };
  }
  if (password !== confirmPassword) {
    return { valid: false, reason: 'Passwords do not match.' };
  }
  return { valid: true };
}
