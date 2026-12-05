import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { collection, doc, onSnapshot, query, where, writeBatch } from 'firebase/firestore';
import { GraduationCap, LogOut, Menu, Search, X } from 'lucide-react';
import { toast } from 'sonner';
import { ADMIN_NAV_ITEMS, MAIN_NAV_ITEMS, MOBILE_BOTTOM_NAV, type NavBadgeKey } from '@/constants/navigation';
import { useAuth } from '@/app/providers/AuthProvider';
import { db, isFirebaseConfigured } from '@/lib/firebase/config';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { ThemeToggle } from '@/components/common/theme-toggle';
import { Badge } from '@/components/ui/badge';
import { ROLE_LABELS } from '@/constants/roles';
import { cn } from '@/lib/utils/cn';

export function AppLayout({
  children,
  unreadNotifications = 0,
  unreadMessages = 0,
}: {
  children: ReactNode;
  unreadNotifications?: number;
  unreadMessages?: number;
}) {
  const { profile, role, logout } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [pendingCount, setPendingCount] = useState(0);
  const [liveUnreadNotifs, setLiveUnreadNotifs] = useState(0);
  const [liveUnreadMessages, setLiveUnreadMessages] = useState(0);
  const [categoryCounts, setCategoryCounts] = useState<Record<string, number>>({});
  const [unreadNotifDocs, setUnreadNotifDocs] = useState<Array<{ id: string; category: string }>>([]);
  const prevPendingRef = useRef<number | null>(null);
  const navigate = useNavigate();
  const location = useLocation();

  const resolveNotifCategory = (type?: string, targetType?: string): string => {
    if (targetType === 'meeting' || type === 'meeting_invitation' || type === 'new_meeting') return 'meetings';
    if (targetType === 'resource' || type === 'new_resource') return 'resources';
    if (targetType === 'announcement' || targetType === 'poll' || type === 'new_announcement' || type === 'new_poll') {
      return 'announcements';
    }
    if (targetType === 'event' || type === 'deadline_reminder' || type === 'new_event') return 'calendar';
    if (targetType === 'project' || type === 'project_invitation' || type === 'new_project') return 'projects';
    if (targetType === 'study_group' || type === 'study_group_invite' || type === 'new_study_group') return 'groups';
    return 'notifications';
  };

  useEffect(() => {
    if (!isFirebaseConfigured || !db || !profile?.uid) return;
    const unsubNotifs = onSnapshot(
      query(collection(db, 'notifications'), where('recipientId', '==', profile.uid), where('read', '==', false)),
      (snap) => {
        setLiveUnreadNotifs(snap.size);
        const counts: Record<string, number> = {};
        const docsList: Array<{ id: string; category: string }> = [];
        for (const d of snap.docs) {
          const data = d.data() as { type?: string; targetType?: string };
          const cat = resolveNotifCategory(data.type, data.targetType);
          counts[cat] = (counts[cat] ?? 0) + 1;
          docsList.push({ id: d.id, category: cat });
        }
        setCategoryCounts(counts);
        setUnreadNotifDocs(docsList);
      },
      () => null
    );
    const unsubMsgs = onSnapshot(
      query(collection(db, 'conversations'), where('participantIds', 'array-contains', profile.uid)),
      (snap) => {
        const total = snap.docs.reduce((sum, d) => {
          const unreadCounts = d.data()?.unreadCounts as Record<string, number> | undefined;
          return sum + (unreadCounts?.[profile.uid] ?? 0);
        }, 0);
        setLiveUnreadMessages(total);
      },
      () => null
    );
    return () => {
      unsubNotifs();
      unsubMsgs();
    };
  }, [profile?.uid]);

  // Clear category notification dots when the user visits the corresponding page
  useEffect(() => {
    if (!isFirebaseConfigured || !db || unreadNotifDocs.length === 0) return;
    const pathToCategory: Record<string, string> = {
      '/app/meetings': 'meetings',
      '/app/resources': 'resources',
      '/app/announcements': 'announcements',
      '/app/calendar': 'calendar',
      '/app/projects': 'projects',
      '/app/groups': 'groups',
    };
    const matchedCategory = Object.entries(pathToCategory).find(([prefix]) =>
      location.pathname.startsWith(prefix)
    )?.[1];
    if (!matchedCategory) return;

    const toMark = unreadNotifDocs.filter((item) => item.category === matchedCategory);
    if (toMark.length === 0) return;

    const batch = writeBatch(db);
    for (const item of toMark.slice(0, 100)) {
      batch.update(doc(db, 'notifications', item.id), { read: true });
    }
    void batch.commit().catch(() => null);
  }, [location.pathname, unreadNotifDocs]);

  useEffect(() => {
    if (!isFirebaseConfigured || !db || (role !== 'super_admin' && role !== 'school_admin')) {
      setPendingCount(0);
      return;
    }
    const q =
      role === 'school_admin' && profile?.schoolId
        ? query(
            collection(db, 'registrationRequests'),
            where('schoolId', '==', profile.schoolId),
            where('status', '==', 'pending')
          )
        : query(collection(db, 'registrationRequests'), where('status', '==', 'pending'));

    const unsub = onSnapshot(
      q,
      (snap) => {
        const verifiedPending = snap.docs.filter((d) => d.data()?.emailVerified !== false).length;
        if (prevPendingRef.current !== null && verifiedPending > prevPendingRef.current) {
          toast.info('New student registration request waiting for approval!');
        }
        prevPendingRef.current = verifiedPending;
        setPendingCount(verifiedPending);
      },
      () => null
    );
    return () => unsub();
  }, [role, profile?.schoolId]);

  const effectiveUnreadNotifs = unreadNotifications || liveUnreadNotifs;
  const effectiveUnreadMessages = unreadMessages || liveUnreadMessages;
  const hasTopLevelNotification = effectiveUnreadNotifs > 0 || effectiveUnreadMessages > 0 || pendingCount > 0;

  const visibleAdminItems = ADMIN_NAV_ITEMS.filter((item) => !item.roles || item.roles.includes(role));

  const handleQuickSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    navigate(`/app/search?q=${encodeURIComponent(searchQuery.trim())}`);
    setSidebarOpen(false);
  };

  const getBadgeCount = (badgeKey?: NavBadgeKey) => {
    if (!badgeKey) return 0;
    if (badgeKey === 'notifications') return effectiveUnreadNotifs;
    if (badgeKey === 'messages') return effectiveUnreadMessages;
    return categoryCounts[badgeKey] ?? 0;
  };

  const renderBadge = (badgeKey?: NavBadgeKey) => {
    const count = getBadgeCount(badgeKey);
    if (!count) return null;
    if (badgeKey === 'notifications' || badgeKey === 'messages') {
      return (
        <span className="ml-auto inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-destructive px-1.5 text-[11px] font-semibold text-destructive-foreground">
          {count > 99 ? '99+' : count}
        </span>
      );
    }
    return (
      <span className="ml-auto inline-flex items-center gap-1 rounded-full bg-destructive px-1.5 py-0.5 text-[10px] font-semibold text-destructive-foreground">
        <span className="h-1.5 w-1.5 rounded-full bg-white" />
        {count > 99 ? '99+' : count}
      </span>
    );
  };

  const navContent = (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center justify-between border-b border-border px-4">
        <Link to="/app" className="flex items-center gap-2.5 font-semibold" onClick={() => setSidebarOpen(false)}>
          <span className="relative flex h-8 w-8 items-center justify-center rounded-lg brand-gradient text-white">
            <GraduationCap className="h-4 w-4" />
            {hasTopLevelNotification && (
              <span
                className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-destructive ring-2 ring-card"
                aria-label="New notifications"
              />
            )}
          </span>
          <span className="text-base font-bold tracking-tight">StudyHub</span>
        </Link>
        <Button
          variant="ghost"
          size="icon"
          className="lg:hidden"
          aria-label="Close navigation"
          onClick={() => setSidebarOpen(false)}
        >
          <X className="h-4 w-4" />
        </Button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1" aria-label="Workspace navigation">
        {MAIN_NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/app'}
              onClick={() => setSidebarOpen(false)}
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                  isActive
                    ? 'bg-primary/10 text-primary'
                    : 'text-muted-foreground hover:bg-secondary hover:text-foreground'
                )
              }
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="truncate">{item.label}</span>
              {renderBadge(item.badgeKey)}
            </NavLink>
          );
        })}

        {visibleAdminItems.length > 0 && (
          <div className="pt-4 mt-4 border-t border-border space-y-1">
            <p className="px-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Administration</p>
            {visibleAdminItems.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  onClick={() => setSidebarOpen(false)}
                  className={({ isActive }) =>
                    cn(
                      'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                      isActive
                        ? 'bg-primary/10 text-primary'
                        : 'text-muted-foreground hover:bg-secondary hover:text-foreground'
                    )
                  }
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                  {pendingCount > 0 && (
                    <span className="ml-auto inline-flex items-center gap-1 rounded-full bg-destructive px-1.5 py-0.5 text-[10px] font-semibold text-destructive-foreground">
                      <span className="h-1.5 w-1.5 rounded-full bg-white" />
                      {pendingCount}
                    </span>
                  )}
                </NavLink>
              );
            })}
          </div>
        )}
      </nav>

      <div className="border-t border-border p-3">
        <div className="flex items-center gap-3 rounded-lg bg-secondary/50 p-2.5">
          <Avatar src={profile?.photoURL} name={profile?.fullName} size="sm" online={profile?.onlineStatusPreference} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{profile?.fullName || 'Student'}</p>
            <Badge variant="outline" className="mt-0.5 text-[10px] px-1.5 py-0">
              {ROLE_LABELS[role]}
            </Badge>
          </div>
          <Button variant="ghost" size="icon" aria-label="Sign out" title="Sign out" onClick={() => void logout()}>
            <LogOut className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-background text-foreground flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 border-r border-border bg-card sticky top-0 h-screen">
        {navContent}
      </aside>

      {/* Mobile Drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/50" onClick={() => setSidebarOpen(false)} />
          <aside className="relative z-10 w-72 max-w-[85vw] bg-card border-r border-border h-full">{navContent}</aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col pb-16 lg:pb-0">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-border bg-background/90 px-4 backdrop-blur-md sm:px-6">
          <div className="flex items-center gap-3 flex-1 min-w-0">
            <Button
              variant="ghost"
              size="icon"
              className="relative lg:hidden shrink-0"
              aria-label="Open navigation"
              onClick={() => setSidebarOpen(true)}
            >
              <Menu className="h-5 w-5" />
              {hasTopLevelNotification && (
                <span
                  className="absolute right-1.5 top-1.5 h-2.5 w-2.5 rounded-full bg-destructive ring-2 ring-background"
                  aria-label="New notifications"
                />
              )}
            </Button>
            <form onSubmit={handleQuickSearch} className="relative max-w-md flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search students, projects, resources..."
                aria-label="Global search"
                className="h-9 w-full rounded-lg border border-input bg-card pl-9 pr-3 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </form>
          </div>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <Link to="/app/profile" className="hidden sm:flex items-center gap-2 rounded-lg px-2 py-1 hover:bg-secondary">
              <Avatar src={profile?.photoURL} name={profile?.fullName} size="sm" />
            </Link>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto">{children}</main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile bottom navigation"
        className="fixed bottom-0 inset-x-0 z-30 flex lg:hidden items-center justify-around border-t border-border bg-card/95 backdrop-blur-md h-16 px-2"
      >
        {MOBILE_BOTTOM_NAV.map((item) => {
          const Icon = item.icon;
          const badgeCount = getBadgeCount(item.badgeKey);
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/app'}
              className={({ isActive }) =>
                cn(
                  'flex flex-col items-center justify-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors',
                  isActive ? 'text-primary' : 'text-muted-foreground'
                )
              }
            >
              <span className="relative">
                <Icon className="h-5 w-5" />
                {badgeCount > 0 && (
                  <span className="absolute -right-2 -top-1.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[9px] font-bold text-destructive-foreground ring-2 ring-card">
                    {badgeCount > 99 ? '99+' : badgeCount}
                  </span>
                )}
              </span>
              <span>{item.label}</span>
            </NavLink>
          );
        })}
      </nav>
    </div>
  );
}
