import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '@/app/providers/AuthProvider';
import type { UserRole } from '@/types';
import { Skeleton } from '@/components/ui/skeleton';

function FullPageLoader() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-6">
      <div className="w-full max-w-md space-y-4">
        <Skeleton className="h-10 w-40 mx-auto" />
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-10 w-full" />
      </div>
    </div>
  );
}

export function RequireAuth({ children }: { children: ReactNode }) {
  const { firebaseUser, loading } = useAuth();
  const location = useLocation();

  if (loading) return <FullPageLoader />;
  if (!firebaseUser) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }
  return <>{children}</>;
}

export function RequireApprovedUser({ children }: { children: ReactNode }) {
  const { firebaseUser, emailVerified, accountStatus, loading } = useAuth();
  const location = useLocation();

  if (loading) return <FullPageLoader />;
  if (!firebaseUser) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }
  if (!emailVerified) {
    return <Navigate to="/verify-email" replace />;
  }
  if (accountStatus !== 'approved') {
    return <Navigate to="/pending-approval" replace />;
  }
  return <>{children}</>;
}

export function RequireRole({
  allowedRoles,
  children,
}: {
  allowedRoles: UserRole[];
  children: ReactNode;
}) {
  const { role, loading } = useAuth();
  if (loading) return <FullPageLoader />;
  if (!allowedRoles.includes(role)) {
    return <Navigate to="/app" replace />;
  }
  return <>{children}</>;
}

export function PublicOnly({ children }: { children: ReactNode }) {
  const { firebaseUser, emailVerified, accountStatus, loading } = useAuth();
  if (loading) return <FullPageLoader />;
  if (firebaseUser) {
    if (!emailVerified) return <Navigate to="/verify-email" replace />;
    if (accountStatus !== 'approved') return <Navigate to="/pending-approval" replace />;
    return <Navigate to="/app" replace />;
  }
  return <>{children}</>;
}
