import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { callApi, resolveApiUrl } from '@/lib/api/client';
import { requireAuth, requireDb } from '@/lib/firebase/config';
import { uploadFileToStorage } from '@/lib/storage/upload';
import type { SecurityQuestionEntry, SecurityQuestionOption } from '@/constants/securityQuestions';
import type { RegistrationRequest, School } from '@/types';

export interface RegisterPayload {
  fullName: string;
  email: string;
  password: string;
  schoolId: string;
  schoolName?: string;
  grade: string;
  department?: string;
  section?: string;
  bio?: string;
  interests?: string[];
  photoFile?: File | null;
}

export async function fetchActiveSchools(): Promise<School[]> {
  const db = requireDb();
  const q = query(collection(db, 'schools'), where('status', '==', 'active'));
  const snapshot = await getDocs(q);
  return snapshot.docs
    .map((d) => ({ id: d.id, ...d.data() }) as School)
    .sort((a, b) => a.name.localeCompare(b.name));
}

export async function loginWithEmail(email: string, password: string) {
  const auth = requireAuth();
  return signInWithEmailAndPassword(auth, email, password);
}

export async function sendPasswordReset(email: string) {
  const auth = requireAuth();
  return sendPasswordResetEmail(auth, email);
}

export async function resendVerification(user: User) {
  return sendEmailVerification(user);
}

export async function registerStudent(payload: RegisterPayload) {
  const auth = requireAuth();
  const db = requireDb();

  const credential = await createUserWithEmailAndPassword(auth, payload.email, payload.password);
  const user = credential.user;

  try {
    sessionStorage.setItem(
      `studyhub_pending_reg_${user.uid}`,
      JSON.stringify({
        fullName: payload.fullName,
        email: payload.email,
        schoolId: payload.schoolId,
        schoolName: payload.schoolName || '',
        grade: payload.grade,
        department: payload.department || '',
        section: payload.section || '',
        bio: payload.bio || '',
        interests: payload.interests ?? [],
      })
    );
  } catch {
    // ignore storage quota errors
  }

  try {
    sessionStorage.setItem(`studyhub_verif_sent_${user.uid}`, 'pending');
  } catch {
    // ignore storage quota errors
  }

  const verificationPromise = sendEmailVerification(user)
    .then(() => {
      try {
        sessionStorage.setItem(`studyhub_verif_sent_${user.uid}`, '1');
      } catch {
        // ignore
      }
      return true;
    })
    .catch(() => {
      try {
        sessionStorage.removeItem(`studyhub_verif_sent_${user.uid}`);
      } catch {
        // ignore
      }
      return false;
    });

  const usernameBase = payload.fullName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')
    .slice(0, 16);
  const username = `${usernameBase || 'student'}_${user.uid.slice(0, 5)}`;

  const batch = writeBatch(db);
  const userRef = doc(db, 'users', user.uid);
  const reqRef = doc(db, 'registrationRequests', user.uid);

  batch.set(userRef, {
    uid: user.uid,
    fullName: payload.fullName,
    username,
    email: payload.email,
    photoURL: '',
    schoolId: payload.schoolId,
    schoolName: payload.schoolName || '',
    grade: payload.grade,
    department: payload.department || '',
    section: payload.section || '',
    bio: payload.bio || '',
    interests: payload.interests ?? [],
    skills: [],
    role: 'student',
    accountStatus: 'pending',
    emailVerified: false,
    messagingPrivacy: 'school',
    profileVisibility: 'school',
    showSchool: true,
    onlineStatusPreference: true,
    showActivity: true,
    allowDiscovery: true,
    blockedUserIds: [],
    connectionIds: [],
    badges: [],
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(reqRef, {
    uid: user.uid,
    fullName: payload.fullName,
    email: payload.email,
    schoolId: payload.schoolId,
    schoolName: payload.schoolName || '',
    grade: payload.grade,
    department: payload.department || '',
    section: payload.section || '',
    bio: payload.bio || '',
    interests: payload.interests ?? [],
    emailVerified: false,
    status: 'pending',
    submittedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch {
    await callApi('/api/auth-admin', {
      action: 'ensureRegistrationProfile',
      profile: {
        fullName: payload.fullName,
        email: payload.email,
        schoolId: payload.schoolId,
        schoolName: payload.schoolName || '',
        grade: payload.grade,
        department: payload.department || '',
        section: payload.section || '',
        bio: payload.bio || '',
        interests: payload.interests ?? [],
      },
    });
  }
  await updateProfile(user, { displayName: payload.fullName }).catch(() => null);
  await verificationPromise;

  if (payload.photoFile) {
    try {
      const uploaded = await uploadFileToStorage(payload.photoFile, `avatars/${user.uid}`);
      await updateProfile(user, { photoURL: uploaded.url }).catch(() => null);
      await setDoc(userRef, { photoURL: uploaded.url, updatedAt: serverTimestamp() }, { merge: true }).catch(() => null);
    } catch {
      // Photo upload is optional during registration
    }
  }

  return user;
}

export async function fetchMyRegistrationRequest(uid: string): Promise<RegistrationRequest | null> {
  const db = requireDb();
  const snap = await getDoc(doc(db, 'registrationRequests', uid));
  if (!snap.exists()) return null;
  return { id: snap.id, ...snap.data() } as RegistrationRequest;
}

export async function syncEmailVerifiedFlag(user: User) {
  if (!user.emailVerified) return;
  const db = requireDb();
  await setDoc(doc(db, 'users', user.uid), { emailVerified: true, updatedAt: serverTimestamp() }, { merge: true });
}

async function callPublicRecoveryApi<TResponse>(body: Record<string, unknown>): Promise<TResponse> {
  const res = await fetch(resolveApiUrl('/api/account-recovery'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string } & TResponse;
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status}).`);
  }
  return data;
}

export async function saveSecurityQuestions(questions: SecurityQuestionEntry[]) {
  return callApi<{ ok: boolean; selectedQuestionIds: string[] }>('/api/account-recovery', {
    action: 'saveQuestions',
    questions,
  });
}

export async function getSecurityQuestionsStatus() {
  return callApi<{ configured: boolean; selectedQuestionIds: string[] }>('/api/account-recovery', {
    action: 'getQuestionsStatus',
  });
}

export async function startAccountRecovery(email: string) {
  return callPublicRecoveryApi<{
    sessionId: string | null;
    questions: SecurityQuestionOption[];
  }>({
    action: 'startRecovery',
    email,
  });
}

export async function verifyRecoveryAnswers(
  sessionId: string,
  answers: Array<{ questionId: string; answer: string }>
) {
  return callPublicRecoveryApi<{ verified: boolean; resetToken: string }>({
    action: 'verifyAnswers',
    sessionId,
    answers,
  });
}

export async function completeRecoveryPasswordReset(params: {
  sessionId: string;
  resetToken: string;
  newPassword: string;
  confirmPassword: string;
}) {
  return callPublicRecoveryApi<{ ok: boolean }>({
    action: 'completePasswordReset',
    ...params,
  });
}
