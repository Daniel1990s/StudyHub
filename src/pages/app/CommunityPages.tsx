import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Ban, Building2, Compass, Globe2, MessageSquare, Users } from 'lucide-react';
import { toast } from 'sonner';
import { AppLayout } from '@/components/layout/AppLayout';
import { useAuth } from '@/app/providers/AuthProvider';
import { PostFeedWidget } from '@/features/posts/PostFeedWidget';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Avatar } from '@/components/ui/avatar';
import { EmptyState } from '@/components/ui/empty-state';
import { blockUser, fetchApprovedStudents } from '@/services/communityService';
import { getFriendlyErrorMessage } from '@/lib/utils/errors';

export function GlobalCommunityPage() {
  return (
    <AppLayout>
      <div className="space-y-6">
        <div>
          <div className="flex items-center gap-2 text-primary text-xs font-semibold uppercase tracking-wider">
            <Globe2 className="h-4 w-4" />
            Cross-School Network
          </div>
          <h1 className="text-2xl font-bold tracking-tight">Global Community</h1>
          <p className="text-sm text-muted-foreground">
            Discuss ideas, ask academic questions, and collaborate with approved students across all schools.
          </p>
        </div>
        <PostFeedWidget visibility="global" title="Global Discussions" />
      </div>
    </AppLayout>
  );
}

export function MySchoolPage() {
  const { profile } = useAuth();
  return (
    <AppLayout>
      <div className="space-y-6">
        <div>
          <div className="flex items-center gap-2 text-primary text-xs font-semibold uppercase tracking-wider">
            <Building2 className="h-4 w-4" />
            School Community
          </div>
          <h1 className="text-2xl font-bold tracking-tight">{profile?.schoolName || 'My School'}</h1>
          <p className="text-sm text-muted-foreground">
            Posts, questions, and updates visible only to students and admins in your school.
          </p>
        </div>
        {profile?.schoolId ? (
          <PostFeedWidget visibility="school" schoolId={profile.schoolId} title="School Feed" />
        ) : (
          <EmptyState
            icon={Building2}
            title="No school assigned"
            description="Your profile does not have a school ID associated yet."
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
  const [gradeFilter, setGradeFilter] = useState('');
  const [skillFilter, setSkillFilter] = useState('');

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
    const matchesGrade = !gradeFilter.trim() || (s.grade ?? '').toLowerCase().includes(gradeFilter.toLowerCase());
    const matchesSkill =
      !skillFilter.trim() || (s.skills ?? []).some((sk) => sk.toLowerCase().includes(skillFilter.toLowerCase()));
    return matchesSearch && matchesGrade && matchesSkill;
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
            Discover students from your school and partner schools by interests, grade, and skills.
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <Input placeholder="Search name, school, interests..." value={search} onChange={(e) => setSearch(e.target.value)} />
          <Input placeholder="Filter by grade..." value={gradeFilter} onChange={(e) => setGradeFilter(e.target.value)} />
          <Input placeholder="Filter by skill..." value={skillFilter} onChange={(e) => setSkillFilter(e.target.value)} />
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
                  <div className="flex items-start gap-3">
                    <Avatar
                      src={student.photoURL}
                      name={student.fullName}
                      size="lg"
                      online={student.onlineStatusPreference}
                    />
                    <div className="min-w-0 flex-1">
                      <h2 className="truncate font-semibold">{student.fullName}</h2>
                      <p className="text-xs text-muted-foreground truncate">
                        {student.showSchool !== false ? student.schoolName || student.schoolId : 'School hidden'} ·{' '}
                        {student.grade}
                      </p>
                    </div>
                  </div>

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
                    <Button
                      size="sm"
                      variant="outline"
                      className="flex-1"
                      onClick={() => navigate(`/app/messages?with=${student.uid}`)}
                    >
                      <MessageSquare className="h-3.5 w-3.5" />
                      Message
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
