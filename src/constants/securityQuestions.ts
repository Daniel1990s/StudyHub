export interface SecurityQuestionOption {
  id: string;
  question: string;
}

export const SECURITY_QUESTIONS_BANK: readonly SecurityQuestionOption[] = [
  { id: 'q1', question: 'What was the name of your first school?' },
  { id: 'q2', question: 'What is your favorite color?' },
  { id: 'q3', question: 'What is your favorite movie title?' },
  { id: 'q4', question: 'What is your nickname?' },
  { id: 'q5', question: 'What was the name of the first town you lived in?' },
  { id: 'q6', question: 'What was your favorite childhood book?' },
] as const;

export const MIN_SECURITY_QUESTIONS = 3;

export interface SecurityQuestionEntry {
  questionId: string;
  answer: string;
  confirmAnswer?: string;
}

export function normalizeSecurityAnswer(answer: string): string {
  return answer
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

export function validateSecurityQuestionsSetup(
  entries: SecurityQuestionEntry[],
  requireConfirmation = true
): { valid: boolean; reason?: string } {
  if (!Array.isArray(entries) || entries.length < MIN_SECURITY_QUESTIONS) {
    return {
      valid: false,
      reason: `Please select and answer at least ${MIN_SECURITY_QUESTIONS} security questions.`,
    };
  }

  const validIds = new Set(SECURITY_QUESTIONS_BANK.map((q) => q.id));
  const seenIds = new Set<string>();

  for (let i = 0; i < entries.length; i += 1) {
    const item = entries[i];
    if (!item.questionId || !validIds.has(item.questionId)) {
      return { valid: false, reason: `Please select a valid question for Security Question ${i + 1}.` };
    }
    if (seenIds.has(item.questionId)) {
      return { valid: false, reason: 'Please choose different security questions without duplicates.' };
    }
    seenIds.add(item.questionId);

    const normalized = normalizeSecurityAnswer(item.answer ?? '');
    if (normalized.length < 2) {
      return { valid: false, reason: `Answer for Security Question ${i + 1} must be at least 2 characters.` };
    }

    if (requireConfirmation) {
      const normalizedConfirm = normalizeSecurityAnswer(item.confirmAnswer ?? '');
      if (normalized !== normalizedConfirm) {
        return { valid: false, reason: `Confirmation answer for Security Question ${i + 1} does not match.` };
      }
    }
  }

  return { valid: true };
}
