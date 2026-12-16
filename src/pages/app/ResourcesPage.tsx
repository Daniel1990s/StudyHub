import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BookOpen, Download, Edit3, FileText, Flag, Loader2, Pin, ShieldAlert, Trash2, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { AppLayout } from '@/components/layout/AppLayout';
import { useAuth } from '@/app/providers/AuthProvider';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import {
  deleteLearningResource,
  fetchResources,
  getAuthorizedResourceUrl,
  updateResourceAdmin,
  uploadLearningResource,
} from '@/services/collaborationService';
import { submitReport } from '@/services/communityService';
import { fetchAllSchools } from '@/services/adminService';
import { validateResourceFile } from '@/lib/validation/schemas';
import { getFriendlyErrorMessage } from '@/lib/utils/errors';

export function ResourcesPage() {
  const { profile, role } = useAuth();
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [subjectFilter, setSubjectFilter] = useState('');
  const [schoolFilter, setSchoolFilter] = useState('all');
  const [open, setOpen] = useState(false);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [subject, setSubject] = useState('');
  const [grade, setGrade] = useState('');
  const [visibility, setVisibility] = useState<'global' | 'school'>('global');
  const [selectedSchoolId, setSelectedSchoolId] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);

  const schoolsQuery = useQuery({
    queryKey: ['all-schools', role],
    queryFn: () => fetchAllSchools(role),
  });
  const schoolNameMap = Object.fromEntries((schoolsQuery.data ?? []).map((s) => [s.id, s.name]));

  const resourcesQuery = useQuery({
    queryKey: ['resources', profile?.schoolId, role],
    queryFn: () => fetchResources(profile?.schoolId, role),
  });

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !file || !title.trim() || !subject.trim()) return;
    const check = validateResourceFile(file);
    if (!check.valid) {
      toast.error(check.error);
      return;
    }

    setUploading(true);
    try {
      await uploadLearningResource({
        uploader: profile,
        title: title.trim(),
        description: description.trim(),
        subject: subject.trim(),
        grade: grade.trim(),
        ...(role === 'super_admin' && selectedSchoolId ? { schoolId: selectedSchoolId } : {}),
        visibility,
        file,
      });
      toast.success('Resource uploaded!');
      setOpen(false);
      setTitle('');
      setDescription('');
      setSubject('');
      setFile(null);
      void qc.invalidateQueries({ queryKey: ['resources'] });
    } catch (err) {
      toast.error(getFriendlyErrorMessage(err));
    } finally {
      setUploading(false);
    }
  };

  const filtered = (resourcesQuery.data ?? []).filter((r) => {
    const matchesSearch =
      !search.trim() ||
      r.title.toLowerCase().includes(search.toLowerCase()) ||
      r.description.toLowerCase().includes(search.toLowerCase());
    const matchesSub = !subjectFilter.trim() || r.subject.toLowerCase().includes(subjectFilter.toLowerCase());
    const matchesSchool = schoolFilter === 'all' || r.schoolId === schoolFilter;
    return matchesSearch && matchesSub && matchesSchool;
  });

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Learning Resources</h1>
            <p className="text-sm text-muted-foreground">
              Share and download study notes, slides, worksheets, and reference guides.
            </p>
          </div>
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <Button>
                <Upload className="h-4 w-4" />
                Upload Resource
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Upload Educational Material</DialogTitle>
              </DialogHeader>
              <form onSubmit={handleUpload} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="resTitle">Title</Label>
                  <Input id="resTitle" value={title} onChange={(e) => setTitle(e.target.value)} required />
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="resSub">Subject</Label>
                    <Input id="resSub" value={subject} onChange={(e) => setSubject(e.target.value)} required />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="resGrade">Batch / Year (optional)</Label>
                    <Input id="resGrade" value={grade} onChange={(e) => setGrade(e.target.value)} />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="resVis">Visibility</Label>
                  <Select
                    id="resVis"
                    value={visibility}
                    onChange={(e) => setVisibility(e.target.value as 'global' | 'school')}
                  >
                    <option value="global">Global (All universities)</option>
                    {(profile?.schoolId || role === 'super_admin') && <option value="school">University only</option>}
                  </Select>
                </div>
                {role === 'super_admin' && (
                  <div className="space-y-1.5">
                    <Label htmlFor="resSchool">University (optional)</Label>
                    <Select id="resSchool" value={selectedSchoolId} onChange={(e) => setSelectedSchoolId(e.target.value)}>
                      <option value="">Platform-wide / Default</option>
                      {(schoolsQuery.data ?? []).map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </Select>
                  </div>
                )}
                <div className="space-y-1.5">
                  <Label htmlFor="resDesc">Description</Label>
                  <Textarea
                    id="resDesc"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="resFile">File (PDF, DOCX, PPTX, XLSX, TXT, PNG, JPG, WebP — max 20 MB)</Label>
                  <Input
                    id="resFile"
                    type="file"
                    accept=".pdf,.docx,.pptx,.xlsx,.txt,.png,.jpg,.jpeg,.webp"
                    onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                    className="h-auto py-1.5 file:mr-3 file:rounded-md file:border file:border-border file:bg-secondary file:px-3 file:py-1 file:text-xs file:font-medium file:text-secondary-foreground"
                    required
                  />
                </div>
                <Button type="submit" className="w-full" disabled={uploading || !file}>
                  {uploading && <Loader2 className="h-4 w-4 animate-spin" />}
                  Upload
                </Button>
              </form>
            </DialogContent>
          </Dialog>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row">
          <Input
            placeholder="Search resources..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="sm:max-w-xs"
          />
          <Input
            placeholder="Filter by subject..."
            value={subjectFilter}
            onChange={(e) => setSubjectFilter(e.target.value)}
            className="sm:max-w-xs"
          />
          <Select value={schoolFilter} onChange={(e) => setSchoolFilter(e.target.value)} className="sm:max-w-xs">
            <option value="all">All Universities</option>
            {(schoolsQuery.data ?? []).map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            icon={BookOpen}
            title="No learning resources yet"
            description="Upload notes, PDFs, or slides to share with your peers."
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map((res) => (
              <Card key={res.id} className={`flex flex-col justify-between ${res.pinned ? 'border-primary/50' : ''}`}>
                <CardHeader>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <Badge variant="secondary">{res.subject}</Badge>
                      {res.pinned && <Badge>Pinned</Badge>}
                      {res.moderationStatus === 'removed' && <Badge variant="destructive">Banned</Badge>}
                    </div>
                    <Badge variant="outline" className="capitalize">
                      {res.visibility}
                    </Badge>
                  </div>
                  <CardTitle className="mt-2 flex items-center gap-2 text-base">
                    <FileText className="h-4 w-4 text-primary shrink-0" />
                    <span className="truncate">{res.title}</span>
                  </CardTitle>
                  <CardDescription className="line-clamp-2">{res.description}</CardDescription>
                  {res.schoolId && schoolNameMap[res.schoolId] && (
                    <p className="text-[11px] text-primary mt-1 truncate">{schoolNameMap[res.schoolId]}</p>
                  )}
                </CardHeader>
                <CardContent className="space-y-3 pt-2 border-t border-border">
                  <p className="text-xs text-muted-foreground">
                    By {res.uploaderName || 'Student'} · {(res.fileSize / 1024).toFixed(0)} KB · {res.downloadCount}{' '}
                    downloads
                  </p>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Button
                      size="sm"
                      className="flex-1"
                      onClick={async () => {
                        try {
                          const url = await getAuthorizedResourceUrl(res);
                          window.open(url, '_blank', 'noopener,noreferrer');
                          void qc.invalidateQueries({ queryKey: ['resources'] });
                        } catch (err) {
                          toast.error(getFriendlyErrorMessage(err));
                        }
                      }}
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download
                    </Button>
                    {role === 'super_admin' && (
                      <>
                        <Button
                          size="sm"
                          variant="ghost"
                          title={res.pinned ? 'Unpin' : 'Pin resource'}
                          onClick={() =>
                            void updateResourceAdmin(res.id, { pinned: !res.pinned })
                              .then(() => {
                                toast.success(res.pinned ? 'Unpinned.' : 'Pinned!');
                                void qc.invalidateQueries({ queryKey: ['resources'] });
                              })
                              .catch((err) => toast.error(getFriendlyErrorMessage(err)))
                          }
                        >
                          <Pin className={`h-3.5 w-3.5 ${res.pinned ? 'text-primary fill-primary' : ''}`} />
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          title="Edit title"
                          onClick={() => {
                            const nextTitle = window.prompt('Edit resource title:', res.title);
                            if (!nextTitle?.trim()) return;
                            void updateResourceAdmin(res.id, { title: nextTitle.trim() })
                              .then(() => {
                                toast.success('Updated.');
                                void qc.invalidateQueries({ queryKey: ['resources'] });
                              })
                              .catch((err) => toast.error(getFriendlyErrorMessage(err)));
                          }}
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          title="Ban / Remove"
                          onClick={() =>
                            void updateResourceAdmin(res.id, { moderationStatus: 'removed' })
                              .then(() => {
                                toast.success('Resource banned.');
                                void qc.invalidateQueries({ queryKey: ['resources'] });
                              })
                              .catch((err) => toast.error(getFriendlyErrorMessage(err)))
                          }
                        >
                          <ShieldAlert className="h-3.5 w-3.5 text-amber-500" />
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          title="Delete resource"
                          onClick={() => {
                            if (!window.confirm('Permanently delete this resource?')) return;
                            void deleteLearningResource(res.id)
                              .then(() => {
                                toast.success('Deleted.');
                                void qc.invalidateQueries({ queryKey: ['resources'] });
                              })
                              .catch((err) => toast.error(getFriendlyErrorMessage(err)));
                          }}
                        >
                          <Trash2 className="h-3.5 w-3.5 text-destructive" />
                        </Button>
                      </>
                    )}
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label="Report resource"
                      onClick={() => {
                        if (!profile) return;
                        const reason = window.prompt('Reason for reporting this resource:');
                        if (!reason?.trim()) return;
                        void submitReport({
                          reporterId: profile.uid,
                          targetType: 'resource',
                          targetId: res.id,
                          reason: reason.trim(),
                          schoolId: res.schoolId,
                        })
                          .then(() => toast.success('Report submitted.'))
                          .catch((err) => toast.error(getFriendlyErrorMessage(err)));
                      }}
                    >
                      <Flag className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>
    </AppLayout>
  );
}
