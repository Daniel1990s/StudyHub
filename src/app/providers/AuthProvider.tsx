import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import { auth, db, isFirebaseConfigured } from '@/lib/firebase/config';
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
            setProfile({ uid: snapshot.id, ...snapshot.data() } as UserProfile);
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
    await signOut(auth);
  }, []);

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
