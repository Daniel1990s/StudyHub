import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, Check, Flag, GraduationCap, Loader2, UserCheck, UserPlus, Users, X } from 'lucide-react';
import { toast } from 'sonner';
import { AppLayout } from '@/components/layout/AppLayout';
import { useAuth } from '@/app/providers/AuthProvider';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { EmptyState } from '@/components/ui/empty-state';
import { ETHIOPIAN_DEPARTMENTS } from '@/constants/academics';
import {
  callApproveRegistration,
  callAssignDepartmentAdmin,
  callAssignProjectLeader,
  callCreateDepartmentAdminAccount,
  callReactivateUser,
  callRejectRegistration,
  callReviewReport,
  callRevokeProjectLeader,
  callSuspendUser,
  callUpdateSchoolDepartments,
  fetchAdminUsers,
  fetchAllSchools,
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
  const [subName, setSubName] = useState('');
  const [subEmail, setSubEmail] = useState('');
  const [subPassword, setSubPassword] = useState('');
  const [subDept, setSubDept] = useState<string>(ETHIOPIAN_DEPARTMENTS[0]);
  const [subCreating, setSubCreating] = useState(false);
  const [newDeptName, setNewDeptName] = useState('');

  const schoolsQuery = useQuery({
    queryKey: ['school-admin-schools', profile?.role],
    queryFn: () => fetchAllSchools(profile?.role),
    enabled: Boolean(schoolId),
  });
  const currentSchool = (schoolsQuery.data ?? []).find((s) => s.id === schoolId);
  const availableDepts =
    currentSchool?.departments && currentSchool.departments.length > 0
      ? currentSchool.departments
      : [...ETHIOPIAN_DEPARTMENTS];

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
    void qc.invalidateQueries({ queryKey: ['school-admin-schools', profile?.role] });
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
            <TabsTrigger value="subadmins">Departments & Sub-Admins</TabsTrigger>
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
                        {req.status === 'approved' && req.reviewedByName
                          ? ` · Approved by ${req.reviewedByName}`
                          : ''}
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
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold">{u.fullName}</span>
                        {u.username && (
                          <span className="text-xs text-muted-foreground">@{u.username}</span>
                        )}
                        <Badge variant="outline">{ROLE_LABELS[u.role]}</Badge>
                        {u.accountStatus === 'suspended' && (
                          <Badge variant="destructive">Suspended</Badge>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {u.grade} · {u.accountStatus}
                        {u.approvedByName ? ` · Approved by ${u.approvedByName}` : ''}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {u.role === 'student' && (
                        <>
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
                          {u.department && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                void callAssignDepartmentAdmin({
                                  uid: u.uid,
                                  schoolId,
                                  department: u.department!,
                                })
                                  .then(() => {
                                    toast.success(`Assigned as Sub-Admin for ${u.department}.`);
                                    refresh();
                                  })
                                  .catch((e) => toast.error(getFriendlyErrorMessage(e)))
                              }
                            >
                              Make Sub-Admin ({u.department})
                            </Button>
                          )}
                        </>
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
                      {u.role === 'department_admin' && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            void callAssignDepartmentAdmin({
                              uid: u.uid,
                              schoolId,
                              department: u.department || availableDepts[0],
                              revoke: true,
                            })
                              .then(() => {
                                toast.success('Department Sub-Admin revoked.');
                                refresh();
                              })
                              .catch((e) => toast.error(getFriendlyErrorMessage(e)))
                          }
                        >
                          Revoke Sub-Admin
                        </Button>
                      )}
                      {u.role !== 'super_admin' && u.role !== 'school_admin' && (
                        u.accountStatus === 'suspended' ? (
                          <Button
                            size="sm"
                            onClick={() =>
                              void callReactivateUser(u.uid)
                                .then(() => {
                                  toast.success(`${u.fullName} reactivated.`);
                                  refresh();
                                })
                                .catch((e) => toast.error(getFriendlyErrorMessage(e)))
                            }
                          >
                            Reactivate
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            variant="destructive"
                            onClick={() =>
                              void callSuspendUser(u.uid, 'Suspended by University Admin')
                                .then(() => {
                                  toast.success(`${u.fullName} suspended.`);
                                  refresh();
                                })
                                .catch((e) => toast.error(getFriendlyErrorMessage(e)))
                            }
                          >
                            Suspend
                          </Button>
                        )
                      )}
                    </div>
                  </CardContent>
                </Card>
              ))
            )}
          </TabsContent>

          <TabsContent value="subadmins" className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <UserPlus className="h-4 w-4 text-primary" />
                  Create Department Sub-Admin Account
                </CardTitle>
                <CardDescription>
                  University is automatically assigned to <strong>{profile?.schoolName || schoolId}</strong>. Select a department belonging to your university.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!subName.trim() || !subEmail.trim() || !subPassword || !subDept) return;
                    setSubCreating(true);
                    void callCreateDepartmentAdminAccount({
                      fullName: subName.trim(),
                      email: subEmail.trim(),
                      password: subPassword,
                      department: subDept,
                    })
                      .then(() => {
                        toast.success(`Department Sub-Admin created for ${subDept}.`);
                        setSubName('');
                        setSubEmail('');
                        setSubPassword('');
                        refresh();
                      })
                      .catch((err) => toast.error(getFriendlyErrorMessage(err)))
                      .finally(() => setSubCreating(false));
                  }}
                  className="grid gap-4 sm:grid-cols-2"
                >
                  <div className="space-y-1.5">
                    <Label htmlFor="uni-sub-name">Full Name *</Label>
                    <Input id="uni-sub-name" value={subName} onChange={(e) => setSubName(e.target.value)} required />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="uni-sub-email">Email *</Label>
                    <Input id="uni-sub-email" type="email" value={subEmail} onChange={(e) => setSubEmail(e.target.value)} required />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="uni-sub-pw">Temporary Password *</Label>
                    <Input
                      id="uni-sub-pw"
                      type="password"
                      placeholder="Min 8 chars, upper, lower, number"
                      value={subPassword}
                      onChange={(e) => setSubPassword(e.target.value)}
                      required
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="uni-sub-dept">Department *</Label>
                    <Select id="uni-sub-dept" value={subDept} onChange={(e) => setSubDept(e.target.value)}>
                      {availableDepts.map((dept) => (
                        <option key={dept} value={dept}>
                          {dept}
                        </option>
                      ))}
                    </Select>
                  </div>
                  <div className="sm:col-span-2">
                    <Button type="submit" disabled={subCreating}>
                      {subCreating ? <Loader2 className="h-4 w-4 animate-spin" /> : <GraduationCap className="h-4 w-4" />}
                      Create Department Sub-Admin
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">University Departments ({availableDepts.length})</CardTitle>
                <CardDescription>Manage departments available within {profile?.schoolName || schoolId}.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const trimmed = newDeptName.trim();
                    if (!trimmed) return;
                    const next = Array.from(new Set([...availableDepts, trimmed]));
                    void callUpdateSchoolDepartments(next)
                      .then(() => {
                        toast.success(`Added department "${trimmed}".`);
                        setNewDeptName('');
                        refresh();
                      })
                      .catch((err) => toast.error(getFriendlyErrorMessage(err)));
                  }}
                  className="flex flex-wrap gap-2"
                >
                  <Input
                    placeholder="Add department name..."
                    value={newDeptName}
                    onChange={(e) => setNewDeptName(e.target.value)}
                    className="max-w-xs"
                  />
                  <Button type="submit" variant="outline">
                    Add Department
                  </Button>
                </form>
                <div className="flex flex-wrap gap-1.5">
                  {availableDepts.map((dept) => (
                    <Badge key={dept} variant="secondary">
                      {dept}
                    </Badge>
                  ))}
                </div>
              </CardContent>
            </Card>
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
