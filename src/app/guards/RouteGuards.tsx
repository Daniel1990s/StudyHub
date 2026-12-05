import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Wrench } from 'lucide-react';
import { useAuth } from '@/app/providers/AuthProvider';
import { fetchPlatformSettings } from '@/services/adminService';
import type { UserRole } from '@/types';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';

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
  const { firebaseUser, emailVerified, accountStatus, role, logout, loading } = useAuth();
  const location = useLocation();
  const settingsQuery = useQuery({
    queryKey: ['platform-settings'],
    queryFn: fetchPlatformSettings,
    staleTime: 30_000,
  });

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
  if (settingsQuery.data?.maintenanceMode && role !== 'super_admin') {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-background p-6 text-center space-y-4">
        <div className="flex h-14 w-14 items-center justify-center rounded-full bg-amber-500/15 text-amber-500">
          <Wrench className="h-7 w-7" />
        </div>
        <h1 className="text-2xl font-bold">Platform Under Maintenance</h1>
        <p className="max-w-md text-sm text-muted-foreground">
          StudyHub is temporarily in maintenance mode while administrators perform updates. Please check back shortly.
        </p>
        <Button variant="outline" onClick={() => void logout()}>
          Sign out
        </Button>
      </div>
    );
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
