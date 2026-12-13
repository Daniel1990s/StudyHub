import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { collection, onSnapshot } from 'firebase/firestore';
import { db, isFirebaseConfigured } from '@/lib/firebase/config';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import {
  Building2,
  Check,
  FileText,
  Flag,
  Plus,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  UserX,
  Users,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { AppLayout } from '@/components/layout/AppLayout';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Select } from '@/components/ui/select';
import { EmptyState } from '@/components/ui/empty-state';
import {
  callApproveRegistration,
  callAssignProjectLeader,
  callAssignSchoolAdmin,
  callCreateSchool,
  callErasePendingUsers,
  callReactivateUser,
  callRejectRegistration,
  callReviewReport,
  callAssignDepartmentAdmin,
  callBackfillUniqueUsernames,
  callCreateDepartmentAdminAccount,
  callRevokeProjectLeader,
  callSuspendUser,
  callUpdatePlatformSettings,
  callUpdateSchool,
  callUpdateUsername,
  fetchAdminUsers,
  fetchAllSchools,
  fetchAuditLogs,
  fetchPlatformOverviewStats,
  fetchPlatformSettings,
  fetchRegistrationRequests,
  fetchReports,
} from '@/services/adminService';
import { ETHIOPIAN_DEPARTMENTS } from '@/constants/academics';
import { formatDateTime } from '@/lib/utils/dates';
import { getFriendlyErrorMessage } from '@/lib/utils/errors';
import { isUserOnline, useNow } from '@/lib/utils/presence';
import { ROLE_LABELS } from '@/constants/roles';
import type { PlatformSettings } from '@/types';

export function SuperAdminDashboardPage() {
  const qc = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = searchParams.get('tab') || 'overview';
  const [userSearch, setUserSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<
    'all' | 'student' | 'school_admin' | 'department_admin' | 'project_leader' | 'super_admin' | 'suspended'
  >('all');
  const [studentSchoolFilter, setStudentSchoolFilter] = useState('');
  const [studentDeptFilter, setStudentDeptFilter] = useState('');
  const [studentBatchFilter, setStudentBatchFilter] = useState('');
  const [approvalFilter, setApprovalFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all');
  const [schoolName, setSchoolName] = useState('');
  const [schoolSlug, setSchoolSlug] = useState('');
  const [schoolLocation, setSchoolLocation] = useState('');
  const [creatingSchool, setCreatingSchool] = useState(false);
  const [subName, setSubName] = useState('');
  const [subEmail, setSubEmail] = useState('');
  const [subPassword, setSubPassword] = useState('');
  const [subSchoolId, setSubSchoolId] = useState('');
  const [subDept, setSubDept] = useState<string>(ETHIOPIAN_DEPARTMENTS[0]);
  const [subCreating, setSubCreating] = useState(false);

  const statsQuery = useQuery({ queryKey: ['admin-stats'], queryFn: () => fetchPlatformOverviewStats() });
  const now = useNow(30_000);
  const requestsQuery = useQuery({
    queryKey: ['admin-requests'],
    queryFn: () => fetchRegistrationRequests(),
    refetchInterval: 15_000,
  });
  const usersQuery = useQuery({ queryKey: ['admin-users'], queryFn: () => fetchAdminUsers() });
  const schoolsQuery = useQuery({ queryKey: ['admin-schools'], queryFn: () => fetchAllSchools('super_admin') });
  const reportsQuery = useQuery({ queryKey: ['admin-reports'], queryFn: () => fetchReports() });
  const auditQuery = useQuery({ queryKey: ['admin-audit'], queryFn: () => fetchAuditLogs() });
  const settingsQuery = useQuery({ queryKey: ['platform-settings'], queryFn: fetchPlatformSettings });

  useEffect(() => {
    if (!isFirebaseConfigured || !db) return;
    const unsubReqs = onSnapshot(
      collection(db, 'registrationRequests'),
      () => {
        void qc.invalidateQueries({ queryKey: ['admin-requests'] });
        void qc.invalidateQueries({ queryKey: ['admin-stats'] });
      },
      () => null
    );
    const unsubUsers = onSnapshot(
      collection(db, 'users'),
      () => {
        void qc.invalidateQueries({ queryKey: ['admin-users'] });
      },
      () => null
    );
    return () => {
      unsubReqs();
      unsubUsers();
    };
  }, [qc]);

  const pendingRequests = (requestsQuery.data ?? []).filter((r) => r.status === 'pending');

  const invalidateAll = () => {
    void qc.invalidateQueries({ queryKey: ['admin-stats'] });
    void qc.invalidateQueries({ queryKey: ['admin-requests'] });
    void qc.invalidateQueries({ queryKey: ['admin-users'] });
    void qc.invalidateQueries({ queryKey: ['admin-schools'] });
    void qc.invalidateQueries({ queryKey: ['admin-reports'] });
    void qc.invalidateQueries({ queryKey: ['admin-audit'] });
  };

  const [backfillingUsernames, setBackfillingUsernames] = useState(false);
  const autoBackfilledRef = useRef(false);

  const handleBackfillUsernames = async (silent = false) => {
    setBackfillingUsernames(true);
    try {
      const result = await callBackfillUniqueUsernames();
      if (!silent || result.updatedCount > 0) {
        toast.success(
          result.updatedCount > 0
            ? `Assigned unique usernames & approver info to ${result.updatedCount} user(s).`
            : 'All users already have unique usernames.',
        );
      }
      invalidateAll();
    } catch (err) {
      if (!silent) {
        toast.error(getFriendlyErrorMessage(err));
      }
    } finally {
      setBackfillingUsernames(false);
    }
  };

  useEffect(() => {
    if (autoBackfilledRef.current) return;
    const users = usersQuery.data;
    const requests = requestsQuery.data;
    if (!users || !requests) return;

    const seenUsernames = new Set<string>();
    const hasMissingOrDuplicateUsername = users.some((u) => {
      const uname = (u.username ?? '').trim().toLowerCase();
      if (uname.length < 2 || seenUsernames.has(uname)) return true;
      seenUsernames.add(uname);
      return false;
    });

    const reqByUid = new Map(requests.map((r) => [r.uid, r]));
    const hasMissingApprover = users.some((u) => {
      if (u.accountStatus !== 'approved' || u.approvedByName) return false;
      const req = reqByUid.get(u.uid);
      return Boolean(u.approvedBy || req?.reviewedBy);
    });

    const hasMissingReqReviewerName = requests.some(
      (r) => Boolean(r.reviewedBy) && !r.reviewedByName,
    );

    if (hasMissingOrDuplicateUsername || hasMissingApprover || hasMissingReqReviewerName) {
      autoBackfilledRef.current = true;
      void handleBackfillUsernames(true);
    }
  }, [usersQuery.data, requestsQuery.data]);

  const handleApprove = async (uid: string) => {
    try {
      await callApproveRegistration(uid);
      toast.success('Registration approved.');
      invalidateAll();
    } catch (err) {
      toast.error(getFriendlyErrorMessage(err));
    }
  };

  const handleReject = async (uid: string) => {
    const note = window.prompt('Optional rejection reason:') ?? '';
    try {
      await callRejectRegistration(uid, note);
      toast.success('Registration rejected.');
      invalidateAll();
    } catch (err) {
      toast.error(getFriendlyErrorMessage(err));
    }
  };

  const handleErasePending = async () => {
    if (!window.confirm('Erase all pending users from the database and Auth so they can register again?')) return;
    try {
      const res = await callErasePendingUsers();
      toast.success(`Erased ${res.erasedCount} pending user(s). They can now register as new.`);
      invalidateAll();
    } catch (err) {
      toast.error(getFriendlyErrorMessage(err));
    }
  };

  const handleCreateSchool = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!schoolName.trim() || !schoolSlug.trim()) return;
    setCreatingSchool(true);
    try {
      await callCreateSchool({
        name: schoolName.trim(),
        slug: schoolSlug.trim().toLowerCase(),
        location: schoolLocation.trim(),
      });
      toast.success('School created.');
      setSchoolName('');
      setSchoolSlug('');
      setSchoolLocation('');
      invalidateAll();
    } catch (err) {
      toast.error(getFriendlyErrorMessage(err));
    } finally {
      setCreatingSchool(false);
    }
  };

  const handleSaveSettings = async (next: PlatformSettings) => {
    try {
      await callUpdatePlatformSettings(next);
      toast.success('Platform settings saved.');
      void qc.invalidateQueries({ queryKey: ['platform-settings'] });
      void qc.invalidateQueries({ queryKey: ['admin-audit'] });
    } catch (err) {
      toast.error(getFriendlyErrorMessage(err));
    }
  };

  const stats = statsQuery.data;
  const chartData = stats
    ? [
        { name: 'Users', count: stats.totalUsers },
        { name: 'Approved', count: stats.approvedStudents },
        { name: 'Pending', count: stats.pendingRegistrations },
        { name: 'Projects', count: stats.activeProjects },
        { name: 'Groups', count: stats.studyGroups },
        { name: 'Resources', count: stats.resourcesUploaded },
      ]
    : [];

  const allUsers = usersQuery.data ?? [];
  const userCategoryCounts = {
    all: allUsers.length,
    student: allUsers.filter((u) => u.role === 'student' && u.accountStatus !== 'suspended').length,
    school_admin: allUsers.filter((u) => u.role === 'school_admin').length,
    department_admin: allUsers.filter((u) => u.role === 'department_admin').length,
    project_leader: allUsers.filter((u) => u.role === 'project_leader').length,
    super_admin: allUsers.filter((u) => u.role === 'super_admin').length,
    suspended: allUsers.filter((u) => u.accountStatus === 'suspended').length,
  };

  const filteredUsers = allUsers.filter((u) => {
    const q = userSearch.trim().toLowerCase();
    const matchesSearch =
      !q ||
      u.fullName.toLowerCase().includes(q) ||
      (u.email ?? '').toLowerCase().includes(q) ||
      (u.username ?? '').toLowerCase().includes(q) ||
      (u.schoolName ?? '').toLowerCase().includes(q) ||
      (u.department ?? '').toLowerCase().includes(q);
    if (!matchesSearch) return false;

    if (roleFilter === 'suspended') {
      return u.accountStatus === 'suspended';
    }
    if (roleFilter !== 'all' && u.role !== roleFilter) {
      return false;
    }
    if (roleFilter === 'student') {
      if (u.accountStatus === 'suspended') return false;
      if (studentSchoolFilter && u.schoolId !== studentSchoolFilter) return false;
      if (
        studentDeptFilter &&
        (u.department ?? '').trim().toLowerCase() !== studentDeptFilter.trim().toLowerCase()
      ) {
        return false;
      }
      if (
        studentBatchFilter &&
        (u.grade ?? '').trim().toLowerCase() !== studentBatchFilter.trim().toLowerCase()
      ) {
        return false;
      }
    }
    return true;
  });

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2 text-primary text-xs font-semibold uppercase tracking-wider">
              <ShieldCheck className="h-4 w-4" />
              Platform Authority
            </div>
            <h1 className="text-2xl font-bold tracking-tight">Super Admin Dashboard</h1>
          </div>
        </div>

        <Tabs value={activeTab} onValueChange={(v) => setSearchParams({ tab: v }, { replace: true })}>
          <TabsList>
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="approvals">
              Approval
              {pendingRequests.length > 0 && (
                <span className="ml-1.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-bold text-destructive-foreground">
                  {pendingRequests.length}
                </span>
              )}
            </TabsTrigger>
            <TabsTrigger value="schools">Universities</TabsTrigger>
            <TabsTrigger value="users">Users & Roles</TabsTrigger>
            <TabsTrigger value="moderation">Moderation</TabsTrigger>
            <TabsTrigger value="audit">Audit Logs</TabsTrigger>
            <TabsTrigger value="settings">Platform Settings</TabsTrigger>
          </TabsList>

          <TabsContent value="overview" className="space-y-6">
            {pendingRequests.length > 0 && (
              <Card className="border-primary/40">
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <CardTitle className="text-base">Pending Registration Requests ({pendingRequests.length})</CardTitle>
                      <CardDescription>New verified students waiting for approval.</CardDescription>
                    </div>
                    <Button size="sm" variant="outline" onClick={() => setSearchParams({ tab: 'approvals' })}>
                      View all
                    </Button>
                  </div>
                </CardHeader>
                <CardContent className="space-y-2.5">
                  {pendingRequests.slice(0, 5).map((req) => (
                    <div
                      key={req.id}
                      className="flex flex-col gap-2 rounded-lg border border-border p-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div>
                        <p className="font-semibold text-sm">{req.fullName}</p>
                        <p className="text-xs text-muted-foreground">
                          {req.email} · {req.schoolName || req.schoolId} · {req.grade}
                          {req.department ? ` · ${req.department}` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Button size="sm" onClick={() => void handleApprove(req.uid)}>
                          <Check className="h-4 w-4" />
                          Approve
                        </Button>
                        <Button size="sm" variant="destructive" onClick={() => void handleReject(req.uid)}>
                          <X className="h-4 w-4" />
                          Reject
                        </Button>
                      </div>
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {[
                { label: 'Total Users', value: stats?.totalUsers ?? 0 },
                { label: 'Approved Students', value: stats?.approvedStudents ?? 0 },
                { label: 'Pending Approvals', value: stats?.pendingRegistrations ?? 0 },
                { label: 'Universities', value: stats?.totalSchools ?? 0 },
                { label: 'Active Projects', value: stats?.activeProjects ?? 0 },
                { label: 'Study Groups', value: stats?.studyGroups ?? 0 },
                { label: 'Resources', value: stats?.resourcesUploaded ?? 0 },
                { label: 'Open Reports', value: stats?.openReports ?? 0 },
              ].map((kpi) => (
                <Card key={kpi.label}>
                  <CardHeader className="pb-2">
                    <CardDescription>{kpi.label}</CardDescription>
                    <CardTitle className="text-2xl">{kpi.value}</CardTitle>
                  </CardHeader>
                </Card>
              ))}
            </div>

            <Card>
              <CardHeader>
                <CardTitle>Platform Activity Breakdown</CardTitle>
                <CardDescription>Live counts across Firestore collections</CardDescription>
              </CardHeader>
              <CardContent className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                    <XAxis dataKey="name" fontSize={12} />
                    <YAxis fontSize={12} allowDecimals={false} />
                    <Tooltip />
                    <Bar dataKey="count" fill="#4f46e5" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="approvals" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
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
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    void requestsQuery.refetch();
                    void statsQuery.refetch();
                  }}
                >
                  Refresh
                </Button>
                <Button size="sm" variant="destructive" onClick={() => void handleErasePending()}>
                  <UserX className="h-4 w-4" />
                  Erase All Pending
                </Button>
              </div>
            </div>
            {(requestsQuery.data ?? []).filter((r) => approvalFilter === 'all' || r.status === approvalFilter).length === 0 ? (
              <EmptyState
                icon={UserCheck}
                title="No registration requests"
                description="Pending, approved, and rejected student applications will appear here."
              />
            ) : (
              <div className="grid gap-3">
                {(requestsQuery.data ?? [])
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
                        <p className="text-xs text-muted-foreground mt-0.5">
                          {req.email} · {req.schoolName || req.schoolId} · {req.grade} · Submitted{' '}
                          {formatDateTime(req.submittedAt)}
                          {req.status === 'approved' && req.reviewedByName
                            ? ` · Approved by ${req.reviewedByName}`
                            : ''}
                        </p>
                      </div>
                      {req.status === 'pending' && (
                        <div className="flex items-center gap-2">
                          <Button size="sm" onClick={() => void handleApprove(req.uid)}>
                            <Check className="h-4 w-4" />
                            Approve
                          </Button>
                          <Button size="sm" variant="destructive" onClick={() => void handleReject(req.uid)}>
                            <X className="h-4 w-4" />
                            Reject
                          </Button>
                        </div>
                      )}
                      {req.status === 'rejected' && (
                        <Button size="sm" variant="outline" onClick={() => void handleApprove(req.uid)}>
                          <Check className="h-4 w-4" />
                          Re-approve
                        </Button>
                      )}
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </TabsContent>

          <TabsContent value="schools" className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle>Register a New University</CardTitle>
                <CardDescription>Create a verified university space for students and University Admins.</CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleCreateSchool} className="grid gap-4 sm:grid-cols-4 items-end">
                  <div className="space-y-1.5">
                    <Label htmlFor="schoolName">University name</Label>
                    <Input
                      id="schoolName"
                      placeholder="Addis Ababa University"
                      value={schoolName}
                      onChange={(e) => {
                        setSchoolName(e.target.value);
                        if (!schoolSlug) {
                          setSchoolSlug(
                            e.target.value
                              .toLowerCase()
                              .replace(/[^a-z0-9]+/g, '-')
                              .replace(/(^-|-$)/g, '')
                          );
                        }
                      }}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="schoolSlug">URL Slug</Label>
                    <Input
                      id="schoolSlug"
                      placeholder="oakridge-high"
                      value={schoolSlug}
                      onChange={(e) => setSchoolSlug(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="schoolLoc">Location</Label>
                    <Input
                      id="schoolLoc"
                      placeholder="Addis Ababa, Ethiopia"
                      value={schoolLocation}
                      onChange={(e) => setSchoolLocation(e.target.value)}
                    />
                  </div>
                  <Button type="submit" disabled={creatingSchool}>
                    <Plus className="h-4 w-4" />
                    Add university
                  </Button>
                </form>
              </CardContent>
            </Card>

            <div className="grid gap-3 sm:grid-cols-2">
              {(schoolsQuery.data ?? []).map((school) => (
                <Card key={school.id}>
                  <CardContent className="flex items-center justify-between p-4">
                    <div className="flex items-center gap-3">
                      <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                        <Building2 className="h-5 w-5" />
                      </div>
                      <div>
                        <p className="font-semibold">{school.name}</p>
                        <p className="text-xs text-muted-foreground">
                          /{school.slug} {school.location ? `· ${school.location}` : ''}
                        </p>
                      </div>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={async () => {
                        try {
                          await callUpdateSchool({
                            schoolId: school.id,
                            status: school.status === 'active' ? 'inactive' : 'active',
                          });
                          toast.success('School status updated.');
                          invalidateAll();
                        } catch (err) {
                          toast.error(getFriendlyErrorMessage(err));
                        }
                      }}
                    >
                      {school.status === 'active' ? 'Deactivate' : 'Activate'}
                    </Button>
                  </CardContent>
                </Card>
              ))}
            </div>
          </TabsContent>

          <TabsContent value="users" className="space-y-4">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {(
                [
                  { id: 'all', label: 'All Users' },
                  { id: 'student', label: 'Students' },
                  { id: 'school_admin', label: 'University Admins' },
                  { id: 'department_admin', label: 'Department Sub-Admins' },
                  { id: 'project_leader', label: 'Project Leaders' },
                  { id: 'super_admin', label: 'Super Admins' },
                  { id: 'suspended', label: 'Suspended Users' },
                ] as const
              ).map((cat) => (
                <Button
                  key={cat.id}
                  type="button"
                  size="sm"
                  variant={roleFilter === cat.id ? 'default' : 'outline'}
                  className="whitespace-nowrap gap-1.5"
                  onClick={() => setRoleFilter(cat.id)}
                >
                  <span>{cat.label}</span>
                  <Badge
                    variant={
                      cat.id === 'suspended' && userCategoryCounts.suspended > 0
                        ? 'destructive'
                        : roleFilter === cat.id
                          ? 'secondary'
                          : 'outline'
                    }
                    className="text-[10px] px-1.5 py-0"
                  >
                    {userCategoryCounts[cat.id]}
                  </Badge>
                </Button>
              ))}
            </div>

            <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
              <Input
                placeholder="Search users by name, email, username, or department..."
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                className="sm:max-w-xs"
              />
              <Button
                size="sm"
                variant="outline"
                disabled={backfillingUsernames}
                onClick={() => void handleBackfillUsernames()}
              >
                {backfillingUsernames ? 'Assigning Usernames...' : 'Assign Unique Usernames'}
              </Button>
              {roleFilter === 'student' && (
                <>
                  <Select
                    value={studentSchoolFilter}
                    onChange={(e) => setStudentSchoolFilter(e.target.value)}
                    className="sm:max-w-[200px]"
                  >
                    <option value="">All Universities</option>
                    {(schoolsQuery.data ?? []).map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </Select>
                  <Select
                    value={studentDeptFilter}
                    onChange={(e) => setStudentDeptFilter(e.target.value)}
                    className="sm:max-w-[200px]"
                  >
                    <option value="">All Departments</option>
                    {ETHIOPIAN_DEPARTMENTS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </Select>
                  <Input
                    placeholder="Filter year/batch..."
                    value={studentBatchFilter}
                    onChange={(e) => setStudentBatchFilter(e.target.value)}
                    className="sm:max-w-[160px]"
                  />
                </>
              )}
            </div>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Create Department Sub-Admin</CardTitle>
                <CardDescription>
                  Select a university and department within that university to create a Department Sub-Admin account.
                </CardDescription>
              </CardHeader>
              <CardContent>
                {(() => {
                  const activeSchools = (schoolsQuery.data ?? []).filter((s) => s.status === 'active');
                  const effectiveSchoolId = subSchoolId || activeSchools[0]?.id || '';
                  const selectedSchool = activeSchools.find((s) => s.id === effectiveSchoolId);
                  const schoolDepts =
                    selectedSchool?.departments && selectedSchool.departments.length > 0
                      ? selectedSchool.departments
                      : [...ETHIOPIAN_DEPARTMENTS];
                  const effectiveDept = schoolDepts.includes(subDept) ? subDept : schoolDepts[0];

                  return (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (!subName.trim() || !subEmail.trim() || !subPassword || !effectiveSchoolId || !effectiveDept) {
                          return;
                        }
                        setSubCreating(true);
                        void callCreateDepartmentAdminAccount({
                          fullName: subName.trim(),
                          email: subEmail.trim(),
                          password: subPassword,
                          schoolId: effectiveSchoolId,
                          department: effectiveDept,
                        })
                          .then(() => {
                            toast.success(`Department Sub-Admin created for ${effectiveDept}.`);
                            setSubName('');
                            setSubEmail('');
                            setSubPassword('');
                            invalidateAll();
                          })
                          .catch((err) => toast.error(getFriendlyErrorMessage(err)))
                          .finally(() => setSubCreating(false));
                      }}
                      className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5"
                    >
                      <Input
                        placeholder="Full name *"
                        value={subName}
                        onChange={(e) => setSubName(e.target.value)}
                        required
                      />
                      <Input
                        type="email"
                        placeholder="Email *"
                        value={subEmail}
                        onChange={(e) => setSubEmail(e.target.value)}
                        required
                      />
                      <Input
                        type="password"
                        placeholder="Temp password *"
                        value={subPassword}
                        onChange={(e) => setSubPassword(e.target.value)}
                        required
                      />
                      <Select value={effectiveSchoolId} onChange={(e) => setSubSchoolId(e.target.value)}>
                        {activeSchools.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </Select>
                      <div className="flex gap-2">
                        <Select value={effectiveDept} onChange={(e) => setSubDept(e.target.value)}>
                          {schoolDepts.map((dept) => (
                            <option key={dept} value={dept}>
                              {dept}
                            </option>
                          ))}
                        </Select>
                        <Button type="submit" disabled={subCreating || !effectiveSchoolId}>
                          {subCreating ? 'Creating...' : 'Create'}
                        </Button>
                      </div>
                    </form>
                  );
                })()}
              </CardContent>
            </Card>

            {filteredUsers.length === 0 ? (
              <EmptyState icon={Users} title="No matching users" description="Adjust your search or role filter." />
            ) : (
              <div className="grid gap-3">
                {filteredUsers.map((u) => {
                  const userOnline = isUserOnline(u, now, { bypassPreference: true });
                  return (
                  <Card key={u.uid}>
                    <CardContent className="flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:justify-between">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold">{u.fullName}</span>
                          {u.username && <span className="text-xs text-muted-foreground">@{u.username}</span>}
                          <Badge variant="outline">{ROLE_LABELS[u.role]}</Badge>
                          <Badge variant={u.accountStatus === 'approved' ? 'success' : u.accountStatus === 'suspended' ? 'destructive' : 'warning'}>
                            {u.accountStatus}
                          </Badge>
                          <Badge variant={userOnline ? 'success' : 'secondary'} className="gap-1">
                            <span className={`h-1.5 w-1.5 rounded-full ${userOnline ? 'bg-emerald-500' : 'bg-muted-foreground'}`} />
                            {userOnline
                              ? u.onlineStatusPreference === false
                                ? 'Online (hidden)'
                                : 'Online'
                              : 'Offline'}
                          </Badge>
                        </div>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          {u.email} · {u.schoolName || u.schoolId || 'Platform'}
                          {u.department ? ` · ${u.department}` : ''}
                          {u.grade ? ` · ${u.grade}` : ''}
                          {u.approvedByName ? ` · Approved by ${u.approvedByName}` : ''}
                        </p>
                        {u.role === 'super_admin' && (
                          <p className="text-[11px] text-primary mt-0.5">
                            Permissions: Platform-wide administration, universities, settings, &amp; all roles
                          </p>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            const next = window.prompt(
                              `Enter new username for ${u.fullName} (lowercase letters, numbers, ., _, -):`,
                              u.username || ''
                            );
                            if (!next || !next.trim()) return;
                            void callUpdateUsername(u.uid, next.trim().toLowerCase())
                              .then((res) => {
                                toast.success(`Username updated to @${res.username}.`);
                                invalidateAll();
                              })
                              .catch((e) => toast.error(getFriendlyErrorMessage(e)));
                          }}
                        >
                          Edit Username
                        </Button>
                        {u.role !== 'super_admin' && (
                          <>
                          {u.role === 'student' && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                void callAssignProjectLeader(u.uid)
                                  .then(() => {
                                    toast.success('Project Leader assigned.');
                                    invalidateAll();
                                  })
                                  .catch((e) => toast.error(getFriendlyErrorMessage(e)))
                              }
                            >
                              Make Project Leader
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
                                    invalidateAll();
                                  })
                                  .catch((e) => toast.error(getFriendlyErrorMessage(e)))
                              }
                            >
                              Revoke Leader
                            </Button>
                          )}
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              void callAssignSchoolAdmin(u.uid, u.schoolId, u.role === 'school_admin')
                                .then(() => {
                                  toast.success('University Admin role updated.');
                                  invalidateAll();
                                })
                                .catch((e) => toast.error(getFriendlyErrorMessage(e)))
                            }
                          >
                            {u.role === 'school_admin' ? 'Revoke Uni Admin' : 'Make Uni Admin'}
                          </Button>
                          {u.schoolId && (u.department || u.role === 'department_admin') && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                void callAssignDepartmentAdmin({
                                  uid: u.uid,
                                  schoolId: u.schoolId,
                                  department: u.department || ETHIOPIAN_DEPARTMENTS[0],
                                  revoke: u.role === 'department_admin',
                                })
                                  .then(() => {
                                    toast.success('Department Sub-Admin role updated.');
                                    invalidateAll();
                                  })
                                  .catch((e) => toast.error(getFriendlyErrorMessage(e)))
                              }
                            >
                              {u.role === 'department_admin'
                                ? 'Revoke Sub-Admin'
                                : `Make Sub-Admin (${u.department})`}
                            </Button>
                          )}
                          {u.accountStatus === 'suspended' ? (
                            <Button
                              size="sm"
                              onClick={() =>
                                void callReactivateUser(u.uid)
                                  .then(() => {
                                    toast.success('User reactivated.');
                                    invalidateAll();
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
                                void callSuspendUser(u.uid, 'Suspended by Super Admin')
                                  .then(() => {
                                    toast.success('User suspended.');
                                    invalidateAll();
                                  })
                                  .catch((e) => toast.error(getFriendlyErrorMessage(e)))
                              }
                            >
                              <UserX className="h-4 w-4" />
                              Suspend
                            </Button>
                          )}
                          </>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                  );
                })}
              </div>
            )}
          </TabsContent>

          <TabsContent value="moderation" className="space-y-3">
            {(reportsQuery.data ?? []).length === 0 ? (
              <EmptyState icon={Flag} title="No reports" description="Moderation queue is currently clear." />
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
                      <p className="text-xs text-muted-foreground mt-1">
                        {rep.description || 'No extra details'} · {formatDateTime(rep.createdAt)}
                      </p>
                    </div>
                    {rep.status === 'open' && (
                      <div className="flex items-center gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            void callReviewReport(rep.id, 'dismiss')
                              .then(() => {
                                toast.success('Report dismissed.');
                                invalidateAll();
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
                                toast.success('Content removed.');
                                invalidateAll();
                              })
                              .catch((e) => toast.error(getFriendlyErrorMessage(e)))
                          }
                        >
                          <ShieldAlert className="h-4 w-4" />
                          Remove Content
                        </Button>
                      </div>
                    )}
                  </CardContent>
                </Card>
              ))
            )}
          </TabsContent>

          <TabsContent value="audit" className="space-y-3">
            {(auditQuery.data ?? []).length === 0 ? (
              <EmptyState icon={FileText} title="No audit logs yet" description="Sensitive administrative actions are logged here." />
            ) : (
              (auditQuery.data ?? []).map((log) => (
                <Card key={log.id}>
                  <CardContent className="flex flex-col gap-1 p-4 sm:flex-row sm:items-center sm:justify-between text-sm">
                    <div>
                      <span className="font-semibold">{log.action}</span>{' '}
                      <span className="text-muted-foreground">
                        on {log.targetType} ({log.targetId})
                      </span>
                    </div>
                    <div className="text-xs text-muted-foreground">
                      Actor: {log.actorId} · {formatDateTime(log.createdAt)}
                    </div>
                  </CardContent>
                </Card>
              ))
            )}
          </TabsContent>

          <TabsContent value="settings">
            {settingsQuery.data && (
              <Card>
                <CardHeader>
                  <CardTitle>Platform Settings</CardTitle>
                  <CardDescription>Control registration, maintenance mode, and platform feature flags.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-5">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="font-medium text-sm">Allow New Student Registrations</p>
                      <p className="text-xs text-muted-foreground">Pause or resume public registration form.</p>
                    </div>
                    <Switch
                      checked={settingsQuery.data.registrationEnabled}
                      onCheckedChange={(checked) =>
                        void handleSaveSettings({ ...settingsQuery.data!, registrationEnabled: checked })
                      }
                    />
                  </div>
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="font-medium text-sm">Maintenance Mode</p>
                      <p className="text-xs text-muted-foreground">Display maintenance notice to non-admin users.</p>
                    </div>
                    <Switch
                      checked={settingsQuery.data.maintenanceMode}
                      onCheckedChange={(checked) =>
                        void handleSaveSettings({ ...settingsQuery.data!, maintenanceMode: checked })
                      }
                    />
                  </div>
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="font-medium text-sm">Global Community Feed</p>
                      <p className="text-xs text-muted-foreground">Enable cross-school global discussions.</p>
                    </div>
                    <Switch
                      checked={settingsQuery.data.featureFlags.globalCommunity}
                      onCheckedChange={(checked) =>
                        void handleSaveSettings({
                          ...settingsQuery.data!,
                          featureFlags: { ...settingsQuery.data!.featureFlags, globalCommunity: checked },
                        })
                      }
                    />
                  </div>
                </CardContent>
              </Card>
            )}
          </TabsContent>
        </Tabs>
      </div>
    </AppLayout>
  );
}
