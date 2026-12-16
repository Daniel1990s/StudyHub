import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { doc, onSnapshot, serverTimestamp, Timestamp, updateDoc } from 'firebase/firestore';
import { auth, db, isFirebaseConfigured } from '@/lib/firebase/config';
import { queryClient } from '@/lib/queryClient';
import { clearAccountLocalData } from '@/lib/mobile/preferences';
import { useOfflineSyncStore } from '@/lib/mobile/offlineQueue';
import { unregisterPushNotifications } from '@/lib/mobile/pushNotifications';
import { useThemeStore } from '@/stores/themeStore';
import type { AccountStatus, UserProfile, UserRole } from '@/types';

interface AuthClaims {
  role?: UserRole;
  schoolId?: string;
  accountStatus?: AccountStatus;
}

interface AuthContextValue {
  firebaseUser: User | null;
  profile: UserProfile | null;
  claims: AuthClaims;
  role: UserRole;
  accountStatus: AccountStatus | null;
  emailVerified: boolean;
  loading: boolean;
  refreshAuth: () => Promise<boolean>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [claims, setClaims] = useState<AuthClaims>({});
  const [loading, setLoading] = useState<boolean>(isFirebaseConfigured);
  const lastPresenceWriteRef = useRef(0);

  const updatePresence = useCallback(async (uid: string, online: boolean, force = false) => {
    if (!db || !uid) return;
    const now = Date.now();
    if (online && !force && now - lastPresenceWriteRef.current < 15_000) return;
    lastPresenceWriteRef.current = now;
    try {
      await updateDoc(doc(db, 'users', uid), {
        lastActiveAt: online ? serverTimestamp() : Timestamp.fromMillis(now - 5 * 60 * 1000),
        updatedAt: serverTimestamp(),
      });
    } catch {
      // Presence writes may fail if offline or user doc not created yet
    }
  }, []);

  const loadClaims = useCallback(async (user: User, forceRefresh = false) => {
    try {
      const tokenResult = await user.getIdTokenResult(forceRefresh);
      const raw = tokenResult.claims;
      setClaims({
        role: (raw.role as UserRole | undefined) ?? undefined,
        schoolId: (raw.schoolId as string | undefined) ?? undefined,
        accountStatus: (raw.accountStatus as AccountStatus | undefined) ?? undefined,
      });
    } catch {
      setClaims({});
    }
  }, []);

  useEffect(() => {
    if (!isFirebaseConfigured || !auth || !db) {
      setLoading(false);
      return;
    }

    let unsubscribeProfile: (() => void) | null = null;

    const unsubscribeAuth = onAuthStateChanged(auth, async (user) => {
      if (unsubscribeProfile) {
        unsubscribeProfile();
        unsubscribeProfile = null;
      }

      setFirebaseUser(user);
      void useOfflineSyncStore.getState().setUid(user?.uid ?? null);
      if (!user) {
        setProfile(null);
        setClaims({});
        setLoading(false);
        return;
      }

      await loadClaims(user);

      unsubscribeProfile = onSnapshot(
        doc(db!, 'users', user.uid),
        (snapshot) => {
          if (snapshot.exists()) {
            const nextProfile = { uid: snapshot.id, ...snapshot.data() } as UserProfile;
            setProfile(nextProfile);
            if (nextProfile.homeLayout) {
              useThemeStore.getState().setHomeLayout(nextProfile.homeLayout);
            }
          } else {
            setProfile(null);
          }
          setLoading(false);
        },
        () => {
          setLoading(false);
        }
      );
    });

    return () => {
      unsubscribeAuth();
      if (unsubscribeProfile) unsubscribeProfile();
    };
  }, [loadClaims]);

  const refreshAuth = useCallback(async (): Promise<boolean> => {
    if (!firebaseUser) return false;
    await firebaseUser.reload();
    await loadClaims(firebaseUser, true);
    const updated = auth?.currentUser ?? firebaseUser;
    setFirebaseUser(updated);
    return Boolean(updated.emailVerified);
  }, [firebaseUser, loadClaims]);

  const logout = useCallback(async () => {
    if (!auth) return;
    const uid = firebaseUser?.uid;
    if (uid) {
      await updatePresence(uid, false, true);
      await unregisterPushNotifications(uid);
    }
    await useOfflineSyncStore.getState().setUid(null);
    await clearAccountLocalData(uid);
    queryClient.clear();
    await signOut(auth);
  }, [firebaseUser?.uid, updatePresence]);

  useEffect(() => {
    const uid = profile?.uid;
    if (!isFirebaseConfigured || !db || !uid) return;

    void updatePresence(uid, navigator.onLine !== false, true);

    const heartbeatId = window.setInterval(() => {
      if (document.visibilityState === 'visible' && navigator.onLine !== false) {
        void updatePresence(uid, true);
      }
    }, 45_000);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && navigator.onLine !== false) {
        void updatePresence(uid, true);
      }
    };
    const handleFocus = () => {
      if (navigator.onLine !== false) {
        void updatePresence(uid, true);
      }
    };
    const handleOnline = () => {
      void updatePresence(uid, true, true);
    };
    const handleOffline = () => {
      void updatePresence(uid, false, true);
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', handleFocus);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('pagehide', handleOffline);
    window.addEventListener('beforeunload', handleOffline);

    return () => {
      window.clearInterval(heartbeatId);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('pagehide', handleOffline);
      window.removeEventListener('beforeunload', handleOffline);
    };
  }, [profile?.uid, updatePresence]);

  const role: UserRole = claims.role ?? profile?.role ?? 'student';
  const accountStatus: AccountStatus | null = claims.accountStatus ?? profile?.accountStatus ?? null;
  const emailVerified = Boolean(firebaseUser?.emailVerified);

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        claims,
        role,
        accountStatus,
        emailVerified,
        loading,
        refreshAuth,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
