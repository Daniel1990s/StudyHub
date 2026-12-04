import { useEffect, useState } from 'react';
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
  const { profile } = useAuth();
  const [items, setItems] = useState<AppNotification[]>([]);

  useEffect(() => {
    if (!profile?.uid) return;
    return subscribeToNotifications(profile.uid, setItems);
  }, [profile?.uid]);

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
            {items.map((n) => (
              <Card key={n.id} className={n.read ? 'opacity-75' : 'border-primary/40'}>
                <CardContent className="flex items-start justify-between gap-4 p-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-sm">{n.title}</span>
                      {!n.read && <Badge>New</Badge>}
                    </div>
                    <p className="text-sm text-muted-foreground">{n.body}</p>
                    <p className="text-xs text-muted-foreground">{formatRelativeTime(n.createdAt)}</p>
                  </div>
                  {!n.read && (
                    <Button size="sm" variant="ghost" onClick={() => void markNotificationRead(n.id)}>
                      Mark read
                    </Button>
                  )}
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>
    </AppLayout>
  );
}
