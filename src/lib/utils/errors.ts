const FIREBASE_ERROR_MAP: Record<string, string> = {
  'auth/invalid-credential': 'The email or password you entered is incorrect.',
  'auth/user-not-found': 'No account was found with that email address.',
  'auth/wrong-password': 'The email or password you entered is incorrect.',
  'auth/email-already-in-use': 'An account with this email address already exists.',
  'auth/weak-password': 'Please choose a stronger password (at least 8 characters with mixed types).',
  'auth/too-many-requests': 'Too many attempts. Please wait a few minutes and try again.',
  'auth/network-request-failed': 'Network error. Please check your connection and try again.',
  'auth/requires-recent-login': 'For your security, please sign in again before making this change.',
  'permission-denied': 'You do not have permission to perform this action.',
  'unavailable': 'The service is temporarily unavailable. Please try again shortly.',
  'not-found': 'The requested item could not be found.',
  'already-exists': 'This record already exists.',
  'failed-precondition': 'This action cannot be completed in the current state.',
  'resource-exhausted': 'Rate limit reached. Please wait a moment and try again.',
};

/**
 * Converts raw Firebase or runtime errors into student-friendly messages
 * while preserving detailed error info in developer console logs.
 */
export function getFriendlyErrorMessage(error: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (!error) return fallback;

  if (import.meta.env.DEV) {
    console.error('[StudyHub Error]', error);
  }

  if (typeof error === 'object' && error !== null) {
    const code = 'code' in error && typeof error.code === 'string' ? error.code : undefined;
    if (code) {
      const normalized = code.replace(/^functions\//, '');
      if (FIREBASE_ERROR_MAP[normalized]) {
        return FIREBASE_ERROR_MAP[normalized];
      }
    }
    if ('message' in error && typeof error.message === 'string') {
      const msg = error.message;
      // Avoid leaking raw Firebase internal prefixes
      if (!msg.includes('Firebase:') && !msg.includes('auth/') && msg.length < 180) {
        return msg;
      }
    }
  }

  if (typeof error === 'string' && error.length < 180) {
    return error;
  }

  return fallback;
}
