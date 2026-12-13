import crypto from 'node:crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { FieldValue } from 'firebase-admin/firestore';
import { z } from 'zod';
import { ApiError, getAdminServices, handleApiError } from './_lib/firebaseAdmin';
import {
  hashSecurityAnswer,
  hashToken,
  MAX_RECOVERY_ATTEMPTS,
  MIN_SECURITY_QUESTIONS,
  normalizeAnswer,
  RECOVERY_SESSION_TTL_MS,
  RECOVERY_START_RATE_LIMIT_MAX,
  RECOVERY_START_RATE_WINDOW_MS,
  SECURITY_QUESTIONS_MAP,
  validatePasswordStrength,
  verifySecurityAnswer,
  verifyToken,
} from './_lib/recoveryCrypto';

const saveQuestionsSchema = z.object({
  action: z.literal('saveQuestions'),
  questions: z
    .array(
      z.object({
        questionId: z.string().min(1),
        answer: z.string().min(1),
        confirmAnswer: z.string().optional(),
      })
    )
    .min(MIN_SECURITY_QUESTIONS),
});

const statusSchema = z.object({
  action: z.literal('getQuestionsStatus'),
});

const startSchema = z.object({
  action: z.literal('startRecovery'),
  email: z.string().trim().email(),
});

const verifySchema = z.object({
  action: z.literal('verifyAnswers'),
  sessionId: z.string().min(1),
  answers: z
    .array(
      z.object({
        questionId: z.string().min(1),
        answer: z.string(),
      })
    )
    .min(MIN_SECURITY_QUESTIONS),
});

const completeSchema = z.object({
  action: z.literal('completePasswordReset'),
  sessionId: z.string().min(1),
  resetToken: z.string().min(1),
  newPassword: z.string().min(1),
  confirmPassword: z.string().min(1),
});

async function getSignedInCaller(req: VercelRequest): Promise<{ uid: string; authTimeSec: number }> {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    throw new ApiError(401, 'Authentication is required.');
  }
  const token = header.slice('Bearer '.length).trim();
  const { auth } = getAdminServices();
  const decoded = await auth.verifyIdToken(token);
  return {
    uid: decoded.uid,
    authTimeSec: typeof decoded.auth_time === 'number' ? decoded.auth_time : 0,
  };
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const body = req.body ?? {};
    const { db, auth } = getAdminServices();

    if (body.action === 'getQuestionsStatus') {
      statusSchema.parse(body);
      const caller = await getSignedInCaller(req);
      const snap = await db.collection('securityQuestionRecovery').doc(caller.uid).get();
      if (!snap.exists) {
        return res.json({ configured: false, selectedQuestionIds: [] });
      }
      const data = snap.data()!;
      return res.json({
        configured: true,
        selectedQuestionIds: Array.isArray(data.selectedQuestionIds) ? data.selectedQuestionIds : [],
      });
    }

    if (body.action === 'saveQuestions') {
      const parsed = saveQuestionsSchema.parse(body);
      const caller = await getSignedInCaller(req);

      const seen = new Set<string>();
      const verifiers: Array<{ questionId: string; salt: string; hash: string }> = [];
      const selectedQuestionIds: string[] = [];

      for (const item of parsed.questions) {
        if (!SECURITY_QUESTIONS_MAP[item.questionId]) {
          throw new ApiError(400, 'Invalid security question selected.');
        }
        if (seen.has(item.questionId)) {
          throw new ApiError(400, 'Duplicate security questions are not allowed.');
        }
        seen.add(item.questionId);

        const norm = normalizeAnswer(item.answer);
        if (norm.length < 2) {
          throw new ApiError(400, 'Each security answer must be at least 2 characters.');
        }
        if (item.confirmAnswer !== undefined && normalizeAnswer(item.confirmAnswer) !== norm) {
          throw new ApiError(400, 'Security answer confirmation does not match.');
        }

        const hashed = hashSecurityAnswer(item.answer);
        verifiers.push({ questionId: item.questionId, salt: hashed.salt, hash: hashed.hash });
        selectedQuestionIds.push(item.questionId);
      }

      const recRef = db.collection('securityQuestionRecovery').doc(caller.uid);
      const existingSnap = await recRef.get();
      if (existingSnap.exists) {
        const nowSec = Math.floor(Date.now() / 1000);
        if (!caller.authTimeSec || nowSec - caller.authTimeSec > 300) {
          throw new ApiError(403, 'Please re-verify your password before updating security questions.');
        }
      }

      await recRef.set(
        {
          userId: caller.uid,
          selectedQuestionIds,
          verifiers,
          ...(existingSnap.exists ? {} : { createdAt: FieldValue.serverTimestamp() }),
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );

      return res.json({ ok: true, selectedQuestionIds });
    }

    if (body.action === 'startRecovery') {
      const { email } = startSchema.parse(body);
      const emailKey = hashToken(email.toLowerCase());
      const rateRef = db.collection('recoverySessions').doc(`rate_${emailKey}`);
      const now = Date.now();

      await db.runTransaction(async (tx) => {
        const rateSnap = await tx.get(rateRef);
        const rateData = rateSnap.exists ? rateSnap.data()! : null;
        const windowStart = typeof rateData?.windowStartMs === 'number' ? rateData.windowStartMs : now;
        const count = typeof rateData?.count === 'number' ? rateData.count : 0;

        if (now - windowStart < RECOVERY_START_RATE_WINDOW_MS) {
          if (count >= RECOVERY_START_RATE_LIMIT_MAX) {
            throw new ApiError(429, 'Too many recovery attempts. Please wait 15 minutes and try again.');
          }
          tx.set(rateRef, { windowStartMs: windowStart, count: count + 1, updatedAt: FieldValue.serverTimestamp() });
        } else {
          tx.set(rateRef, { windowStartMs: now, count: 1, updatedAt: FieldValue.serverTimestamp() });
        }
      });

      const userRecord = await auth.getUserByEmail(email).catch(() => null);
      if (!userRecord) {
        return res.json({ sessionId: null, questions: [] });
      }

      const recSnap = await db.collection('securityQuestionRecovery').doc(userRecord.uid).get();
      if (!recSnap.exists) {
        return res.json({ sessionId: null, questions: [] });
      }

      const recData = recSnap.data()!;
      const selectedIds = Array.isArray(recData.selectedQuestionIds) ? (recData.selectedQuestionIds as string[]) : [];
      if (selectedIds.length < MIN_SECURITY_QUESTIONS) {
        return res.json({ sessionId: null, questions: [] });
      }

      const sessionId = crypto.randomBytes(24).toString('hex');
      await db.collection('recoverySessions').doc(sessionId).set({
        uid: userRecord.uid,
        selectedQuestionIds: selectedIds,
        failedAttempts: 0,
        maxAttempts: MAX_RECOVERY_ATTEMPTS,
        verified: false,
        used: false,
        expiresAtMs: now + RECOVERY_SESSION_TTL_MS,
        createdAt: FieldValue.serverTimestamp(),
      });

      return res.json({
        sessionId,
        questions: selectedIds.map((id) => ({
          id,
          question: SECURITY_QUESTIONS_MAP[id] ?? 'Security question',
        })),
      });
    }

    if (body.action === 'verifyAnswers') {
      const { sessionId, answers } = verifySchema.parse(body);
      const sessionRef = db.collection('recoverySessions').doc(sessionId);

      const result = await db.runTransaction(async (tx) => {
        const sessionSnap = await tx.get(sessionRef);
        if (!sessionSnap.exists) {
          throw new ApiError(400, 'Invalid or expired recovery session.');
        }
        const session = sessionSnap.data()!;
        const now = Date.now();
        if (session.used) {
          throw new ApiError(400, 'This recovery session has already been used.');
        }
        if (typeof session.expiresAtMs !== 'number' || now > session.expiresAtMs) {
          throw new ApiError(400, 'Recovery session expired. Please start again.');
        }
        const failedAttempts = typeof session.failedAttempts === 'number' ? session.failedAttempts : 0;
        const maxAttempts = typeof session.maxAttempts === 'number' ? session.maxAttempts : MAX_RECOVERY_ATTEMPTS;
        if (failedAttempts >= maxAttempts) {
          throw new ApiError(429, 'Too many failed verification attempts. Please start a new recovery session later.');
        }

        const recSnap = await tx.get(db.collection('securityQuestionRecovery').doc(String(session.uid)));
        if (!recSnap.exists) {
          throw new ApiError(400, 'Security questions are not configured for this account.');
        }
        const verifiers = (recSnap.data()!.verifiers ?? []) as Array<{
          questionId: string;
          salt: string;
          hash: string;
        }>;

        const answersByQ = new Map<string, string>();
        for (const a of answers) {
          answersByQ.set(a.questionId, a.answer);
        }

        let allMatched = verifiers.length >= MIN_SECURITY_QUESTIONS;
        for (const v of verifiers) {
          const provided = answersByQ.get(v.questionId) ?? '';
          if (!verifySecurityAnswer(provided, v.salt, v.hash)) {
            allMatched = false;
          }
        }

        if (!allMatched) {
          const nextAttempts = failedAttempts + 1;
          tx.update(sessionRef, {
            failedAttempts: nextAttempts,
            updatedAt: FieldValue.serverTimestamp(),
          });
          return { ok: false as const, remaining: Math.max(0, maxAttempts - nextAttempts) };
        }

        const resetToken = crypto.randomBytes(32).toString('hex');
        tx.update(sessionRef, {
          verified: true,
          resetTokenHash: hashToken(resetToken),
          verifiedAtMs: now,
          expiresAtMs: now + 5 * 60 * 1000,
          updatedAt: FieldValue.serverTimestamp(),
        });
        return { ok: true as const, resetToken };
      });

      if (!result.ok) {
        if (result.remaining === 0) {
          throw new ApiError(429, 'Too many failed verification attempts. Please start a new recovery session later.');
        }
        throw new ApiError(400, 'Verification failed. One or more answers did not match.');
      }

      return res.json({ verified: true, resetToken: result.resetToken });
    }

    if (body.action === 'completePasswordReset') {
      const { sessionId, resetToken, newPassword, confirmPassword } = completeSchema.parse(body);
      const pwCheck = validatePasswordStrength(newPassword, confirmPassword);
      if (!pwCheck.valid) {
        throw new ApiError(400, pwCheck.reason ?? 'Invalid password.');
      }

      const sessionRef = db.collection('recoverySessions').doc(sessionId);
      const uid = await db.runTransaction(async (tx) => {
        const sessionSnap = await tx.get(sessionRef);
        if (!sessionSnap.exists) {
          throw new ApiError(400, 'Invalid or expired recovery session.');
        }
        const session = sessionSnap.data()!;
        const now = Date.now();
        if (session.used) {
          throw new ApiError(400, 'This recovery session has already been used.');
        }
        if (!session.verified) {
          throw new ApiError(403, 'Security verification has not been completed.');
        }
        if (typeof session.expiresAtMs !== 'number' || now > session.expiresAtMs) {
          throw new ApiError(400, 'Recovery session expired. Please start again.');
        }
        if (!verifyToken(resetToken, String(session.resetTokenHash ?? ''))) {
          throw new ApiError(403, 'Invalid recovery token.');
        }
        tx.update(sessionRef, {
          used: true,
          completedAt: FieldValue.serverTimestamp(),
        });
        return String(session.uid);
      });

      await auth.updateUser(uid, { password: newPassword });
      return res.json({ ok: true });
    }

    throw new ApiError(400, 'Unsupported recovery action.');
  } catch (err) {
    return handleApiError(res, err);
  }
}
