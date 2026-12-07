import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Search as SearchIcon, X } from 'lucide-react';
import { AppLayout } from '@/components/layout/AppLayout';
import { useAuth } from '@/app/providers/AuthProvider';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { firestoreSearchProvider } from '@/services/productivityService';

const RECENT_KEY = 'studyhub-recent-searches';

export function SearchPage() {
  const { profile } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialQ = searchParams.get('q') ?? '';
  const [input, setInput] = useState(initialQ);
  const [debouncedQ, setDebouncedQ] = useState(initialQ);
  const [recent, setRecent] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(RECENT_KEY) || '[]') as string[];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQ(input);
      if (input.trim()) {
        setSearchParams({ q: input.trim() }, { replace: true });
        setRecent((prev) => {
          const next = Array.from(new Set([input.trim(), ...prev])).slice(0, 5);
          localStorage.setItem(RECENT_KEY, JSON.stringify(next));
          return next;
        });
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [input, setSearchParams]);

  const searchQuery = useQuery({
    queryKey: ['global-search', debouncedQ, profile?.schoolId],
    queryFn: () => firestoreSearchProvider.searchAll(debouncedQ, profile?.schoolId),
    enabled: debouncedQ.trim().length > 0,
  });

  const data = searchQuery.data;
  const hasResults =
    data &&
    (data.students.length > 0 ||
      data.schools.length > 0 ||
      data.projects.length > 0 ||
      data.groups.length > 0 ||
      data.posts.length > 0 ||
      data.resources.length > 0);

  return (
    <AppLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Global Search</h1>
          <p className="text-sm text-muted-foreground">
            Search across authorized students, universities, projects, study groups, posts, and resources.
          </p>
        </div>

        <div className="flex gap-2 max-w-xl">
          <div className="relative flex-1">
            <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Search StudyHub..."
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

        {recent.length > 0 && !debouncedQ && (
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
            description="Find classmates, projects, study groups, or learning materials."
          />
        ) : searchQuery.isLoading ? (
          <p className="text-sm text-muted-foreground">Searching authorized records...</p>
        ) : searchQuery.isError ? (
          <EmptyState
            icon={SearchIcon}
            title="Search unavailable"
            description="Could not load search results right now. Please try again."
          />
        ) : !hasResults ? (
          <EmptyState
            icon={SearchIcon}
            title="No matching results"
            description={`No authorized results found for "${debouncedQ}".`}
          />
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {data.students.length > 0 && (
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Students ({data.students.length})</CardTitle>
                </CardHeader>
                <CardContent className="space-y-1.5 text-sm">
                  {data.students.map((s) => (
                    <Link
                      key={s.uid}
                      to={`/app/users/${s.uid}`}
                      className="flex items-center justify-between rounded-lg p-2 hover:bg-secondary transition-colors"
                    >
                      <span className="font-medium text-primary hover:underline">{s.fullName}</span>
                      <span className="text-xs text-muted-foreground">
                        {s.schoolName || s.grade} {s.department ? `· ${s.department}` : ''}
                      </span>
                    </Link>
                  ))}
                </CardContent>
              </Card>
            )}
            {data.schools.length > 0 && (
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Universities ({data.schools.length})</CardTitle>
                </CardHeader>
                <CardContent className="space-y-1.5 text-sm">
                  {data.schools.map((sc) => (
                    <Link
                      key={sc.id}
                      to="/app/explore"
                      className="block rounded-lg p-2 font-medium text-primary hover:bg-secondary hover:underline"
                    >
                      {sc.name}
                    </Link>
                  ))}
                </CardContent>
              </Card>
            )}
            {data.projects.length > 0 && (
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Projects ({data.projects.length})</CardTitle>
                </CardHeader>
                <CardContent className="space-y-1.5 text-sm">
                  {data.projects.map((p) => (
                    <Link
                      key={p.id}
                      to={`/app/projects/${p.id}`}
                      className="block rounded-lg p-2 font-medium text-primary hover:bg-secondary hover:underline"
                    >
                      {p.title}
                    </Link>
                  ))}
                </CardContent>
              </Card>
            )}
            {data.groups.length > 0 && (
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Study Groups ({data.groups.length})</CardTitle>
                </CardHeader>
                <CardContent className="space-y-1.5 text-sm">
                  {data.groups.map((g) => (
                    <Link
                      key={g.id}
                      to="/app/groups"
                      className="block rounded-lg p-2 font-medium text-primary hover:bg-secondary hover:underline"
                    >
                      {g.name}
                    </Link>
                  ))}
                </CardContent>
              </Card>
            )}
            {data.resources.length > 0 && (
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Resources ({data.resources.length})</CardTitle>
                </CardHeader>
                <CardContent className="space-y-1.5 text-sm">
                  {data.resources.map((r) => (
                    <Link
                      key={r.id}
                      to="/app/resources"
                      className="block rounded-lg p-2 font-medium text-primary hover:bg-secondary hover:underline"
                    >
                      {r.title} <span className="text-xs text-muted-foreground">({r.subject})</span>
                    </Link>
                  ))}
                </CardContent>
              </Card>
            )}
            {data.posts.length > 0 && (
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Posts ({data.posts.length})</CardTitle>
                </CardHeader>
                <CardContent className="space-y-1.5 text-sm">
                  {data.posts.map((p) => (
                    <Link
                      key={p.id}
                      to="/app/global"
                      className="block rounded-lg p-2 truncate text-primary hover:bg-secondary hover:underline"
                    >
                      {p.content}
                    </Link>
                  ))}
                </CardContent>
              </Card>
            )}
          </div>
        )}
      </div>
    </AppLayout>
  );
}
