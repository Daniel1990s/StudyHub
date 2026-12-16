import { Link } from 'react-router-dom';
import {
  Bell,
  BookOpen,
  Building2,
  Calendar,
  Compass,
  FolderKanban,
  Globe2,
  Home,
  Megaphone,
  Users,
} from 'lucide-react';
import { AppLayout } from '@/components/layout/AppLayout';
import { useAuth } from '@/app/providers/AuthProvider';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { PostFeedWidget } from '@/features/posts/PostFeedWidget';

const COMMUNITY_SECTIONS = [
  {
    title: 'Explore',
    description: 'Discover classmates, projects, and resources',
    to: '/app/explore',
    icon: Compass,
  },
  {
    title: 'Global Community',
    description: 'Latest & Popular posts across all universities',
    to: '/app/global',
    icon: Globe2,
  },
  {
    title: 'My University',
    description: 'Campus feed, projects, and university updates',
    to: '/app/school',
    icon: Building2,
  },
  {
    title: 'Study Groups',
    description: 'Join or create collaborative study groups',
    to: '/app/groups',
    icon: Users,
  },
  {
    title: 'Projects',
    description: 'Manage team projects and tasks',
    to: '/app/projects',
    icon: FolderKanban,
  },
  {
    title: 'Resources',
    description: 'Browse and share notes, slides, and PDFs',
    to: '/app/resources',
    icon: BookOpen,
  },
  {
    title: 'Calendar',
    description: 'View deadlines, schedules, and events',
    to: '/app/calendar',
    icon: Calendar,
  },
  {
    title: 'Announcements',
    description: 'University notices and active polls',
    to: '/app/announcements',
    icon: Megaphone,
  },
  {
    title: 'Notifications',
    description: 'All alerts, approvals, and activity updates',
    to: '/app/notifications',
    icon: Bell,
  },
  {
    title: 'Home Overview',
    description: 'Return to your customizable home layout',
    to: '/app',
    icon: Home,
  },
];

export function CommunityHubPage() {
  const { profile } = useAuth();

  return (
    <AppLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Community & Academics</h1>
          <p className="text-sm text-muted-foreground">
            Access Explore, {profile?.schoolName || 'your university'}, Study Groups, Projects, Resources, and Calendar.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {COMMUNITY_SECTIONS.map((item) => {
            const Icon = item.icon;
            return (
              <Link key={item.to} to={item.to} className="group">
                <Card className="h-full transition-all group-hover:border-primary/50 group-hover:shadow-sm">
                  <CardHeader className="p-4 pb-2">
                    <div className="mb-2 flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                      <Icon className="h-4 w-4" />
                    </div>
                    <CardTitle className="text-sm">{item.title}</CardTitle>
                  </CardHeader>
                  <CardContent className="px-4 pb-4 pt-0">
                    <CardDescription className="text-xs line-clamp-2">{item.description}</CardDescription>
                  </CardContent>
                </Card>
              </Link>
            );
          })}
        </div>

        <PostFeedWidget visibility="global" title="Global Community Feed" />
      </div>
    </AppLayout>
  );
}
