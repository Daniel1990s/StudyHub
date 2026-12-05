import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, CheckCheck } from 'lucide-react';
import { AppLayout } from '@/components/layout/AppLayout';
import { useAuth } from '@/app/providers/AuthProvider';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/ui/empty-state';
import {
  markAllNotificationsRead,
  markNotificationRead,
  subscribeToNotifications,
} from '@/services/communicationService';
import { formatRelativeTime } from '@/lib/utils/dates';
import type { AppNotification } from '@/types';

export function NotificationsPage() {
  const { profile, role } = useAuth();
  const navigate = useNavigate();
  const [items, setItems] = useState<AppNotification[]>([]);

  useEffect(() => {
    if (!profile?.uid) return;
    return subscribeToNotifications(profile.uid, setItems);
  }, [profile?.uid]);

  const getNotificationTarget = (n: AppNotification): { route: string; label: string } => {
    const t = n.targetType;
    const type = n.type;
    if (t === 'meeting' || type === 'meeting_invitation' || type === 'new_meeting') {
      return { route: '/app/meetings', label: 'Meetings' };
    }
    if (t === 'resource' || type === 'new_resource') {
      return { route: '/app/resources', label: 'Resources' };
    }
    if (t === 'announcement' || t === 'poll' || type === 'new_announcement' || type === 'new_poll') {
      return { route: '/app/announcements', label: 'Announcements & Polls' };
    }
    if (t === 'event' || type === 'deadline_reminder' || type === 'new_event') {
      return { route: '/app/calendar', label: 'Calendar' };
    }
    if (t === 'project' || type === 'project_invitation' || type === 'new_project') {
      return { route: '/app/projects', label: 'Projects' };
    }
    if (t === 'study_group' || type === 'study_group_invite' || type === 'new_study_group') {
      return { route: '/app/groups', label: 'Study Groups' };
    }
    if (t === 'conversation' || type === 'new_direct_message' || type === 'new_group_message') {
      return { route: '/app/messages', label: 'Messages' };
    }
    if (t === 'admin_approvals' || t === 'registration' || type === 'new_registration' || type === 'registration_request') {
      return {
        route: role === 'super_admin' ? '/app/admin/super?tab=approvals' : '/app/admin/school',
        label: 'Approvals',
      };
    }
    if (t === 'post') {
      return { route: '/app', label: 'Home' };
    }
    return { route: '/app', label: 'Home' };
  };

  const handleOpenNotification = (n: AppNotification) => {
    if (!n.read) {
      void markNotificationRead(n.id);
    }
    const { route } = getNotificationTarget(n);
    navigate(route);
  };

  const unreadIds = items.filter((n) => !n.read).map((n) => n.id);

  return (
    <AppLayout unreadNotifications={unreadIds.length}>
      <div className="mx-auto max-w-3xl space-y-6">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Notifications</h1>
            <p className="text-sm text-muted-foreground">Stay updated on approvals, messages, tasks, and meetings.</p>
          </div>
          {unreadIds.length > 0 && (
            <Button variant="outline" size="sm" onClick={() => void markAllNotificationsRead(unreadIds)}>
              <CheckCheck className="h-4 w-4" />
              Mark all read
            </Button>
          )}
        </div>

        {items.length === 0 ? (
          <EmptyState
            icon={Bell}
            title="You are all caught up"
            description="New activity notifications will appear here in real time."
          />
        ) : (
          <div className="space-y-2.5">
            {items.map((n) => {
              const target = getNotificationTarget(n);
              return (
                <Card
                  key={n.id}
                  onClick={() => handleOpenNotification(n)}
                  className={`cursor-pointer transition-colors hover:bg-secondary/40 ${
                    n.read ? 'opacity-75' : 'border-primary/40'
                  }`}
                >
                  <CardContent className="flex items-start justify-between gap-4 p-4">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-sm">{n.title}</span>
                        <Badge variant="outline" className="text-[10px]">
                          {target.label}
                        </Badge>
                        {!n.read && <Badge>New</Badge>}
                      </div>
                      <p className="text-sm text-muted-foreground">{n.body}</p>
                      <p className="text-xs text-muted-foreground">{formatRelativeTime(n.createdAt)}</p>
                    </div>
                    {!n.read && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={(e) => {
                          e.stopPropagation();
                          void markNotificationRead(n.id);
                        }}
                      >
                        Mark read
                      </Button>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </div>
    </AppLayout>
  );
}
