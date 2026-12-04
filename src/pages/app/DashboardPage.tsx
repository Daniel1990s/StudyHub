import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { collection, getCountFromServer, getDocs, limit, orderBy, query, where } from 'firebase/firestore';
import {
  Bell,
  BookOpen,
  Calendar,
  FolderKanban,
  Globe2,
  Megaphone,
  MessageSquare,
  Users,
  Video,
} from 'lucide-react';
import { AppLayout } from '@/components/layout/AppLayout';
import { useAuth } from '@/app/providers/AuthProvider';
import { requireDb } from '@/lib/firebase/config';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { PostFeedWidget } from '@/features/posts/PostFeedWidget';
import { formatDateTime } from '@/lib/utils/dates';
import type { Announcement, CalendarEvent, StudyGroup } from '@/types';

export function DashboardPage() {
  const { profile } = useAuth();

  const statsQuery = useQuery({
    queryKey: ['dashboard-stats', profile?.uid],
    enabled: Boolean(profile?.uid),
    queryFn: async () => {
      const db = requireDb();
      const [studentsSnap, projectsSnap, unreadNotifSnap, meetingsSnap] = await Promise.all([
        getCountFromServer(query(collection(db, 'users'), where('accountStatus', '==', 'approved'))),
        getCountFromServer(query(collection(db, 'projects'), where('status', '==', 'active'))),
        getCountFromServer(
          query(
            collection(db, 'notifications'),
            where('recipientId', '==', profile!.uid),
            where('read', '==', false)
          )
        ),
        getCountFromServer(query(collection(db, 'meetings'), where('status', 'in', ['scheduled', 'live']))),
      ]);
      return {
        connectedStudents: studentsSnap.data().count,
        activeProjects: projectsSnap.data().count,
        unreadNotifications: unreadNotifSnap.data().count,
        upcomingMeetings: meetingsSnap.data().count,
      };
    },
  });

  const announcementsQuery = useQuery({
    queryKey: ['dashboard-announcements'],
    queryFn: async () => {
      const db = requireDb();
      const snap = await getDocs(
        query(collection(db, 'announcements'), where('scope', '==', 'global'), orderBy('createdAt', 'desc'), limit(3))
      );
      return snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Announcement);
    },
  });

  const eventsQuery = useQuery({
    queryKey: ['dashboard-events', profile?.uid],
    enabled: Boolean(profile?.uid),
    queryFn: async () => {
      const db = requireDb();
      const snap = await getDocs(query(collection(db, 'events'), orderBy('startAt', 'asc'), limit(4)));
      return snap.docs.map((d) => ({ id: d.id, ...d.data() }) as CalendarEvent);
    },
  });

  const groupsQuery = useQuery({
    queryKey: ['dashboard-groups'],
    queryFn: async () => {
      const db = requireDb();
      const snap = await getDocs(query(collection(db, 'studyGroups'), where('visibility', '==', 'public'), limit(3)));
      return snap.docs.map((d) => ({ id: d.id, ...d.data() }) as StudyGroup);
    },
  });

  const stats = statsQuery.data;

  return (
    <AppLayout unreadNotifications={stats?.unreadNotifications ?? 0}>
      <div className="space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">
              Welcome back, {profile?.fullName?.split(' ')[0] || 'Student'}
            </h1>
            <p className="text-sm text-muted-foreground">
              {profile?.schoolName ? `${profile.schoolName} · ` : ''}
              {profile?.grade || 'StudyHub Workspace'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" asChild>
              <Link to="/app/groups">
                <Users className="h-4 w-4" />
                Study Groups
              </Link>
            </Button>
            <Button size="sm" asChild>
              <Link to="/app/projects">
                <FolderKanban className="h-4 w-4" />
                Projects
              </Link>
            </Button>
          </div>
        </div>

        {/* Real Firestore KPIs */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card>
            <CardHeader className="pb-2">
              <CardDescription className="flex items-center justify-between">
                <span>Connected Students</span>
                <Globe2 className="h-4 w-4 text-primary" />
              </CardDescription>
              <CardTitle className="text-2xl">{stats?.connectedStudents ?? 0}</CardTitle>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardDescription className="flex items-center justify-between">
                <span>Active Projects</span>
                <FolderKanban className="h-4 w-4 text-primary" />
              </CardDescription>
              <CardTitle className="text-2xl">{stats?.activeProjects ?? 0}</CardTitle>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardDescription className="flex items-center justify-between">
                <span>Unread Notifications</span>
                <Bell className="h-4 w-4 text-primary" />
              </CardDescription>
              <CardTitle className="text-2xl">{stats?.unreadNotifications ?? 0}</CardTitle>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardDescription className="flex items-center justify-between">
                <span>Upcoming Meetings</span>
                <Video className="h-4 w-4 text-primary" />
              </CardDescription>
              <CardTitle className="text-2xl">{stats?.upcomingMeetings ?? 0}</CardTitle>
            </CardHeader>
          </Card>
        </div>

        <div className="grid gap-6 lg:grid-cols-3">
          {/* Center Feed */}
          <div className="lg:col-span-2">
            <PostFeedWidget visibility="global" title="Global Community Activity" />
          </div>

          {/* Right Widgets */}
          <div className="space-y-5">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-sm">
                  <Megaphone className="h-4 w-4 text-primary" />
                  Announcements
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {(announcementsQuery.data ?? []).length === 0 ? (
                  <p className="text-xs text-muted-foreground">No announcements yet.</p>
                ) : (
                  (announcementsQuery.data ?? []).map((a) => (
                    <div key={a.id} className="rounded-lg border border-border p-3">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-semibold">{a.title}</p>
                        <Badge variant={a.priority === 'urgent' ? 'destructive' : 'secondary'} className="text-[10px]">
                          {a.priority}
                        </Badge>
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground line-clamp-2">{a.content}</p>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-sm">
                  <Calendar className="h-4 w-4 text-primary" />
                  Upcoming Events
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {(eventsQuery.data ?? []).length === 0 ? (
                  <p className="text-xs text-muted-foreground">No upcoming events scheduled.</p>
                ) : (
                  (eventsQuery.data ?? []).map((ev) => (
                    <div key={ev.id} className="flex items-start justify-between gap-2 text-xs">
                      <span className="font-medium">{ev.title}</span>
                      <span className="text-muted-foreground shrink-0">{formatDateTime(ev.startAt)}</span>
                    </div>
                  ))
                )}
                <Button variant="outline" size="sm" className="w-full mt-2" asChild>
                  <Link to="/app/calendar">Open Calendar</Link>
                </Button>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-sm">
                  <Users className="h-4 w-4 text-primary" />
                  Suggested Study Groups
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {(groupsQuery.data ?? []).length === 0 ? (
                  <p className="text-xs text-muted-foreground">No public study groups yet.</p>
                ) : (
                  (groupsQuery.data ?? []).map((g) => (
                    <div key={g.id} className="rounded-lg border border-border p-2.5">
                      <p className="text-xs font-semibold">{g.name}</p>
                      <p className="text-[11px] text-muted-foreground">{g.subject}</p>
                    </div>
                  ))
                )}
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <Button variant="outline" size="sm" asChild>
                    <Link to="/app/resources">
                      <BookOpen className="h-3.5 w-3.5" />
                      Resources
                    </Link>
                  </Button>
                  <Button variant="outline" size="sm" asChild>
                    <Link to="/app/messages">
                      <MessageSquare className="h-3.5 w-3.5" />
                      Messages
                    </Link>
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </AppLayout>
  );
}
