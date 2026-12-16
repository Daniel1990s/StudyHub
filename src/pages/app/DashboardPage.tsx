import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { collection, getCountFromServer, query, where } from 'firebase/firestore';
import {
  BarChart3,
  Bell,
  BookOpen,
  Calendar,
  Check,
  FolderKanban,
  Globe2,
  Megaphone,
  MessageSquare,
  Users,
  Video,
} from 'lucide-react';
import { toast } from 'sonner';
import { AppLayout } from '@/components/layout/AppLayout';
import { useAuth } from '@/app/providers/AuthProvider';
import { requireDb } from '@/lib/firebase/config';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { PostFeedWidget } from '@/features/posts/PostFeedWidget';
import { fetchAnnouncements, fetchCalendarEvents, fetchMyPollVotes, fetchPolls, voteInPoll } from '@/services/productivityService';
import { fetchPlatformSettings } from '@/services/adminService';
import { useThemeStore } from '@/stores/themeStore';
import { RecentChatsWidget } from '@/components/mobile/RecentChatsWidget';
import { formatDateTime, toDate } from '@/lib/utils/dates';
import { getFriendlyErrorMessage } from '@/lib/utils/errors';

export function DashboardPage() {
  const { profile, role } = useAuth();
  const qc = useQueryClient();
  const storeLayout = useThemeStore((s) => s.homeLayout);
  const homeLayout = profile?.homeLayout ?? storeLayout;

  const settingsQuery = useQuery({
    queryKey: ['platform-settings'],
    queryFn: fetchPlatformSettings,
  });

  const statsQuery = useQuery({
    queryKey: ['dashboard-stats', profile?.uid, role],
    enabled: Boolean(profile?.uid),
    queryFn: async () => {
      const db = requireDb();
      const projectsQuery =
        role === 'super_admin'
          ? query(collection(db, 'projects'), where('status', '==', 'active'))
          : query(collection(db, 'projects'), where('visibility', '==', 'global'), where('status', '==', 'active'));
      const meetingsQuery =
        role === 'super_admin'
          ? query(collection(db, 'meetings'), where('status', 'in', ['scheduled', 'live']))
          : query(collection(db, 'meetings'), where('scope', '==', 'global'), where('status', 'in', ['scheduled', 'live']));

      const [studentsRes, projectsRes, unreadNotifRes, meetingsRes] = await Promise.allSettled([
        getCountFromServer(query(collection(db, 'users'), where('accountStatus', '==', 'approved'))),
        getCountFromServer(projectsQuery),
        getCountFromServer(
          query(
            collection(db, 'notifications'),
            where('recipientId', '==', profile!.uid),
            where('read', '==', false)
          )
        ),
        getCountFromServer(meetingsQuery),
      ]);
      return {
        connectedStudents: studentsRes.status === 'fulfilled' ? studentsRes.value.data().count : 0,
        activeProjects: projectsRes.status === 'fulfilled' ? projectsRes.value.data().count : 0,
        unreadNotifications: unreadNotifRes.status === 'fulfilled' ? unreadNotifRes.value.data().count : 0,
        upcomingMeetings: meetingsRes.status === 'fulfilled' ? meetingsRes.value.data().count : 0,
      };
    },
  });

  const announcementsQuery = useQuery({
    queryKey: ['dashboard-announcements', profile?.schoolId],
    queryFn: () => fetchAnnouncements(profile?.schoolId),
  });

  const pollsQuery = useQuery({
    queryKey: ['dashboard-polls', profile?.schoolId],
    queryFn: () => fetchPolls(profile?.schoolId),
  });

  const visiblePollIds = (pollsQuery.data ?? []).slice(0, 2).map((p) => p.id);
  const myPollVotesQuery = useQuery({
    queryKey: ['dashboard-poll-votes', profile?.uid, visiblePollIds.join(',')],
    enabled: Boolean(profile?.uid) && visiblePollIds.length > 0,
    queryFn: () => fetchMyPollVotes(visiblePollIds, profile!.uid),
  });

  const eventsQuery = useQuery({
    queryKey: ['dashboard-events', profile?.schoolId, profile?.uid],
    enabled: Boolean(profile?.uid),
    queryFn: () => fetchCalendarEvents(profile?.schoolId, profile?.uid),
  });

  const stats = statsQuery.data;
  const upcomingEvents = (eventsQuery.data ?? [])
    .filter((ev) => {
      const d = toDate(ev.startAt);
      return d ? d.getTime() >= Date.now() - 3_600_000 : false;
    })
    .slice(0, 4);

  const soonEvent = upcomingEvents.find((ev) => {
    const d = toDate(ev.startAt);
    return d ? d.getTime() - Date.now() <= 24 * 3_600_000 : false;
  });

  const globalEnabled = settingsQuery.data?.featureFlags?.globalCommunity !== false;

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
              {profile?.department ? ` · ${profile.department}` : ''}
              {profile?.section ? ` · ${profile.section}` : ''}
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

        {homeLayout === 'chats_first' && (
          <RecentChatsWidget limitCount={12} showContacts title="Chats First — Recent Conversations" />
        )}

        {homeLayout === 'hybrid' && (
          <RecentChatsWidget limitCount={5} showContacts title="Recent Chats" />
        )}

        {soonEvent && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl border border-primary/30 bg-primary/10 px-4 py-3 text-sm">
            <div className="flex items-center gap-2.5">
              <Calendar className="h-4 w-4 text-primary shrink-0" />
              <span>
                <strong>Upcoming Event:</strong> {soonEvent.title} ({formatDateTime(soonEvent.startAt)})
              </span>
            </div>
            <Button size="sm" variant="outline" asChild>
              <Link to="/app/calendar">View Calendar</Link>
            </Button>
          </div>
        )}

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
            {!globalEnabled && role !== 'super_admin' ? (
              <Card>
                <CardContent className="p-6 text-sm text-muted-foreground">
                  The Global Community feed is currently disabled by the platform administrator.
                </CardContent>
              </Card>
            ) : (
              <PostFeedWidget visibility="global" title="Global Community Activity" />
            )}
          </div>

          {/* Right Widgets: Announcements, Polls, Upcoming Events */}
          <div className="space-y-5">
            <Card>
              <CardHeader className="pb-3 flex flex-row items-center justify-between">
                <CardTitle className="flex items-center gap-2 text-sm">
                  <Megaphone className="h-4 w-4 text-primary" />
                  Announcements
                </CardTitle>
                <Link to="/app/announcements" className="text-xs text-primary hover:underline">
                  See all
                </Link>
              </CardHeader>
              <CardContent className="space-y-3">
                {(announcementsQuery.data ?? []).length === 0 ? (
                  <p className="text-xs text-muted-foreground">No announcements yet.</p>
                ) : (
                  (announcementsQuery.data ?? []).slice(0, 3).map((a) => (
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
              <CardHeader className="pb-3 flex flex-row items-center justify-between">
                <CardTitle className="flex items-center gap-2 text-sm">
                  <BarChart3 className="h-4 w-4 text-primary" />
                  Active Polls
                </CardTitle>
                <Link to="/app/announcements" className="text-xs text-primary hover:underline">
                  All polls
                </Link>
              </CardHeader>
              <CardContent className="space-y-3">
                {(pollsQuery.data ?? []).length === 0 ? (
                  <p className="text-xs text-muted-foreground">No active polls.</p>
                ) : (
                  (pollsQuery.data ?? []).slice(0, 2).map((poll) => {
                    const myVotes = myPollVotesQuery.data?.[poll.id] ?? [];
                    const hasVoted = myVotes.length > 0;
                    return (
                    <div key={poll.id} className="rounded-lg border border-border p-3 space-y-2">
                      <p className="text-xs font-semibold">{poll.title}</p>
                      <div className="space-y-1.5">
                        {poll.options.map((opt) => {
                          const pct =
                            poll.totalVotes > 0 ? Math.round(((opt.votesCount ?? 0) / poll.totalVotes) * 100) : 0;
                          const isChosen = myVotes.includes(opt.id);
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              disabled={hasVoted || poll.closed}
                              onClick={() => {
                                if (!profile) return;
                                void voteInPoll(poll.id, profile.uid, [opt.id])
                                  .then(() => {
                                    toast.success('Vote recorded!');
                                    void qc.invalidateQueries({ queryKey: ['dashboard-polls'] });
                                    void qc.invalidateQueries({ queryKey: ['dashboard-poll-votes'] });
                                    void qc.invalidateQueries({ queryKey: ['polls'] });
                                    void qc.invalidateQueries({ queryKey: ['poll-votes'] });
                                  })
                                  .catch((e) => toast.error(getFriendlyErrorMessage(e)));
                              }}
                              className={`relative w-full overflow-hidden rounded-md border px-2.5 py-1.5 text-left text-[11px] transition-colors ${
                                isChosen
                                  ? 'border-primary font-medium'
                                  : 'border-border hover:bg-secondary/60'
                              } ${hasVoted || poll.closed ? 'cursor-default' : ''}`}
                            >
                              {pct > 0 && (
                                <div
                                  className={`pointer-events-none absolute inset-y-0 left-0 transition-all duration-300 ${
                                    isChosen ? 'bg-primary/25' : 'bg-primary/15'
                                  }`}
                                  style={{ width: `${pct}%` }}
                                />
                              )}
                              <div className="relative z-10 flex items-center justify-between gap-2">
                                <span className="inline-flex items-center gap-1.5 truncate">
                                  {isChosen && <Check className="h-3 w-3 shrink-0 text-primary" />}
                                  <span className="truncate">{opt.label}</span>
                                </span>
                                <span className={isChosen ? 'font-semibold text-primary' : 'text-muted-foreground'}>
                                  {pct}%
                                </span>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                  })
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
                {upcomingEvents.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No upcoming events scheduled.</p>
                ) : (
                  upcomingEvents.map((ev) => (
                    <div key={ev.id} className="flex items-start justify-between gap-2 text-xs">
                      <span className="font-medium">{ev.title}</span>
                      <span className="text-muted-foreground shrink-0">{formatDateTime(ev.startAt)}</span>
                    </div>
                  ))
                )}
                <div className="grid grid-cols-3 gap-2 pt-2">
                  <Button variant="outline" size="sm" asChild>
                    <Link to="/app/calendar">Calendar</Link>
                  </Button>
                  <Button variant="outline" size="sm" asChild>
                    <Link to="/app/resources">
                      <BookOpen className="h-3.5 w-3.5" />
                      Docs
                    </Link>
                  </Button>
                  <Button variant="outline" size="sm" asChild>
                    <Link to="/app/messages">
                      <MessageSquare className="h-3.5 w-3.5" />
                      Chat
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
