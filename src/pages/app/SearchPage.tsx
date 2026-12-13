import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  BookOpen,
  Building2,
  FolderKanban,
  Globe2,
  Loader2,
  Search as SearchIcon,
  Users,
  X,
} from 'lucide-react';
import { AppLayout } from '@/components/layout/AppLayout';
import { useAuth } from '@/app/providers/AuthProvider';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { isUserOnline, useNow } from '@/lib/utils/presence';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { firestoreSearchProvider } from '@/services/productivityService';

const RECENT_KEY = 'studyhub-recent-searches';

type SearchCategory = 'all' | 'students' | 'projects' | 'resources' | 'groups' | 'schools' | 'posts';

export function SearchPage() {
  const { profile, role } = useAuth();
  const now = useNow(30_000);
  const [searchParams, setSearchParams] = useSearchParams();
  const initialQ = searchParams.get('q') ?? '';
  const initialCat = (searchParams.get('cat') as SearchCategory | null) ?? 'all';
  const [input, setInput] = useState(initialQ);
  const [debouncedQ, setDebouncedQ] = useState(initialQ);
  const [activeCategory, setActiveCategory] = useState<SearchCategory>(initialCat);
  const [sortOrder, setSortOrder] = useState<'default' | 'az'>('default');
  const [pageLimit, setPageLimit] = useState(12);
  const [recent, setRecent] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(RECENT_KEY) || '[]') as string[];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    const urlQ = searchParams.get('q') ?? '';
    if (urlQ !== input && urlQ !== debouncedQ) {
      setInput(urlQ);
      setDebouncedQ(urlQ);
    }
  }, [searchParams]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQ(input);
      if (input.trim()) {
        setSearchParams(
          activeCategory === 'all' ? { q: input.trim() } : { q: input.trim(), cat: activeCategory },
          { replace: true }
        );
        setRecent((prev) => {
          const next = Array.from(new Set([input.trim(), ...prev])).slice(0, 5);
          localStorage.setItem(RECENT_KEY, JSON.stringify(next));
          return next;
        });
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [input, activeCategory, setSearchParams]);

  const searchQuery = useQuery({
    queryKey: ['global-search', debouncedQ, profile?.uid, profile?.schoolId, profile?.department, role],
    queryFn: () => firestoreSearchProvider.searchAll(debouncedQ, profile?.schoolId, role, profile),
    enabled: debouncedQ.trim().length > 0,
  });

  const data = searchQuery.data;
  const students = sortOrder === 'az'
    ? [...(data?.students ?? [])].sort((a, b) => a.fullName.localeCompare(b.fullName))
    : (data?.students ?? []);
  const projects = sortOrder === 'az'
    ? [...(data?.projects ?? [])].sort((a, b) => a.title.localeCompare(b.title))
    : (data?.projects ?? []);
  const resources = sortOrder === 'az'
    ? [...(data?.resources ?? [])].sort((a, b) => a.title.localeCompare(b.title))
    : (data?.resources ?? []);
  const groups = sortOrder === 'az'
    ? [...(data?.groups ?? [])].sort((a, b) => a.name.localeCompare(b.name))
    : (data?.groups ?? []);
  const schools = sortOrder === 'az'
    ? [...(data?.schools ?? [])].sort((a, b) => a.name.localeCompare(b.name))
    : (data?.schools ?? []);
  const posts = data?.posts ?? [];

  const totalCount =
    students.length + projects.length + resources.length + groups.length + schools.length + posts.length;

  const categories: Array<{ id: SearchCategory; label: string; count: number }> = [
    { id: 'all', label: 'All', count: totalCount },
    { id: 'students', label: 'Students', count: students.length },
    { id: 'projects', label: 'Projects', count: projects.length },
    { id: 'resources', label: 'Resources', count: resources.length },
    { id: 'groups', label: 'Study Groups', count: groups.length },
    { id: 'schools', label: 'Universities', count: schools.length },
    { id: 'posts', label: 'Community Posts', count: posts.length },
  ];

  const selectCategory = (cat: SearchCategory) => {
    setActiveCategory(cat);
    setPageLimit(12);
    if (debouncedQ.trim()) {
      setSearchParams(cat === 'all' ? { q: debouncedQ.trim() } : { q: debouncedQ.trim(), cat }, { replace: true });
    }
  };

  const previewCap = activeCategory === 'all' ? 4 : pageLimit;

  const hasCategoryResults =
    (activeCategory === 'all' && totalCount > 0) ||
    (activeCategory === 'students' && students.length > 0) ||
    (activeCategory === 'projects' && projects.length > 0) ||
    (activeCategory === 'resources' && resources.length > 0) ||
    (activeCategory === 'groups' && groups.length > 0) ||
    (activeCategory === 'schools' && schools.length > 0) ||
    (activeCategory === 'posts' && posts.length > 0);

  return (
    <AppLayout>
      <div className="space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Global Search</h1>
            <p className="text-sm text-muted-foreground">
              Search across students, projects, resources, study groups, universities, and community posts.
            </p>
          </div>
          {debouncedQ.trim() && (
            <Select
              value={sortOrder}
              onChange={(e) => setSortOrder(e.target.value as 'default' | 'az')}
              className="sm:w-44 h-9 text-xs"
              aria-label="Sort search results"
            >
              <option value="default">Sort: Relevance</option>
              <option value="az">Sort: A–Z</option>
            </Select>
          )}
        </div>

        <div className="flex gap-2 max-w-2xl">
          <div className="relative flex-1">
            <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Search students, projects, resources..."
              className="pl-9"
            />
          </div>
          {input && (
            <Button
              variant="outline"
              size="icon"
              aria-label="Clear search"
              onClick={() => {
                setInput('');
                setDebouncedQ('');
                setSearchParams({});
              }}
            >
              <X className="h-4 w-4" />
            </Button>
          )}
        </div>

        {/* Horizontal Category Navigation (Left to Right in One Row) */}
        <div className="flex flex-row flex-nowrap items-center gap-2 overflow-x-auto pb-1">
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => selectCategory(cat.id)}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium whitespace-nowrap transition-all ${
                activeCategory === cat.id
                  ? 'bg-primary text-primary-foreground shadow-sm'
                  : 'bg-secondary/70 text-muted-foreground hover:bg-secondary hover:text-foreground'
              }`}
            >
              <span>{cat.label}</span>
              {debouncedQ.trim() && (
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] ${
                    activeCategory === cat.id ? 'bg-primary-foreground/20 text-primary-foreground' : 'bg-background/60'
                  }`}
                >
                  {cat.count}
                </span>
              )}
            </button>
          ))}
        </div>

        {recent.length > 0 && !debouncedQ.trim() && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-muted-foreground">Recent:</span>
            {recent.map((term) => (
              <Button key={term} size="sm" variant="secondary" onClick={() => setInput(term)}>
                {term}
              </Button>
            ))}
          </div>
        )}

        {!debouncedQ.trim() ? (
          <EmptyState
            icon={SearchIcon}
            title="Start typing to search"
            description="Find students, projects, resources, study groups, universities, or posts."
          />
        ) : searchQuery.isLoading ? (
          <div className="flex items-center justify-center py-12 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin mr-2" />
            Searching authorized records...
          </div>
        ) : searchQuery.isError ? (
          <EmptyState
            icon={SearchIcon}
            title="Search unavailable"
            description="Could not load search results right now. Please try again."
          />
        ) : !hasCategoryResults ? (
          <EmptyState
            icon={SearchIcon}
            title="No matching results"
            description={`No authorized results found for "${debouncedQ}" in this category.`}
          />
        ) : (
          <div className="space-y-6">
            {(activeCategory === 'all' || activeCategory === 'students') && students.length > 0 && (
              <Card>
                <CardHeader className="flex flex-row items-center justify-between py-3">
                  <CardTitle className="text-base flex items-center gap-2">
                    <Users className="h-4 w-4 text-primary" />
                    Students <Badge variant="secondary">{students.length}</Badge>
                  </CardTitle>
                  {activeCategory === 'all' && students.length > previewCap && (
                    <Button size="sm" variant="ghost" onClick={() => selectCategory('students')}>
                      View all ({students.length})
                    </Button>
                  )}
                </CardHeader>
                <CardContent className="grid gap-2 sm:grid-cols-2">
                  {students.slice(0, previewCap).map((s) => (
                    <Link
                      key={s.uid}
                      to={`/app/users/${s.uid}`}
                      className="flex items-center gap-3 rounded-lg border border-border p-2.5 hover:bg-secondary/60 transition-colors"
                    >
                      <Avatar src={s.photoURL} name={s.fullName} size="sm" online={isUserOnline(s, now, { bypassPreference: role === 'super_admin' })} />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-primary truncate">{s.fullName}</p>
                        <p className="text-xs text-muted-foreground truncate">
                          {s.schoolName || s.grade} {s.department ? `· ${s.department}` : ''}
                        </p>
                      </div>
                    </Link>
                  ))}
                </CardContent>
              </Card>
            )}

            {(activeCategory === 'all' || activeCategory === 'projects') && projects.length > 0 && (
              <Card>
                <CardHeader className="flex flex-row items-center justify-between py-3">
                  <CardTitle className="text-base flex items-center gap-2">
                    <FolderKanban className="h-4 w-4 text-primary" />
                    Projects <Badge variant="secondary">{projects.length}</Badge>
                  </CardTitle>
                  {activeCategory === 'all' && projects.length > previewCap && (
                    <Button size="sm" variant="ghost" onClick={() => selectCategory('projects')}>
                      View all ({projects.length})
                    </Button>
                  )}
                </CardHeader>
                <CardContent className="grid gap-2 sm:grid-cols-2">
                  {projects.slice(0, previewCap).map((p) => (
                    <Link
                      key={p.id}
                      to={`/app/projects/${p.id}`}
                      className="rounded-lg border border-border p-3 hover:bg-secondary/60 transition-colors"
                    >
                      <p className="text-sm font-medium text-primary truncate">{p.title}</p>
                      <p className="text-xs text-muted-foreground truncate">{p.category} · {p.subject}</p>
                    </Link>
                  ))}
                </CardContent>
              </Card>
            )}

            {(activeCategory === 'all' || activeCategory === 'resources') && resources.length > 0 && (
              <Card>
                <CardHeader className="flex flex-row items-center justify-between py-3">
                  <CardTitle className="text-base flex items-center gap-2">
                    <BookOpen className="h-4 w-4 text-primary" />
                    Resources <Badge variant="secondary">{resources.length}</Badge>
                  </CardTitle>
                  {activeCategory === 'all' && resources.length > previewCap && (
                    <Button size="sm" variant="ghost" onClick={() => selectCategory('resources')}>
                      View all ({resources.length})
                    </Button>
                  )}
                </CardHeader>
                <CardContent className="grid gap-2 sm:grid-cols-2">
                  {resources.slice(0, previewCap).map((r) => (
                    <Link
                      key={r.id}
                      to="/app/resources"
                      className="rounded-lg border border-border p-3 hover:bg-secondary/60 transition-colors"
                    >
                      <p className="text-sm font-medium text-primary truncate">{r.title}</p>
                      <p className="text-xs text-muted-foreground truncate">{r.subject} · {r.fileName}</p>
                    </Link>
                  ))}
                </CardContent>
              </Card>
            )}

            {(activeCategory === 'all' || activeCategory === 'groups') && groups.length > 0 && (
              <Card>
                <CardHeader className="flex flex-row items-center justify-between py-3">
                  <CardTitle className="text-base flex items-center gap-2">
                    <Users className="h-4 w-4 text-primary" />
                    Study Groups <Badge variant="secondary">{groups.length}</Badge>
                  </CardTitle>
                  {activeCategory === 'all' && groups.length > previewCap && (
                    <Button size="sm" variant="ghost" onClick={() => selectCategory('groups')}>
                      View all ({groups.length})
                    </Button>
                  )}
                </CardHeader>
                <CardContent className="grid gap-2 sm:grid-cols-2">
                  {groups.slice(0, previewCap).map((g) => (
                    <Link
                      key={g.id}
                      to="/app/groups"
                      className="rounded-lg border border-border p-3 hover:bg-secondary/60 transition-colors"
                    >
                      <p className="text-sm font-medium text-primary truncate">{g.name}</p>
                      <p className="text-xs text-muted-foreground truncate">{g.subject} · {g.memberCount ?? 1} members</p>
                    </Link>
                  ))}
                </CardContent>
              </Card>
            )}

            {(activeCategory === 'all' || activeCategory === 'schools') && schools.length > 0 && (
              <Card>
                <CardHeader className="flex flex-row items-center justify-between py-3">
                  <CardTitle className="text-base flex items-center gap-2">
                    <Building2 className="h-4 w-4 text-primary" />
                    Universities <Badge variant="secondary">{schools.length}</Badge>
                  </CardTitle>
                  {activeCategory === 'all' && schools.length > previewCap && (
                    <Button size="sm" variant="ghost" onClick={() => selectCategory('schools')}>
                      View all ({schools.length})
                    </Button>
                  )}
                </CardHeader>
                <CardContent className="grid gap-2 sm:grid-cols-2">
                  {schools.slice(0, previewCap).map((sc) => (
                    <Link
                      key={sc.id}
                      to="/app/explore"
                      className="rounded-lg border border-border p-3 hover:bg-secondary/60 transition-colors"
                    >
                      <p className="text-sm font-medium text-primary truncate">{sc.name}</p>
                      {sc.location && <p className="text-xs text-muted-foreground truncate">{sc.location}</p>}
                    </Link>
                  ))}
                </CardContent>
              </Card>
            )}

            {(activeCategory === 'all' || activeCategory === 'posts') && posts.length > 0 && (
              <Card>
                <CardHeader className="flex flex-row items-center justify-between py-3">
                  <CardTitle className="text-base flex items-center gap-2">
                    <Globe2 className="h-4 w-4 text-primary" />
                    Community Posts <Badge variant="secondary">{posts.length}</Badge>
                  </CardTitle>
                  {activeCategory === 'all' && posts.length > previewCap && (
                    <Button size="sm" variant="ghost" onClick={() => selectCategory('posts')}>
                      View all ({posts.length})
                    </Button>
                  )}
                </CardHeader>
                <CardContent className="space-y-2">
                  {posts.slice(0, previewCap).map((p) => (
                    <Link
                      key={p.id}
                      to="/app/global"
                      className="block rounded-lg border border-border p-3 hover:bg-secondary/60 transition-colors"
                    >
                      <p className="text-sm text-foreground line-clamp-2">{p.content}</p>
                      <p className="text-xs text-muted-foreground mt-1">By {p.authorName || 'Student'}</p>
                    </Link>
                  ))}
                </CardContent>
              </Card>
            )}

            {activeCategory !== 'all' &&
              ((activeCategory === 'students' && students.length > pageLimit) ||
                (activeCategory === 'projects' && projects.length > pageLimit) ||
                (activeCategory === 'resources' && resources.length > pageLimit) ||
                (activeCategory === 'groups' && groups.length > pageLimit) ||
                (activeCategory === 'schools' && schools.length > pageLimit) ||
                (activeCategory === 'posts' && posts.length > pageLimit)) && (
                <div className="flex justify-center">
                  <Button variant="outline" onClick={() => setPageLimit((n) => n + 12)}>
                    Load more results
                  </Button>
                </div>
              )}
          </div>
        )}
      </div>
    </AppLayout>
  );
}
