import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, Check, Flag, UserCheck, Users, X } from 'lucide-react';
import { toast } from 'sonner';
import { AppLayout } from '@/components/layout/AppLayout';
import { useAuth } from '@/app/providers/AuthProvider';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/ui/empty-state';
import {
  callApproveRegistration,
  callAssignProjectLeader,
  callRejectRegistration,
  callReviewReport,
  callRevokeProjectLeader,
  fetchAdminUsers,
  fetchPlatformOverviewStats,
  fetchRegistrationRequests,
  fetchReports,
} from '@/services/adminService';
import { formatDateTime } from '@/lib/utils/dates';
import { getFriendlyErrorMessage } from '@/lib/utils/errors';
import { ROLE_LABELS } from '@/constants/roles';

export function SchoolAdminDashboardPage() {
  const { profile } = useAuth();
  const schoolId = profile?.schoolId;
  const qc = useQueryClient();
  const [approvalFilter, setApprovalFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all');

  const statsQuery = useQuery({
    queryKey: ['school-admin-stats', schoolId],
    queryFn: () => fetchPlatformOverviewStats(schoolId),
    enabled: Boolean(schoolId),
  });
  const requestsQuery = useQuery({
    queryKey: ['school-admin-requests', schoolId],
    queryFn: () => fetchRegistrationRequests(schoolId),
    enabled: Boolean(schoolId),
  });
  const usersQuery = useQuery({
    queryKey: ['school-admin-users', schoolId],
    queryFn: () => fetchAdminUsers(schoolId),
    enabled: Boolean(schoolId),
  });
  const reportsQuery = useQuery({
    queryKey: ['school-admin-reports', schoolId],
    queryFn: () => fetchReports(schoolId),
    enabled: Boolean(schoolId),
  });

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['school-admin-stats', schoolId] });
    void qc.invalidateQueries({ queryKey: ['school-admin-requests', schoolId] });
    void qc.invalidateQueries({ queryKey: ['school-admin-users', schoolId] });
    void qc.invalidateQueries({ queryKey: ['school-admin-reports', schoolId] });
  };

  if (!schoolId) {
    return (
      <AppLayout>
        <EmptyState
          icon={Building2}
          title="No School Assigned"
          description="Your account does not have an assigned schoolId yet."
        />
      </AppLayout>
    );
  }

  const stats = statsQuery.data;

  return (
    <AppLayout>
      <div className="space-y-6">
        <div>
          <div className="flex items-center gap-2 text-primary text-xs font-semibold uppercase tracking-wider">
            <Building2 className="h-4 w-4" />
            {profile?.schoolName || schoolId}
          </div>
          <h1 className="text-2xl font-bold tracking-tight">University Admin Dashboard</h1>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>University Students</CardDescription>
              <CardTitle className="text-2xl">{stats?.approvedStudents ?? 0}</CardTitle>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>Pending Applications</CardDescription>
              <CardTitle className="text-2xl">{stats?.pendingRegistrations ?? 0}</CardTitle>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>University Projects</CardDescription>
              <CardTitle className="text-2xl">{stats?.activeProjects ?? 0}</CardTitle>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>Open Reports</CardDescription>
              <CardTitle className="text-2xl">{stats?.openReports ?? 0}</CardTitle>
            </CardHeader>
          </Card>
        </div>

        <Tabs defaultValue="approvals">
          <TabsList>
            <TabsTrigger value="approvals">
              Approval
              {(requestsQuery.data ?? []).filter((r) => r.status === 'pending').length > 0 && (
                <span className="ml-1.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-bold text-destructive-foreground">
                  {(requestsQuery.data ?? []).filter((r) => r.status === 'pending').length}
                </span>
              )}
            </TabsTrigger>
            <TabsTrigger value="students">Students & Leaders</TabsTrigger>
            <TabsTrigger value="reports">School Reports</TabsTrigger>
          </TabsList>

          <TabsContent value="approvals" className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              {(['all', 'pending', 'approved', 'rejected'] as const).map((statusKey) => (
                <Button
                  key={statusKey}
                  size="sm"
                  variant={approvalFilter === statusKey ? 'default' : 'outline'}
                  onClick={() => setApprovalFilter(statusKey)}
                  className="capitalize"
                >
                  {statusKey}
                </Button>
              ))}
            </div>
            {(requestsQuery.data ?? []).filter((r) => approvalFilter === 'all' || r.status === approvalFilter).length === 0 ? (
              <EmptyState
                icon={UserCheck}
                title="No university applications"
                description="Pending, approved, and rejected requests for your university will appear here."
              />
            ) : (
              (requestsQuery.data ?? [])
                .filter((r) => approvalFilter === 'all' || r.status === approvalFilter)
                .map((req) => (
                <Card key={req.id}>
                  <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-semibold">{req.fullName}</span>
                        <Badge
                          variant={
                            req.status === 'approved'
                              ? 'success'
                              : req.status === 'rejected'
                                ? 'destructive'
                                : 'warning'
                          }
                        >
                          {req.status}
                        </Badge>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {req.email} · {req.grade} · {formatDateTime(req.submittedAt)}
                      </p>
                    </div>
                    {req.status === 'pending' && (
                      <div className="flex items-center gap-2">
                        <Button
                          size="sm"
                          onClick={() =>
                            void callApproveRegistration(req.uid)
                              .then(() => {
                                toast.success('Student approved.');
                                refresh();
                              })
                              .catch((e) => toast.error(getFriendlyErrorMessage(e)))
                          }
                        >
                          <Check className="h-4 w-4" />
                          Approve
                        </Button>
                        <Button
                          size="sm"
                          variant="destructive"
                          onClick={() =>
                            void callRejectRegistration(req.uid)
                              .then(() => {
                                toast.success('Student rejected.');
                                refresh();
                              })
                              .catch((e) => toast.error(getFriendlyErrorMessage(e)))
                          }
                        >
                          <X className="h-4 w-4" />
                          Reject
                        </Button>
                      </div>
                    )}
                    {req.status === 'rejected' && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          void callApproveRegistration(req.uid)
                            .then(() => {
                              toast.success('Student re-approved.');
                              refresh();
                            })
                            .catch((e) => toast.error(getFriendlyErrorMessage(e)))
                        }
                      >
                        <Check className="h-4 w-4" />
                        Re-approve
                      </Button>
                    )}
                  </CardContent>
                </Card>
              ))
            )}
          </TabsContent>

          <TabsContent value="students" className="space-y-3">
            {(usersQuery.data ?? []).length === 0 ? (
              <EmptyState icon={Users} title="No students yet" description="Approved students in your school appear here." />
            ) : (
              (usersQuery.data ?? []).map((u) => (
                <Card key={u.uid}>
                  <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-semibold">{u.fullName}</span>
                        <Badge variant="outline">{ROLE_LABELS[u.role]}</Badge>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {u.grade} · {u.accountStatus}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {u.role === 'student' && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            void callAssignProjectLeader(u.uid)
                              .then(() => {
                                toast.success('Project Leader assigned.');
                                refresh();
                              })
                              .catch((e) => toast.error(getFriendlyErrorMessage(e)))
                          }
                        >
                          Grant Project Leader
                        </Button>
                      )}
                      {u.role === 'project_leader' && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            void callRevokeProjectLeader(u.uid)
                              .then(() => {
                                toast.success('Project Leader revoked.');
                                refresh();
                              })
                              .catch((e) => toast.error(getFriendlyErrorMessage(e)))
                          }
                        >
                          Revoke Project Leader
                        </Button>
                      )}
                    </div>
                  </CardContent>
                </Card>
              ))
            )}
          </TabsContent>

          <TabsContent value="reports" className="space-y-3">
            {(reportsQuery.data ?? []).length === 0 ? (
              <EmptyState icon={Flag} title="No school reports" description="School moderation queue is clear." />
            ) : (
              (reportsQuery.data ?? []).map((rep) => (
                <Card key={rep.id}>
                  <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <div className="flex items-center gap-2">
                        <Badge variant={rep.status === 'open' ? 'warning' : 'secondary'}>{rep.status}</Badge>
                        <span className="font-semibold capitalize">
                          {rep.targetType} · {rep.reason}
                        </span>
                      </div>
                      <p className="text-xs text-muted-foreground">{rep.description}</p>
                    </div>
                    {rep.status === 'open' && (
                      <div className="flex items-center gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            void callReviewReport(rep.id, 'dismiss')
                              .then(() => {
                                toast.success('Dismissed.');
                                refresh();
                              })
                              .catch((e) => toast.error(getFriendlyErrorMessage(e)))
                          }
                        >
                          Dismiss
                        </Button>
                        <Button
                          size="sm"
                          variant="destructive"
                          onClick={() =>
                            void callReviewReport(rep.id, 'remove_content')
                              .then(() => {
                                toast.success('Removed.');
                                refresh();
                              })
                              .catch((e) => toast.error(getFriendlyErrorMessage(e)))
                          }
                        >
                          Remove Content
                        </Button>
                      </div>
                    )}
                  </CardContent>
                </Card>
              ))
            )}
          </TabsContent>
        </Tabs>
      </div>
    </AppLayout>
  );
}
