import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Activity, Edit3, Flag, GraduationCap, Loader2, Megaphone, Plus, Trash2, Users } from 'lucide-react';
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
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { ACADEMIC_SECTIONS, BATCH_YEARS } from '@/constants/academics';
import { ROLE_LABELS } from '@/constants/roles';
import {
  callReviewReport,
  callUpdateStudentAcademicInfo,
  fetchAuditLogs,
  fetchDepartmentReports,
  fetchDepartmentStudents,
} from '@/services/adminService';
import {
  createAnnouncement,
  deleteAnnouncement,
  fetchAnnouncements,
  updateAnnouncement,
} from '@/services/productivityService';
import { formatDateTime, formatRelativeTime } from '@/lib/utils/dates';
import { getFriendlyErrorMessage } from '@/lib/utils/errors';
import type { Announcement, UserProfile } from '@/types';

export function DepartmentAdminDashboardPage() {
  const { profile } = useAuth();
  const schoolId = profile?.schoolId;
  const department = profile?.department;
  const qc = useQueryClient();

  const [editingStudent, setEditingStudent] = useState<UserProfile | null>(null);
  const [editGrade, setEditGrade] = useState('');
  const [editSection, setEditSection] = useState('');
  const [savingStudent, setSavingStudent] = useState(false);

  const [annOpen, setAnnOpen] = useState(false);
  const [editingAnn, setEditingAnn] = useState<Announcement | null>(null);
  const [annTitle, setAnnTitle] = useState('');
  const [annContent, setAnnContent] = useState('');
  const [annPriority, setAnnPriority] = useState<'normal' | 'important' | 'urgent'>('normal');
  const [savingAnn, setSavingAnn] = useState(false);

  const studentsQuery = useQuery({
    queryKey: ['dept-admin-students', schoolId, department],
    queryFn: () => fetchDepartmentStudents(schoolId!, department!),
    enabled: Boolean(schoolId && department),
  });

  const reportsQuery = useQuery({
    queryKey: ['dept-admin-reports', schoolId, department],
    queryFn: () => fetchDepartmentReports(schoolId!, department!),
    enabled: Boolean(schoolId && department),
  });

  const announcementsQuery = useQuery({
    queryKey: ['dept-admin-announcements', schoolId, department],
    queryFn: async () => {
      const all = await fetchAnnouncements(schoolId);
      return all.filter(
        (a) =>
          a.scope === 'school' &&
          a.schoolId === schoolId &&
          (a.department ?? '').trim().toLowerCase() === (department ?? '').trim().toLowerCase()
      );
    },
    enabled: Boolean(schoolId && department),
  });

  const logsQuery = useQuery({
    queryKey: ['dept-admin-logs', schoolId, department],
    queryFn: () => fetchAuditLogs(schoolId, department),
    enabled: Boolean(schoolId && department),
  });

  const refreshAll = () => {
    void qc.invalidateQueries({ queryKey: ['dept-admin-students', schoolId, department] });
    void qc.invalidateQueries({ queryKey: ['dept-admin-reports', schoolId, department] });
    void qc.invalidateQueries({ queryKey: ['dept-admin-announcements', schoolId, department] });
    void qc.invalidateQueries({ queryKey: ['dept-admin-logs', schoolId, department] });
  };

  if (!schoolId || !department) {
    return (
      <AppLayout>
        <EmptyState
          icon={GraduationCap}
          title="Department Assignment Missing"
          description="Your Department Sub-Admin account does not have both a university and department assigned."
        />
      </AppLayout>
    );
  }

  const students = studentsQuery.data ?? [];
  const reports = reportsQuery.data ?? [];
  const announcements = announcementsQuery.data ?? [];
  const logs = logsQuery.data ?? [];
  const openReports = reports.filter((r) => r.status === 'open');

  const handleSaveStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingStudent) return;
    setSavingStudent(true);
    try {
      await callUpdateStudentAcademicInfo({
        uid: editingStudent.uid,
        grade: editGrade,
        section: editSection,
      });
      toast.success(`Updated academic info for ${editingStudent.fullName}.`);
      setEditingStudent(null);
      refreshAll();
    } catch (err) {
      toast.error(getFriendlyErrorMessage(err));
    } finally {
      setSavingStudent(false);
    }
  };

  const handleSaveAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !annTitle.trim() || !annContent.trim()) return;
    setSavingAnn(true);
    try {
      if (editingAnn) {
        await updateAnnouncement(editingAnn.id, {
          title: annTitle.trim(),
          content: annContent.trim(),
          priority: annPriority,
          scope: 'school',
          schoolId,
          department,
        });
        toast.success('Department announcement updated.');
      } else {
        await createAnnouncement({
          title: annTitle.trim(),
          content: annContent.trim(),
          scope: 'school',
          schoolId,
          department,
          authorId: profile.uid,
          authorName: profile.fullName,
          priority: annPriority,
        });
        toast.success('Department announcement published.');
      }
      setAnnOpen(false);
      setEditingAnn(null);
      setAnnTitle('');
      setAnnContent('');
      refreshAll();
    } catch (err) {
      toast.error(getFriendlyErrorMessage(err));
    } finally {
      setSavingAnn(false);
    }
  };

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-primary text-xs font-semibold uppercase tracking-wider">
              <GraduationCap className="h-4 w-4" />
              {profile?.schoolName || schoolId} · {department}
            </div>
            <h1 className="text-2xl font-bold tracking-tight">Department Sub-Admin Dashboard</h1>
            <p className="text-sm text-muted-foreground">
              Manage students, announcements, reports, and activities within {department}.
            </p>
          </div>
          <Button
            size="sm"
            onClick={() => {
              setEditingAnn(null);
              setAnnTitle('');
              setAnnContent('');
              setAnnPriority('normal');
              setAnnOpen(true);
            }}
          >
            <Plus className="h-4 w-4" />
            New Department Announcement
          </Button>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>Department Students</CardDescription>
              <CardTitle className="text-2xl">{students.length}</CardTitle>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>Department Announcements</CardDescription>
              <CardTitle className="text-2xl">{announcements.length}</CardTitle>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>Open Department Reports</CardDescription>
              <CardTitle className="text-2xl">{openReports.length}</CardTitle>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>Recent Activities</CardDescription>
              <CardTitle className="text-2xl">{logs.length}</CardTitle>
            </CardHeader>
          </Card>
        </div>

        <Tabs defaultValue="students">
          <TabsList>
            <TabsTrigger value="students">Students ({students.length})</TabsTrigger>
            <TabsTrigger value="announcements">Announcements ({announcements.length})</TabsTrigger>
            <TabsTrigger value="reports">Reports ({openReports.length})</TabsTrigger>
            <TabsTrigger value="activity">Recent Activity</TabsTrigger>
          </TabsList>

          <TabsContent value="students" className="space-y-3">
            {students.length === 0 ? (
              <EmptyState
                icon={Users}
                title="No students in this department"
                description={`Approved students in ${department} will appear here.`}
              />
            ) : (
              students.map((s) => (
                <Card key={s.uid}>
                  <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold">{s.fullName}</span>
                        <Badge variant="outline">{ROLE_LABELS[s.role]}</Badge>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {s.department}
                        {s.grade ? ` · ${s.grade}` : ''}
                        {s.section ? ` · ${s.section}` : ''}
                      </p>
                    </div>
                    {s.role === 'student' || s.role === 'project_leader' ? (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setEditingStudent(s);
                          setEditGrade(s.grade ?? '');
                          setEditSection(s.section ?? '');
                        }}
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        Edit Academic Info
                      </Button>
                    ) : null}
                  </CardContent>
                </Card>
              ))
            )}
          </TabsContent>

          <TabsContent value="announcements" className="space-y-3">
            {announcements.length === 0 ? (
              <EmptyState
                icon={Megaphone}
                title="No department announcements"
                description={`Publish announcements for ${department} students.`}
              />
            ) : (
              announcements.map((a) => (
                <Card key={a.id}>
                  <CardHeader>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <CardTitle className="text-base">{a.title}</CardTitle>
                          <Badge variant={a.priority === 'urgent' ? 'destructive' : 'secondary'}>
                            {a.priority}
                          </Badge>
                        </div>
                        <CardDescription>
                          {department} · {formatRelativeTime(a.createdAt)}
                        </CardDescription>
                      </div>
                      <div className="flex items-center gap-1">
                        <Button
                          size="icon"
                          variant="ghost"
                          aria-label="Edit announcement"
                          onClick={() => {
                            setEditingAnn(a);
                            setAnnTitle(a.title);
                            setAnnContent(a.content);
                            setAnnPriority(a.priority);
                            setAnnOpen(true);
                          }}
                        >
                          <Edit3 className="h-4 w-4" />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          aria-label="Delete announcement"
                          onClick={() => {
                            if (!window.confirm('Delete this department announcement?')) return;
                            void deleteAnnouncement(a.id)
                              .then(() => {
                                toast.success('Announcement deleted.');
                                refreshAll();
                              })
                              .catch((e) => toast.error(getFriendlyErrorMessage(e)));
                          }}
                        >
                          <Trash2 className="h-4 w-4 text-destructive" />
                        </Button>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent>
                    <p className="text-sm text-muted-foreground whitespace-pre-wrap">{a.content}</p>
                  </CardContent>
                </Card>
              ))
            )}
          </TabsContent>

          <TabsContent value="reports" className="space-y-3">
            {reports.length === 0 ? (
              <EmptyState
                icon={Flag}
                title="No department reports"
                description={`No moderation reports for ${department}.`}
              />
            ) : (
              reports.map((rep) => (
                <Card key={rep.id}>
                  <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <div className="flex items-center gap-2">
                        <Badge variant={rep.status === 'open' ? 'warning' : 'secondary'}>{rep.status}</Badge>
                        <span className="font-semibold capitalize">
                          {rep.targetType} · {rep.reason}
                        </span>
                      </div>
                      {rep.description && <p className="text-xs text-muted-foreground">{rep.description}</p>}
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
                                refreshAll();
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
                                refreshAll();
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

          <TabsContent value="activity" className="space-y-3">
            {logs.length === 0 ? (
              <EmptyState
                icon={Activity}
                title="No recent department activity"
                description="Department administrative actions will appear here."
              />
            ) : (
              logs.map((log) => (
                <Card key={log.id}>
                  <CardContent className="flex items-center justify-between gap-3 p-4 text-xs">
                    <div>
                      <span className="font-semibold">{log.action}</span>
                      <span className="text-muted-foreground"> · {log.targetType} ({log.targetId})</span>
                    </div>
                    <span className="text-muted-foreground">{formatDateTime(log.createdAt)}</span>
                  </CardContent>
                </Card>
              ))
            )}
          </TabsContent>
        </Tabs>

        <Dialog open={Boolean(editingStudent)} onOpenChange={(open) => !open && setEditingStudent(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Manage Academic Info</DialogTitle>
              <DialogDescription>
                Update batch/year or section for <strong>{editingStudent?.fullName}</strong> within {department}.
              </DialogDescription>
            </DialogHeader>
            <form onSubmit={(e) => void handleSaveStudent(e)} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="dept-edit-grade">Batch / Year</Label>
                <Select id="dept-edit-grade" value={editGrade} onChange={(e) => setEditGrade(e.target.value)}>
                  <option value="">Select batch / year</option>
                  {BATCH_YEARS.map((yr) => (
                    <option key={yr} value={yr}>
                      {yr}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="dept-edit-section">Section</Label>
                <Select id="dept-edit-section" value={editSection} onChange={(e) => setEditSection(e.target.value)}>
                  <option value="">Select section</option>
                  {ACADEMIC_SECTIONS.map((sec) => (
                    <option key={sec} value={sec}>
                      {sec}
                    </option>
                  ))}
                </Select>
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setEditingStudent(null)} disabled={savingStudent}>
                  Cancel
                </Button>
                <Button type="submit" disabled={savingStudent}>
                  {savingStudent && <Loader2 className="h-4 w-4 animate-spin" />}
                  Save Changes
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>

        <Dialog open={annOpen} onOpenChange={setAnnOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{editingAnn ? 'Edit Department Announcement' : 'New Department Announcement'}</DialogTitle>
              <DialogDescription>
                Visible to students in {profile?.schoolName || schoolId} · {department}.
              </DialogDescription>
            </DialogHeader>
            <form onSubmit={(e) => void handleSaveAnnouncement(e)} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="dept-ann-title">Title</Label>
                <Input id="dept-ann-title" value={annTitle} onChange={(e) => setAnnTitle(e.target.value)} required />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="dept-ann-priority">Priority</Label>
                <Select
                  id="dept-ann-priority"
                  value={annPriority}
                  onChange={(e) => setAnnPriority(e.target.value as 'normal' | 'important' | 'urgent')}
                >
                  <option value="normal">Normal</option>
                  <option value="important">Important</option>
                  <option value="urgent">Urgent</option>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="dept-ann-content">Message</Label>
                <Textarea
                  id="dept-ann-content"
                  rows={4}
                  value={annContent}
                  onChange={(e) => setAnnContent(e.target.value)}
                  required
                />
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setAnnOpen(false)} disabled={savingAnn}>
                  Cancel
                </Button>
                <Button type="submit" disabled={savingAnn}>
                  {savingAnn && <Loader2 className="h-4 w-4 animate-spin" />}
                  {editingAnn ? 'Save Announcement' : 'Publish'}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>
    </AppLayout>
  );
}
