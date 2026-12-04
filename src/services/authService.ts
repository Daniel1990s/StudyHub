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
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { requireAuth, requireDb, requireStorage } from '@/lib/firebase/config';
import type { RegistrationRequest, School } from '@/types';

export interface RegisterPayload {
  fullName: string;
  email: string;
  password: string;
  schoolId: string;
  schoolName?: string;
  grade: string;
  department?: string;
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

  let photoURL = '';
  if (payload.photoFile) {
    const storage = requireStorage();
    const safeName = payload.photoFile.name.replace(/[^a-zA-Z0-9._-]/g, '_');
    const photoRef = ref(storage, `avatars/${user.uid}/${Date.now()}_${safeName}`);
    await uploadBytes(photoRef, payload.photoFile, { contentType: payload.photoFile.type });
    photoURL = await getDownloadURL(photoRef);
  }

  await updateProfile(user, {
    displayName: payload.fullName,
    ...(photoURL ? { photoURL } : {}),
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
    photoURL: photoURL || '',
    schoolId: payload.schoolId,
    schoolName: payload.schoolName || '',
    grade: payload.grade,
    department: payload.department || '',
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
    bio: payload.bio || '',
    interests: payload.interests ?? [],
    status: 'pending',
    submittedAt: serverTimestamp(),
  });

  await batch.commit();
  await sendEmailVerification(user);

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
