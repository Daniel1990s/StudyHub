import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertTriangle, Clock, GraduationCap, HelpCircle, Loader2, LogOut, RefreshCw, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { PublicLayout } from '@/components/layout/PublicLayout';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useAuth } from '@/app/providers/AuthProvider';
import { fetchMyRegistrationRequest } from '@/services/authService';
import { callApi } from '@/lib/api/client';
import { formatDateTime } from '@/lib/utils/dates';
import type { RegistrationRequest } from '@/types';

export function PendingApprovalPage() {
  const { firebaseUser, profile, accountStatus, refreshAuth, logout } = useAuth();
  const [request, setRequest] = useState<RegistrationRequest | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    if (accountStatus === 'approved') {
      navigate('/app', { replace: true });
      return;
    }
    if (firebaseUser) {
      fetchMyRegistrationRequest(firebaseUser.uid)
        .then((reqDoc) => {
          setRequest(reqDoc);
          if (firebaseUser.emailVerified && (!profile?.emailVerified || (reqDoc && !reqDoc.emailVerified))) {
            void callApi('/api/auth-admin', { action: 'markEmailVerified' })
              .then(() => refreshAuth())
              .catch(() => null);
          }
        })
        .catch(() => null);
    }
  }, [firebaseUser, profile, accountStatus, navigate, refreshAuth]);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshAuth();
      toast.info('Status refreshed.');
    } finally {
      setRefreshing(false);
    }
  };

  const status = accountStatus ?? request?.status ?? 'pending';

  return (
    <PublicLayout>
      <div className="mx-auto flex min-h-[calc(100vh-10rem)] max-w-lg items-center px-4 py-12">
        <Card className="w-full">
          <CardHeader className="text-center">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl brand-gradient text-white">
              {status === 'rejected' ? (
                <XCircle className="h-6 w-6" />
              ) : status === 'suspended' ? (
                <AlertTriangle className="h-6 w-6" />
              ) : (
                <Clock className="h-6 w-6" />
              )}
            </div>
            <div className="flex items-center justify-center gap-2">
              <GraduationCap className="h-4 w-4 text-primary" />
              <span className="text-xs font-semibold uppercase tracking-wider text-primary">StudyHub Verification</span>
            </div>
            <CardTitle className="mt-2 text-xl">
              {status === 'rejected'
                ? 'Registration Not Approved'
                : status === 'suspended'
                  ? 'Account Suspended'
                  : 'Pending School Approval'}
            </CardTitle>
            <CardDescription>
              {status === 'rejected'
                ? 'Your registration request was not approved by an administrator.'
                : status === 'suspended'
                  ? 'Your account has been suspended by an administrator.'
                  : 'Your account is waiting for review by your School Admin or Super Admin.'}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="rounded-xl border border-border bg-secondary/40 p-4 space-y-2.5 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Status</span>
                <Badge variant={status === 'rejected' || status === 'suspended' ? 'destructive' : 'warning'}>
                  {status.toUpperCase()}
                </Badge>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Submitted School</span>
                <span className="font-medium">{profile?.schoolName || request?.schoolName || profile?.schoolId || '—'}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Submission Date</span>
                <span className="font-medium">{formatDateTime(request?.submittedAt ?? profile?.createdAt)}</span>
              </div>
              {request?.reviewNote && (
                <div className="pt-2 border-t border-border">
                  <span className="text-xs font-semibold text-muted-foreground">Review Note</span>
                  <p className="mt-1 text-sm">{request.reviewNote}</p>
                </div>
              )}
            </div>

            <p className="text-xs text-muted-foreground leading-relaxed">
              Pending accounts cannot access community feeds, projects, or messaging until approved. Once approved, you
              will receive a notification and full access to StudyHub.
            </p>

            <div className="flex flex-col gap-2">
              <Button onClick={handleRefresh} disabled={refreshing}>
                {refreshing ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                Refresh status
              </Button>
              <Button variant="outline" asChild>
                <Link to="/support">
                  <HelpCircle className="h-4 w-4" />
                  Support information
                </Link>
              </Button>
              <Button variant="ghost" className="text-muted-foreground" onClick={() => void logout()}>
                <LogOut className="h-4 w-4" />
                Sign out
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </PublicLayout>
  );
}
