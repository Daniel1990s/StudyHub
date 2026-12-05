import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Ban, Building2, Compass, Globe2, MessageSquare, Users } from 'lucide-react';
import { toast } from 'sonner';
import { AppLayout } from '@/components/layout/AppLayout';
import { useAuth } from '@/app/providers/AuthProvider';
import { PostFeedWidget } from '@/features/posts/PostFeedWidget';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Avatar } from '@/components/ui/avatar';
import { EmptyState } from '@/components/ui/empty-state';
import { blockUser, fetchApprovedStudents } from '@/services/communityService';
import { fetchAllSchools, fetchPlatformSettings } from '@/services/adminService';
import { getFriendlyErrorMessage } from '@/lib/utils/errors';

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

  const universitiesQuery = useQuery({
    queryKey: ['all-universities-select'],
    queryFn: fetchAllSchools,
    enabled: role === 'super_admin',
  });

  const activeUniId =
    role === 'super_admin'
      ? selectedUniId || profile?.schoolId || universitiesQuery.data?.[0]?.id || ''
      : profile?.schoolId || '';

  const activeUniName =
    role === 'super_admin'
      ? universitiesQuery.data?.find((u) => u.id === activeUniId)?.name || 'Select University'
      : profile?.schoolName || 'My University';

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
              Posts, questions, and updates for students and admins in this university.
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
        {activeUniId ? (
          <PostFeedWidget visibility="school" schoolId={activeUniId} title="University Feed" />
        ) : (
          <EmptyState
            icon={Building2}
            title="No university selected"
            description="Your profile does not have a university assigned yet."
          />
        )}
      </div>
    </AppLayout>
  );
}

export function ExplorePage() {
  const { profile } = useAuth();
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [batchFilter, setBatchFilter] = useState('');
  const [deptFilter, setDeptFilter] = useState('');

  const studentsQuery = useQuery({
    queryKey: ['student-directory'],
    queryFn: () => fetchApprovedStudents(),
  });

  const filtered = (studentsQuery.data ?? []).filter((s) => {
    if (s.uid === profile?.uid) return false;
    if (profile?.blockedUserIds?.includes(s.uid)) return false;
    const matchesSearch =
      !search.trim() ||
      s.fullName.toLowerCase().includes(search.toLowerCase()) ||
      (s.schoolName ?? '').toLowerCase().includes(search.toLowerCase()) ||
      (s.interests ?? []).some((i) => i.toLowerCase().includes(search.toLowerCase()));
    const matchesBatch = !batchFilter.trim() || (s.grade ?? '').toLowerCase().includes(batchFilter.toLowerCase());
    const matchesDept = !deptFilter.trim() || (s.department ?? '').toLowerCase().includes(deptFilter.toLowerCase());
    return matchesSearch && matchesBatch && matchesDept;
  });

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

  return (
    <AppLayout>
      <div className="space-y-6">
        <div>
          <div className="flex items-center gap-2 text-primary text-xs font-semibold uppercase tracking-wider">
            <Compass className="h-4 w-4" />
            Student Directory
          </div>
          <h1 className="text-2xl font-bold tracking-tight">Explore Students</h1>
          <p className="text-sm text-muted-foreground">
            Discover students by university, batch/year, department, section, and interests.
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <Input
            placeholder="Search name, university, interests..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <Input
            placeholder="Filter by batch/year (e.g. 3rd Year)..."
            value={batchFilter}
            onChange={(e) => setBatchFilter(e.target.value)}
          />
          <Input
            placeholder="Filter by department..."
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value)}
          />
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            icon={Users}
            title="No students found"
            description="Try adjusting your search or filters to discover peers."
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map((student) => (
              <Card key={student.uid}>
                <CardContent className="p-5 space-y-4">
                  <Link to={`/app/users/${student.uid}`} className="flex items-start gap-3 group">
                    <Avatar
                      src={student.photoURL}
                      name={student.fullName}
                      size="lg"
                      online={student.onlineStatusPreference}
                    />
                    <div className="min-w-0 flex-1">
                      <h2 className="truncate font-semibold group-hover:text-primary group-hover:underline">
                        {student.fullName}
                      </h2>
                      <p className="text-xs text-muted-foreground truncate">
                        {student.showSchool !== false ? student.schoolName || student.schoolId : 'University hidden'} ·{' '}
                        {student.grade}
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

                  {student.interests && student.interests.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {student.interests.slice(0, 4).map((tag) => (
                        <Badge key={tag} variant="secondary" className="text-[11px]">
                          {tag}
                        </Badge>
                      ))}
                    </div>
                  )}

                  <div className="flex items-center gap-2 pt-2 border-t border-border">
                    <Button size="sm" variant="outline" asChild className="flex-1">
                      <Link to={`/app/users/${student.uid}`}>View Profile</Link>
                    </Button>
                    <Button
                      size="sm"
                      className="flex-1"
                      onClick={() => navigate(`/app/messages?with=${student.uid}`)}
                    >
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
        )}
      </div>
    </AppLayout>
  );
}
