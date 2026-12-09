import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { FolderKanban, Loader2, Plus, Users } from 'lucide-react';
import { toast } from 'sonner';
import { AppLayout } from '@/components/layout/AppLayout';
import { useAuth } from '@/app/providers/AuthProvider';
import { canCreateProjects } from '@/constants/roles';
import { ETHIOPIAN_DEPARTMENTS } from '@/constants/academics';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { callCreateProject, fetchVisibleProjects } from '@/services/collaborationService';
import { fetchAllSchools } from '@/services/adminService';
import { getFriendlyErrorMessage } from '@/lib/utils/errors';

export function ProjectsPage() {
  const { profile, role } = useAuth();
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [schoolFilter, setSchoolFilter] = useState('all');
  const [open, setOpen] = useState(false);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<string>(ETHIOPIAN_DEPARTMENTS[0]);
  const [subject, setSubject] = useState('');
  const [visibility, setVisibility] = useState<'global' | 'school' | 'private'>('global');
  const [selectedSchoolId, setSelectedSchoolId] = useState('');
  const [deadline, setDeadline] = useState('');
  const [creating, setCreating] = useState(false);

  const schoolsQuery = useQuery({
    queryKey: ['all-schools', role],
    queryFn: () => fetchAllSchools(role),
  });

  const schoolNameMap = Object.fromEntries((schoolsQuery.data ?? []).map((s) => [s.id, s.name]));

  const projectsQuery = useQuery({
    queryKey: ['projects', profile?.schoolId, profile?.uid, role],
    queryFn: () => fetchVisibleProjects(profile?.schoolId, profile?.uid, role),
  });

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !description.trim() || !subject.trim()) {
      toast.error('Please fill in title, subject, and description.');
      return;
    }
    setCreating(true);
    try {
      await callCreateProject({
        title: title.trim(),
        description: description.trim(),
        category,
        subject: subject.trim(),
        visibility,
        ...(role === 'super_admin' && selectedSchoolId ? { schoolId: selectedSchoolId } : {}),
        ...(deadline ? { deadline } : {}),
      });
      toast.success('Project created!');
      setOpen(false);
      setTitle('');
      setDescription('');
      setSubject('');
      void qc.invalidateQueries({ queryKey: ['projects'] });
    } catch (err) {
      toast.error(getFriendlyErrorMessage(err));
    } finally {
      setCreating(false);
    }
  };

  const filtered = (projectsQuery.data ?? []).filter((p) => {
    const matchesSearch =
      !search.trim() ||
      p.title.toLowerCase().includes(search.toLowerCase()) ||
      p.subject.toLowerCase().includes(search.toLowerCase());
    const matchesCat = categoryFilter === 'all' || p.category === categoryFilter;
    const matchesSchool = schoolFilter === 'all' || p.schoolId === schoolFilter;
    return matchesSearch && matchesCat && matchesSchool;
  });

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Projects</h1>
            <p className="text-sm text-muted-foreground">
              Collaborate on department, section, and group projects with Kanban task boards.
            </p>
          </div>
          {canCreateProjects(role) && (
            <Dialog open={open} onOpenChange={setOpen}>
              <DialogTrigger asChild>
                <Button>
                  <Plus className="h-4 w-4" />
                  Create Project
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Create New Project</DialogTitle>
                </DialogHeader>
                <form onSubmit={handleCreate} className="space-y-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="projTitle">Title *</Label>
                    <Input id="projTitle" value={title} onChange={(e) => setTitle(e.target.value)} required />
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="projCat">Department / Category *</Label>
                      <Select id="projCat" value={category} onChange={(e) => setCategory(e.target.value)}>
                        {ETHIOPIAN_DEPARTMENTS.map((dept) => (
                          <option key={dept} value={dept}>
                            {dept}
                          </option>
                        ))}
                      </Select>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="projSub">Course / Subject *</Label>
                      <Input
                        id="projSub"
                        placeholder="e.g. Data Structures"
                        value={subject}
                        onChange={(e) => setSubject(e.target.value)}
                        required
                      />
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="projVis">Visibility</Label>
                    <Select
                      id="projVis"
                      value={visibility}
                      onChange={(e) => setVisibility(e.target.value as 'global' | 'school' | 'private')}
                    >
                      <option value="global">Global (All universities)</option>
                      <option value="school">My University only</option>
                      <option value="private">Private (Invite only)</option>
                    </Select>
                  </div>
                  {role === 'super_admin' && (
                    <div className="space-y-1.5">
                      <Label htmlFor="projSchool">University (optional)</Label>
                      <Select id="projSchool" value={selectedSchoolId} onChange={(e) => setSelectedSchoolId(e.target.value)}>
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
                    <Label htmlFor="projDeadline">Deadline (optional)</Label>
                    <Input id="projDeadline" type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="projDesc">Description * (min 10 characters)</Label>
                    <Textarea
                      id="projDesc"
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      required
                    />
                  </div>
                  <Button type="submit" className="w-full" disabled={creating}>
                    {creating && <Loader2 className="h-4 w-4 animate-spin" />}
                    Create Project
                  </Button>
                </form>
              </DialogContent>
            </Dialog>
          )}
        </div>

        <div className="flex flex-col gap-3 sm:flex-row">
          <Input
            placeholder="Search projects by title or subject..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="sm:max-w-xs"
          />
          <Select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} className="sm:max-w-xs">
            <option value="all">All departments / categories</option>
            {ETHIOPIAN_DEPARTMENTS.map((dept) => (
              <option key={dept} value={dept}>
                {dept}
              </option>
            ))}
          </Select>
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
            icon={FolderKanban}
            title="No projects found"
            description={
              canCreateProjects(role)
                ? 'Create your first project to start organizing tasks and collaborators.'
                : 'Projects created by Project Leaders will appear here.'
            }
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map((p) => (
              <Card key={p.id} className="flex flex-col justify-between">
                <CardHeader>
                  <div className="flex items-center justify-between gap-2">
                    <Badge variant="secondary">{p.category}</Badge>
                    <Badge variant="outline" className="capitalize">
                      {p.visibility}
                    </Badge>
                  </div>
                  <CardTitle className="mt-2">{p.title}</CardTitle>
                  {p.schoolId && schoolNameMap[p.schoolId] && (
                    <p className="text-[11px] text-primary mt-0.5 truncate">{schoolNameMap[p.schoolId]}</p>
                  )}
                  <CardDescription className="line-clamp-2">{p.description}</CardDescription>
                </CardHeader>
                <CardContent className="flex items-center justify-between pt-2 border-t border-border">
                  <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <Users className="h-3.5 w-3.5" />
                    {p.memberCount ?? 1} members
                  </span>
                  <Button size="sm" variant="outline" asChild>
                    <Link to={`/app/projects/${p.id}`}>Open Board</Link>
                  </Button>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>
    </AppLayout>
  );
}
