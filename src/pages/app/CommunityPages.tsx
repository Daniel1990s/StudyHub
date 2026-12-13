import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { doc, getDoc } from 'firebase/firestore';
import { Ban, BookOpen, Building2, Compass, FolderKanban, Globe2, Loader2, MapPin, MessageSquare, Users } from 'lucide-react';
import { toast } from 'sonner';
import { AppLayout } from '@/components/layout/AppLayout';
import { useAuth } from '@/app/providers/AuthProvider';
import { requireDb } from '@/lib/firebase/config';
import { PostFeedWidget } from '@/features/posts/PostFeedWidget';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Avatar } from '@/components/ui/avatar';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { EmptyState } from '@/components/ui/empty-state';
import { blockUser, subscribeToDiscoverableStudents } from '@/services/communityService';
import { isUserOnline, useNow } from '@/lib/utils/presence';
import { fetchResources, fetchVisibleProjects } from '@/services/collaborationService';
import { fetchAllSchools, fetchPlatformSettings } from '@/services/adminService';
import { getFriendlyErrorMessage } from '@/lib/utils/errors';
import type { School, UserProfile } from '@/types';

export function GlobalCommunityPage() {
  const { role } = useAuth();
  const settingsQuery = useQuery({
    queryKey: ['platform-settings'],
    queryFn: fetchPlatformSettings,
  });

  const globalEnabled = settingsQuery.data?.featureFlags?.globalCommunity !== false;

  return (
    <AppLayout>
      <div className="space-y-6">
        <div>
          <div className="flex items-center gap-2 text-primary text-xs font-semibold uppercase tracking-wider">
            <Globe2 className="h-4 w-4" />
            Cross-University Network
          </div>
          <h1 className="text-2xl font-bold tracking-tight">Global Community</h1>
          <p className="text-sm text-muted-foreground">
            Discuss ideas, ask academic questions, and collaborate with approved students across all universities.
          </p>
        </div>
        {!globalEnabled && role !== 'super_admin' ? (
          <EmptyState
            icon={Globe2}
            title="Global Community Disabled"
            description="The cross-university Global Community feed is currently disabled by the platform administrator."
          />
        ) : (
          <PostFeedWidget visibility="global" title="Global Discussions" />
        )}
      </div>
    </AppLayout>
  );
}

export function MySchoolPage() {
  const { profile, role } = useAuth();
  const [selectedUniId, setSelectedUniId] = useState<string>('');
  const [uniSearch, setUniSearch] = useState('');

  const universitiesQuery = useQuery({
    queryKey: ['all-universities-select', role],
    queryFn: () => fetchAllSchools(role),
    enabled: role === 'super_admin',
  });

  const activeUniId =
    role === 'super_admin'
      ? selectedUniId || profile?.schoolId || universitiesQuery.data?.[0]?.id || ''
      : profile?.schoolId || '';

  const schoolDocQuery = useQuery({
    queryKey: ['school-detail', activeUniId],
    enabled: Boolean(activeUniId),
    queryFn: async () => {
      const snap = await getDoc(doc(requireDb(), 'schools', activeUniId));
      return snap.exists() ? ({ id: snap.id, ...snap.data() } as School) : null;
    },
  });

  const uniProjectsQuery = useQuery({
    queryKey: ['school-projects', activeUniId, profile?.uid, role],
    enabled: Boolean(activeUniId),
    queryFn: () => fetchVisibleProjects(activeUniId, profile?.uid, role),
  });

  const uniResourcesQuery = useQuery({
    queryKey: ['school-resources', activeUniId, role],
    enabled: Boolean(activeUniId),
    queryFn: () => fetchResources(activeUniId, role),
  });

  const activeUniName =
    schoolDocQuery.data?.name ||
    (role === 'super_admin'
      ? universitiesQuery.data?.find((u) => u.id === activeUniId)?.name || 'Select University'
      : profile?.schoolName || 'My University');

  const qLower = uniSearch.trim().toLowerCase();
  const schoolProjects = (uniProjectsQuery.data ?? []).filter(
    (p) =>
      p.schoolId === activeUniId &&
      (!qLower || p.title.toLowerCase().includes(qLower) || p.subject.toLowerCase().includes(qLower))
  );
  const schoolResources = (uniResourcesQuery.data ?? []).filter(
    (r) =>
      r.schoolId === activeUniId &&
      (!qLower || r.title.toLowerCase().includes(qLower) || r.subject.toLowerCase().includes(qLower))
  );

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2 text-primary text-xs font-semibold uppercase tracking-wider">
              <Building2 className="h-4 w-4" />
              University Community
            </div>
            <h1 className="text-2xl font-bold tracking-tight">{activeUniName}</h1>
            <p className="text-sm text-muted-foreground">
              {schoolDocQuery.data?.location ? `${schoolDocQuery.data.location} · ` : ''}
              {schoolDocQuery.data?.description || 'Posts, projects, and resources for students and admins in this university.'}
            </p>
          </div>
          {role === 'super_admin' && (universitiesQuery.data ?? []).length > 0 && (
            <Select
              aria-label="Select university"
              value={activeUniId}
              onChange={(e) => setSelectedUniId(e.target.value)}
              className="sm:w-64"
            >
              {(universitiesQuery.data ?? []).map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </Select>
          )}
        </div>
        {!activeUniId ? (
          <EmptyState
            icon={Building2}
            title="No university assigned"
            description="Your profile does not have a university assigned yet. Contact an administrator to update your university."
          />
        ) : (
          <Tabs defaultValue="feed" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <TabsList>
                <TabsTrigger value="feed">University Feed</TabsTrigger>
                <TabsTrigger value="projects">Projects ({schoolProjects.length})</TabsTrigger>
                <TabsTrigger value="resources">Resources ({schoolResources.length})</TabsTrigger>
              </TabsList>
              <Input
                value={uniSearch}
                onChange={(e) => setUniSearch(e.target.value)}
                placeholder="Search university projects & resources..."
                className="sm:w-64 h-9 text-xs"
              />
            </div>

            <TabsContent value="feed">
              <PostFeedWidget visibility="school" schoolId={activeUniId} title="University Feed" />
            </TabsContent>

            <TabsContent value="projects">
              {uniProjectsQuery.isLoading ? (
                <p className="text-sm text-muted-foreground">Loading university projects...</p>
              ) : uniProjectsQuery.isError ? (
                <EmptyState icon={FolderKanban} title="Could not load projects" description={getFriendlyErrorMessage(uniProjectsQuery.error)} />
              ) : schoolProjects.length === 0 ? (
                <EmptyState icon={FolderKanban} title="No university projects yet" description="Projects scoped to this university will appear here." />
              ) : (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {schoolProjects.map((p) => (
                    <Card key={p.id}>
                      <CardHeader>
                        <div className="flex items-center justify-between gap-2">
                          <Badge variant="secondary">{p.category}</Badge>
                          <Badge variant="outline" className="capitalize">{p.visibility}</Badge>
                        </div>
                        <CardTitle className="mt-2 text-base">{p.title}</CardTitle>
                        <CardDescription className="line-clamp-2">{p.description}</CardDescription>
                      </CardHeader>
                      <CardContent>
                        <Button size="sm" variant="outline" asChild className="w-full">
                          <Link to={`/app/projects/${p.id}`}>Open Project</Link>
                        </Button>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              )}
            </TabsContent>

            <TabsContent value="resources">
              {uniResourcesQuery.isLoading ? (
                <p className="text-sm text-muted-foreground">Loading university resources...</p>
              ) : uniResourcesQuery.isError ? (
                <EmptyState icon={BookOpen} title="Could not load resources" description={getFriendlyErrorMessage(uniResourcesQuery.error)} />
              ) : schoolResources.length === 0 ? (
                <EmptyState icon={BookOpen} title="No university resources yet" description="Resources uploaded for this university will appear here." />
              ) : (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {schoolResources.map((r) => (
                    <Card key={r.id}>
                      <CardHeader>
                        <Badge variant="secondary" className="w-fit">{r.subject}</Badge>
                        <CardTitle className="mt-2 text-base">{r.title}</CardTitle>
                        <CardDescription className="line-clamp-2">{r.description}</CardDescription>
                      </CardHeader>
                      <CardContent>
                        <Button size="sm" variant="outline" asChild className="w-full">
                          <Link to="/app/resources">View in Resources</Link>
                        </Button>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              )}
            </TabsContent>
          </Tabs>
        )}
      </div>
    </AppLayout>
  );
}

export function ExplorePage() {
  const { profile, role } = useAuth();
  const now = useNow(30_000);
  const navigate = useNavigate();
  const [category, setCategory] = useState<'all' | 'students' | 'projects' | 'resources' | 'universities'>('all');
  const [search, setSearch] = useState('');
  const [batchFilter, setBatchFilter] = useState('');
  const [deptFilter, setDeptFilter] = useState('');
  const [visibleLimit, setVisibleLimit] = useState(12);

  const [students, setStudents] = useState<UserProfile[]>([]);
  const [studentsLoading, setStudentsLoading] = useState(true);
  const [studentsError, setStudentsError] = useState(false);

  useEffect(() => {
    if (!profile?.uid) {
      setStudents([]);
      setStudentsLoading(false);
      return;
    }
    setStudentsLoading(true);
    setStudentsError(false);
    const unsub = subscribeToDiscoverableStudents(
      profile,
      role,
      (items) => {
        setStudents(items);
        setStudentsLoading(false);
      },
      () => {
        setStudentsError(true);
        setStudentsLoading(false);
      }
    );
    return () => unsub();
  }, [profile?.uid, profile?.schoolId, profile?.department, profile?.blockedUserIds, role]);
  const projectsQuery = useQuery({
    queryKey: ['explore-projects', profile?.schoolId, profile?.uid, role],
    queryFn: () => fetchVisibleProjects(profile?.schoolId, profile?.uid, role),
  });
  const resourcesQuery = useQuery({
    queryKey: ['explore-resources', profile?.schoolId, role],
    queryFn: () => fetchResources(profile?.schoolId, role),
  });
  const universitiesQuery = useQuery({
    queryKey: ['explore-universities', role],
    queryFn: () => fetchAllSchools(role),
  });

  const qLower = search.trim().toLowerCase();
  const filteredStudents = students.filter((s) => {
    const matchesSearch =
      !qLower ||
      (s.fullName ?? '').toLowerCase().includes(qLower) ||
      (s.username ?? '').toLowerCase().includes(qLower) ||
      (s.schoolName ?? '').toLowerCase().includes(qLower) ||
      (s.interests ?? []).some((i) => i.toLowerCase().includes(qLower));
    const matchesBatch = !batchFilter.trim() || (s.grade ?? '').toLowerCase().includes(batchFilter.toLowerCase());
    const matchesDept = !deptFilter.trim() || (s.department ?? '').toLowerCase().includes(deptFilter.toLowerCase());
    return matchesSearch && matchesBatch && matchesDept;
  });

  const filteredProjects = (projectsQuery.data ?? []).filter(
    (p) =>
      (!qLower || p.title.toLowerCase().includes(qLower) || p.subject.toLowerCase().includes(qLower)) &&
      (!deptFilter.trim() || p.category.toLowerCase().includes(deptFilter.toLowerCase()))
  );
  const filteredResources = (resourcesQuery.data ?? []).filter(
    (r) =>
      !qLower ||
      r.title.toLowerCase().includes(qLower) ||
      r.subject.toLowerCase().includes(qLower) ||
      r.description.toLowerCase().includes(qLower)
  );
  const filteredUniversities = (universitiesQuery.data ?? []).filter(
    (u) => !qLower || u.name.toLowerCase().includes(qLower) || (u.location ?? '').toLowerCase().includes(qLower)
  );

  const isLoading =
    studentsLoading || projectsQuery.isLoading || resourcesQuery.isLoading || universitiesQuery.isLoading;
  const hasError =
    studentsError && projectsQuery.isError && resourcesQuery.isError && universitiesQuery.isError;

  const handleBlock = async (targetUid: string, name: string) => {
    if (!profile) return;
    if (!window.confirm(`Block ${name}? They will no longer be able to message you.`)) return;
    try {
      await blockUser(profile.uid, targetUid);
      toast.success(`${name} has been blocked.`);
    } catch (err) {
      toast.error(getFriendlyErrorMessage(err));
    }
  };

  const totalShown =
    (category === 'all' || category === 'students' ? filteredStudents.length : 0) +
    (category === 'all' || category === 'projects' ? filteredProjects.length : 0) +
    (category === 'all' || category === 'resources' ? filteredResources.length : 0) +
    (category === 'all' || category === 'universities' ? filteredUniversities.length : 0);

  return (
    <AppLayout>
      <div className="space-y-6">
        <div>
          <div className="flex items-center gap-2 text-primary text-xs font-semibold uppercase tracking-wider">
            <Compass className="h-4 w-4" />
            Explore StudyHub
          </div>
          <h1 className="text-2xl font-bold tracking-tight">Explore</h1>
          <p className="text-sm text-muted-foreground">
            Discover approved students, projects, learning resources, and universities.
          </p>
          {role !== 'super_admin' && (
            <p className="mt-1 text-xs text-muted-foreground">
              {profile?.schoolId && profile?.department
                ? `Student visibility: ${profile.schoolName || profile.schoolId} · ${profile.department} (all years/batches)`
                : (
                  <>
                    Complete your University and Department in{' '}
                    <Link to="/app/profile" className="text-primary underline">
                      Profile
                    </Link>{' '}
                    to discover peers in your department.
                  </>
                )}
            </p>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'students', label: `Students (${filteredStudents.length})` },
              { id: 'projects', label: `Projects (${filteredProjects.length})` },
              { id: 'resources', label: `Resources (${filteredResources.length})` },
              { id: 'universities', label: `Universities (${filteredUniversities.length})` },
            ] as const
          ).map((tab) => (
            <Button
              key={tab.id}
              size="sm"
              variant={category === tab.id ? 'default' : 'outline'}
              onClick={() => {
                setCategory(tab.id);
                setVisibleLimit(12);
              }}
            >
              {tab.label}
            </Button>
          ))}
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <Input
            placeholder="Search students, projects, resources, universities..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <Input
            placeholder="Filter by batch/year (e.g. 3rd Year)..."
            value={batchFilter}
            onChange={(e) => setBatchFilter(e.target.value)}
          />
          <Input
            placeholder="Filter by department / category..."
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value)}
          />
        </div>

        {isLoading ? (
          <div className="flex items-center justify-center py-12 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin mr-2" />
            Loading Explore content...
          </div>
        ) : hasError ? (
          <EmptyState
            icon={Compass}
            title="Could not load Explore content"
            description="Please check your connection and try again."
          />
        ) : totalShown === 0 ? (
          <EmptyState
            icon={Users}
            title="No matching results"
            description="Try adjusting your search or category filters."
          />
        ) : (
          <div className="space-y-8">
            {(category === 'all' || category === 'students') && filteredStudents.length > 0 && (
              <div className="space-y-3">
                <h2 className="text-base font-semibold">Students</h2>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {filteredStudents.slice(0, visibleLimit).map((student) => (
                    <Card key={student.uid}>
                      <CardContent className="p-5 space-y-4">
                        <Link to={`/app/users/${student.uid}`} className="flex items-start gap-3 group">
                          <Avatar
                            src={student.photoURL}
                            name={student.fullName}
                            size="lg"
                            online={isUserOnline(student, now, { bypassPreference: role === 'super_admin' })}
                          />
                          <div className="min-w-0 flex-1">
                            <h3 className="truncate font-semibold group-hover:text-primary group-hover:underline">
                              {student.fullName}
                            </h3>
                            <p className="text-xs text-muted-foreground truncate">
                              {student.showSchool !== false ? student.schoolName || student.schoolId : 'University hidden'}
                              {student.grade ? ` · ${student.grade}` : ''}
                            </p>
                            {(student.department || student.section) && (
                              <p className="text-[11px] text-muted-foreground truncate">
                                {student.department}
                                {student.section ? ` · ${student.section}` : ''}
                              </p>
                            )}
                          </div>
                        </Link>
                        {student.bio && <p className="text-xs text-muted-foreground line-clamp-2">{student.bio}</p>}
                        <div className="flex items-center gap-2 pt-2 border-t border-border">
                          <Button size="sm" variant="outline" asChild className="flex-1">
                            <Link to={`/app/users/${student.uid}`}>View Profile</Link>
                          </Button>
                          <Button size="sm" className="flex-1" onClick={() => navigate(`/app/messages?with=${student.uid}`)}>
                            <MessageSquare className="h-3.5 w-3.5" />
                            Inbox
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            aria-label={`Block ${student.fullName}`}
                            onClick={() => void handleBlock(student.uid, student.fullName)}
                          >
                            <Ban className="h-3.5 w-3.5 text-muted-foreground" />
                          </Button>
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
                {filteredStudents.length > visibleLimit && (
                  <Button variant="outline" size="sm" onClick={() => setVisibleLimit((v) => v + 12)}>
                    Load more students
                  </Button>
                )}
              </div>
            )}

            {(category === 'all' || category === 'projects') && filteredProjects.length > 0 && (
              <div className="space-y-3">
                <h2 className="text-base font-semibold">Projects</h2>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {filteredProjects.slice(0, visibleLimit).map((p) => (
                    <Card key={p.id}>
                      <CardHeader>
                        <div className="flex items-center justify-between gap-2">
                          <Badge variant="secondary">{p.category}</Badge>
                          <Badge variant="outline" className="capitalize">{p.visibility}</Badge>
                        </div>
                        <CardTitle className="mt-2 text-base">{p.title}</CardTitle>
                        <CardDescription className="line-clamp-2">{p.description}</CardDescription>
                      </CardHeader>
                      <CardContent>
                        <Button size="sm" variant="outline" asChild className="w-full">
                          <Link to={`/app/projects/${p.id}`}>Open Project</Link>
                        </Button>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              </div>
            )}

            {(category === 'all' || category === 'resources') && filteredResources.length > 0 && (
              <div className="space-y-3">
                <h2 className="text-base font-semibold">Learning Resources</h2>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {filteredResources.slice(0, visibleLimit).map((r) => (
                    <Card key={r.id}>
                      <CardHeader>
                        <Badge variant="secondary" className="w-fit">{r.subject}</Badge>
                        <CardTitle className="mt-2 text-base">{r.title}</CardTitle>
                        <CardDescription className="line-clamp-2">{r.description}</CardDescription>
                      </CardHeader>
                      <CardContent>
                        <Button size="sm" variant="outline" asChild className="w-full">
                          <Link to="/app/resources">Open Resources</Link>
                        </Button>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              </div>
            )}

            {(category === 'all' || category === 'universities') && filteredUniversities.length > 0 && (
              <div className="space-y-3">
                <h2 className="text-base font-semibold">Universities</h2>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {filteredUniversities.slice(0, visibleLimit).map((u) => (
                    <Card key={u.id}>
                      <CardHeader>
                        <CardTitle className="text-base flex items-center gap-2">
                          <Building2 className="h-4 w-4 text-primary" />
                          {u.name}
                        </CardTitle>
                        {u.location && (
                          <CardDescription className="flex items-center gap-1">
                            <MapPin className="h-3.5 w-3.5" />
                            {u.location}
                          </CardDescription>
                        )}
                      </CardHeader>
                      {u.description && (
                        <CardContent>
                          <p className="text-xs text-muted-foreground line-clamp-2">{u.description}</p>
                        </CardContent>
                      )}
                    </Card>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </AppLayout>
  );
}
