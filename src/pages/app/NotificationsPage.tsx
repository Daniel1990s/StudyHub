import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Bell, Check, CheckCheck, CheckSquare, GraduationCap, Loader2, Settings, Square, Trash2, UserPlus, X } from 'lucide-react';
import { toast } from 'sonner';
import { AppLayout } from '@/components/layout/AppLayout';
import { useAuth } from '@/app/providers/AuthProvider';
import { Avatar } from '@/components/ui/avatar';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/ui/empty-state';
import {
  clearAllNotifications,
  deleteNotification,
  fetchApprovedChatDirectory,
  markAllNotificationsRead,
  markNotificationRead,
  respondToChatRequest,
  subscribeToIncomingChatRequests,
  subscribeToNotifications,
} from '@/services/communicationService';
import { formatRelativeTime } from '@/lib/utils/dates';
import { getFriendlyErrorMessage } from '@/lib/utils/errors';
import type { AppNotification, ChatRequest, UserProfile } from '@/types';

export function NotificationsPage() {
  const { profile, role } = useAuth();
  const navigate = useNavigate();
  type NotifFilter = 'all' | 'unread' | 'chat_requests' | 'approvals' | 'messages' | 'tasks' | 'meetings';
  const [items, setItems] = useState<AppNotification[]>([]);
  const [incomingRequests, setIncomingRequests] = useState<ChatRequest[]>([]);
  const [respondingReqId, setRespondingReqId] = useState<string | null>(null);
  const [filter, setFilter] = useState<NotifFilter>('all');
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [contextMenuTab, setContextMenuTab] = useState<NotifFilter | null>(null);
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const suppressNextClickRef = useRef(false);
  const menuContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onMouseDown = (e: MouseEvent) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(e.target as Node)) {
        setContextMenuTab(null);
      }
    };
    document.addEventListener('mousedown', onMouseDown);
    return () => document.removeEventListener('mousedown', onMouseDown);
  }, []);

  useEffect(() => {
    if (!profile?.uid) return;
    const u1 = subscribeToNotifications(profile.uid, setItems);
    const u2 = subscribeToIncomingChatRequests(profile.uid, setIncomingRequests);
    return () => {
      u1();
      u2();
    };
  }, [profile?.uid]);

  const directoryQuery = useQuery({
    queryKey: ['chat-directory'],
    queryFn: fetchApprovedChatDirectory,
    enabled: Boolean(profile?.uid),
  });

  const usersMap = useMemo(() => {
    const map: Record<string, UserProfile> = {};
    for (const u of directoryQuery.data ?? []) {
      map[u.uid] = u;
    }
    return map;
  }, [directoryQuery.data]);

  const pendingChatRequests = useMemo(
    () => incomingRequests.filter((r) => r.status === 'pending'),
    [incomingRequests]
  );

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
    if (t === 'chat_request' || type === 'chat_request' || type === 'chat_request_canceled' || type === 'chat_request_declined') {
      return { route: '/app/messages?tab=requests', label: 'Chat Requests' };
    }
    if (type === 'chat_request_accepted' || t === 'conversation' || type === 'new_direct_message' || type === 'new_group_message') {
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
  const filteredItems = items.filter((n) => {
    if (filter === 'unread') return !n.read;
    if (filter === 'approvals') return n.targetType === 'admin_approvals' || n.type === 'new_registration' || n.type === 'registration_approved';
    if (filter === 'messages') return n.targetType === 'conversation' || n.type === 'new_direct_message' || n.type === 'new_group_message';
    if (filter === 'tasks') return n.targetType === 'project' || n.targetType === 'calendar' || n.type === 'deadline_reminder';
    if (filter === 'meetings') return n.targetType === 'meeting' || n.type === 'meeting_invitation' || n.type === 'new_meeting';
    return true;
  });

  return (
    <AppLayout unreadNotifications={unreadIds.length + pendingChatRequests.length}>
      <div className="mx-auto max-w-3xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Notifications</h1>
            <p className="text-sm text-muted-foreground">Stay updated on approvals, messages, tasks, and meetings.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {unreadIds.length > 0 && (
              <Button variant="outline" size="sm" onClick={() => void markAllNotificationsRead(unreadIds)}>
                <CheckCheck className="h-4 w-4" />
                Mark all read
              </Button>
            )}
            {items.length > 0 && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  if (!window.confirm('Clear all notifications?')) return;
                  void clearAllNotifications(items.map((n) => n.id))
                    .then(() => toast.success('Notifications cleared.'))
                    .catch((e) => toast.error(getFriendlyErrorMessage(e)));
                }}
              >
                <Trash2 className="h-4 w-4" />
                Clear all
              </Button>
            )}
            <Button variant="ghost" size="sm" asChild>
              <Link to="/app/settings">
                <Settings className="h-4 w-4" />
                Settings
              </Link>
            </Button>
          </div>
        </div>

        <div ref={menuContainerRef} className="relative flex flex-wrap gap-1.5">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'unread', label: `Unread (${unreadIds.length})` },
              { id: 'chat_requests', label: `Chat Requests (${pendingChatRequests.length})` },
              { id: 'approvals', label: 'Approvals' },
              { id: 'messages', label: 'Messages' },
              { id: 'tasks', label: 'Tasks & Deadlines' },
              { id: 'meetings', label: 'Meetings' },
            ] as const
          ).map((tab) => {
            const clearLongPress = () => {
              if (longPressTimerRef.current) {
                clearTimeout(longPressTimerRef.current);
                longPressTimerRef.current = null;
              }
            };
            const visibleForTab = items.filter((n) => {
              if (tab.id === 'unread') return !n.read;
              if (tab.id === 'approvals') return n.targetType === 'admin_approvals' || n.type === 'new_registration' || n.type === 'registration_approved';
              if (tab.id === 'messages') return n.targetType === 'conversation' || n.type === 'new_direct_message' || n.type === 'new_group_message';
              if (tab.id === 'tasks') return n.targetType === 'project' || n.targetType === 'calendar' || n.type === 'deadline_reminder';
              if (tab.id === 'meetings') return n.targetType === 'meeting' || n.type === 'meeting_invitation' || n.type === 'new_meeting';
              return true;
            });
            const unreadForTab = visibleForTab.filter((n) => !n.read).map((n) => n.id);
            const activeIdsForAction =
              selectedIds.size > 0
                ? visibleForTab.filter((n) => selectedIds.has(n.id)).map((n) => n.id)
                : visibleForTab.map((n) => n.id);
            const activeUnreadForAction =
              selectedIds.size > 0
                ? visibleForTab.filter((n) => selectedIds.has(n.id) && !n.read).map((n) => n.id)
                : unreadForTab;

            return (
              <div key={tab.id} className="relative">
                <Button
                  size="sm"
                  variant={filter === tab.id ? 'default' : 'outline'}
                  className="select-none"
                  title="Click to filter · Hold for selection actions"
                  onPointerDown={() => {
                    clearLongPress();
                    suppressNextClickRef.current = false;
                    longPressTimerRef.current = setTimeout(() => {
                      suppressNextClickRef.current = true;
                      setFilter(tab.id);
                      setContextMenuTab(tab.id);
                    }, 450);
                  }}
                  onPointerUp={clearLongPress}
                  onPointerLeave={clearLongPress}
                  onPointerCancel={clearLongPress}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    clearLongPress();
                    setFilter(tab.id);
                    setContextMenuTab(tab.id);
                  }}
                  onClick={() => {
                    if (suppressNextClickRef.current) {
                      suppressNextClickRef.current = false;
                      return;
                    }
                    setFilter(tab.id);
                    setSelectedIds(new Set());
                    setSelectionMode(false);
                    setContextMenuTab(null);
                  }}
                >
                  {tab.label}
                </Button>

                {contextMenuTab === tab.id && (
                  <div
                    role="menu"
                    className="absolute left-0 top-10 z-50 w-48 rounded-xl border border-border bg-popover p-1.5 text-popover-foreground shadow-xl space-y-0.5"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setSelectionMode(true);
                        setContextMenuTab(null);
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs hover:bg-purple-500/15 hover:text-purple-400 transition-colors"
                    >
                      <CheckSquare className="h-3.5 w-3.5 text-purple-400" />
                      Select
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setSelectionMode(true);
                        setSelectedIds(new Set(visibleForTab.map((n) => n.id)));
                        setContextMenuTab(null);
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs hover:bg-purple-500/15 hover:text-purple-400 transition-colors"
                    >
                      <CheckSquare className="h-3.5 w-3.5 text-purple-400" />
                      Select All ({visibleForTab.length})
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      disabled={activeUnreadForAction.length === 0}
                      onClick={() => {
                        setContextMenuTab(null);
                        void markAllNotificationsRead(activeUnreadForAction)
                          .then(() => {
                            toast.success(`Marked ${activeUnreadForAction.length} notification(s) as read.`);
                            setSelectedIds(new Set());
                            setSelectionMode(false);
                          })
                          .catch((e) => toast.error(getFriendlyErrorMessage(e)));
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs hover:bg-purple-500/15 hover:text-purple-400 disabled:opacity-40 transition-colors"
                    >
                      <CheckCheck className="h-3.5 w-3.5 text-purple-400" />
                      Mark as Read
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setSelectedIds(new Set());
                        setSelectionMode(false);
                        setContextMenuTab(null);
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs hover:bg-secondary transition-colors"
                    >
                      <Square className="h-3.5 w-3.5" />
                      Deselect
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      disabled={activeIdsForAction.length === 0}
                      onClick={() => {
                        setContextMenuTab(null);
                        if (!window.confirm(`Delete ${activeIdsForAction.length} notification(s)?`)) return;
                        void clearAllNotifications(activeIdsForAction)
                          .then(() => {
                            toast.success(`Deleted ${activeIdsForAction.length} notification(s).`);
                            setSelectedIds(new Set());
                            setSelectionMode(false);
                          })
                          .catch((e) => toast.error(getFriendlyErrorMessage(e)));
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs text-red-400 hover:bg-red-950/60 hover:text-red-300 disabled:opacity-40 transition-colors"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {selectionMode && filteredItems.length > 0 && (() => {
          const visibleIds = filteredItems.map((n) => n.id);
          const selectedVisibleIds = visibleIds.filter((id) => selectedIds.has(id));
          const selectedUnreadIds = filteredItems
            .filter((n) => selectedIds.has(n.id) && !n.read)
            .map((n) => n.id);

          return (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-purple-500/40 bg-purple-500/10 px-3 py-2 transition-all">
              <span className="text-xs font-medium text-purple-300">
                {selectedVisibleIds.length} selected
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 text-xs border-purple-500/40 text-purple-300 hover:bg-purple-500/20"
                  onClick={() => setSelectedIds(new Set(visibleIds))}
                >
                  Select All
                </Button>
                <Button
                  size="sm"
                  className="h-7 text-xs bg-purple-600 hover:bg-purple-700 text-white"
                  disabled={selectedUnreadIds.length === 0}
                  onClick={() =>
                    void markAllNotificationsRead(selectedUnreadIds)
                      .then(() => {
                        toast.success(`Marked ${selectedUnreadIds.length} notification(s) as read.`);
                        setSelectedIds(new Set());
                        setSelectionMode(false);
                      })
                      .catch((e) => toast.error(getFriendlyErrorMessage(e)))
                  }
                >
                  <CheckCheck className="h-3.5 w-3.5" />
                  Mark as Read
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 text-xs"
                  onClick={() => {
                    setSelectedIds(new Set());
                    setSelectionMode(false);
                  }}
                >
                  <X className="h-3.5 w-3.5" />
                  Deselect
                </Button>
                <Button
                  size="sm"
                  className="h-7 text-xs bg-red-900 hover:bg-red-800 text-red-100"
                  disabled={selectedVisibleIds.length === 0}
                  onClick={() => {
                    if (!window.confirm(`Delete ${selectedVisibleIds.length} selected notification(s)?`)) return;
                    void clearAllNotifications(selectedVisibleIds)
                      .then(() => {
                        toast.success(`Deleted ${selectedVisibleIds.length} notification(s).`);
                        setSelectedIds(new Set());
                        setSelectionMode(false);
                      })
                      .catch((e) => toast.error(getFriendlyErrorMessage(e)));
                  }}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete
                </Button>
              </div>
            </div>
          );
        })()}

        {(filter === 'chat_requests' ||
          ((filter === 'all' || filter === 'messages') && pendingChatRequests.length > 0)) && (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <UserPlus className="h-4 w-4 text-primary" />
                <h2 className="text-sm font-semibold">Incoming Chat Requests</h2>
                <Badge variant={pendingChatRequests.length > 0 ? 'warning' : 'outline'}>
                  {pendingChatRequests.length}
                </Badge>
              </div>
              <Button variant="ghost" size="sm" className="text-xs" asChild>
                <Link to="/app/messages?tab=requests">Manage in Messages</Link>
              </Button>
            </div>

            {pendingChatRequests.length === 0 ? (
              <EmptyState
                icon={UserPlus}
                title="No incoming chat requests"
                description="When someone requests to chat with you, it will appear here."
              />
            ) : (
              <div className="space-y-2.5">
                {pendingChatRequests.map((req) => {
                  const sender = usersMap[req.fromUid];
                  const academicParts = [
                    req.fromSchoolName || sender?.schoolName,
                    req.fromGrade || sender?.grade,
                    req.fromDepartment || sender?.department,
                  ].filter(Boolean);
                  const isBusy = respondingReqId === req.id;

                  return (
                    <Card key={req.id} className="border-primary/40 bg-primary/5">
                      <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex items-start gap-3 min-w-0">
                          <Link to={`/app/users/${req.fromUid}`} className="shrink-0">
                            <Avatar src={req.fromPhotoURL || sender?.photoURL} name={req.fromName} size="md" />
                          </Link>
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <Link
                                to={`/app/users/${req.fromUid}`}
                                className="font-semibold text-sm hover:underline truncate"
                              >
                                {req.fromName}
                              </Link>
                              <Badge variant="warning" className="text-[10px]">
                                Pending
                              </Badge>
                            </div>
                            {academicParts.length > 0 && (
                              <p className="flex items-center gap-1 text-xs text-muted-foreground">
                                <GraduationCap className="h-3.5 w-3.5 shrink-0" />
                                <span className="truncate">{academicParts.join(' · ')}</span>
                              </p>
                            )}
                            <p className="text-xs text-muted-foreground">
                              Requested {formatRelativeTime(req.createdAt)}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <Button
                            size="sm"
                            disabled={isBusy}
                            onClick={() => {
                              if (!profile) return;
                              setRespondingReqId(req.id);
                              void respondToChatRequest(req, 'accepted', profile)
                                .then((convId) => {
                                  toast.success(`Chat request from ${req.fromName} accepted.`);
                                  if (convId) navigate(`/app/messages?with=${req.fromUid}`);
                                })
                                .catch((e) => toast.error(getFriendlyErrorMessage(e)))
                                .finally(() => setRespondingReqId(null));
                            }}
                          >
                            {isBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                            Accept
                          </Button>
                          <Button
                            size="sm"
                            variant="destructive"
                            disabled={isBusy}
                            onClick={() => {
                              if (!profile) return;
                              setRespondingReqId(req.id);
                              void respondToChatRequest(req, 'declined', profile)
                                .then(() => toast.info(`Declined chat request from ${req.fromName}.`))
                                .catch((e) => toast.error(getFriendlyErrorMessage(e)))
                                .finally(() => setRespondingReqId(null));
                            }}
                          >
                            {isBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <X className="h-4 w-4" />}
                            Decline
                          </Button>
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {filter !== 'chat_requests' && (filteredItems.length === 0 ? (
          <EmptyState
            icon={Bell}
            title="You are all caught up"
            description="New activity notifications will appear here in real time."
          />
        ) : (
          <div className="space-y-2.5">
            {filteredItems.map((n) => {
              const target = getNotificationTarget(n);
              const isSelected = selectedIds.has(n.id);
              const toggleSelection = () => {
                setSelectedIds((prev) => {
                  const next = new Set(prev);
                  if (next.has(n.id)) next.delete(n.id);
                  else next.add(n.id);
                  return next;
                });
              };
              return (
                <Card
                  key={n.id}
                  onClick={() => (selectionMode ? toggleSelection() : handleOpenNotification(n))}
                  className={`cursor-pointer transition-all hover:bg-secondary/40 ${
                    isSelected
                      ? 'border-purple-500 bg-purple-500/15 ring-1 ring-purple-500'
                      : n.read
                        ? 'opacity-75'
                        : 'border-primary/50 bg-primary/10'
                  }`}
                >
                  <CardContent className="flex items-start justify-between gap-4 p-4">
                    <div className="flex items-start gap-3 min-w-0">
                      {selectionMode && (
                        <input
                          type="checkbox"
                          aria-label={`Select ${n.title}`}
                          checked={isSelected}
                          onClick={(e) => e.stopPropagation()}
                          onChange={toggleSelection}
                          className="mt-1 shrink-0 accent-purple-500"
                        />
                      )}
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          {!n.read && <span className="h-2 w-2 rounded-full bg-primary shrink-0" />}
                          <span className="font-semibold text-sm">{n.title}</span>
                          <Badge variant="outline" className="text-[10px]">
                            {target.label}
                          </Badge>
                          {!n.read && <Badge>New</Badge>}
                        </div>
                        <p className="text-sm text-muted-foreground">{n.body}</p>
                        <p className="text-xs text-muted-foreground">{formatRelativeTime(n.createdAt)}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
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
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label="Delete notification"
                        onClick={(e) => {
                          e.stopPropagation();
                          void deleteNotification(n.id).catch((err) => toast.error(getFriendlyErrorMessage(err)));
                        }}
                      >
                        <Trash2 className="h-4 w-4 text-muted-foreground hover:text-destructive" />
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        ))}
      </div>
    </AppLayout>
  );
}
