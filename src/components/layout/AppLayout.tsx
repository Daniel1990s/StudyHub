import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { Capacitor } from '@capacitor/core';
import { collection, doc, onSnapshot, query, where, writeBatch } from 'firebase/firestore';
import {
  Bell,
  BookOpen,
  Building2,
  Calendar,
  ChevronDown,
  Compass,
  FolderKanban,
  Globe2,
  Home,
  LayoutGrid,
  Loader2,
  LogOut,
  Megaphone,
  Menu,
  MessageSquare,
  Pin,
  PinOff,
  Search,
  Settings,
  User,
  Users,
  Video,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { ADMIN_NAV_ITEMS, ANDROID_BOTTOM_NAV, MAIN_NAV_ITEMS, MOBILE_BOTTOM_NAV, type NavBadgeKey } from '@/constants/navigation';
import { useAuth } from '@/app/providers/AuthProvider';
import { db, isFirebaseConfigured } from '@/lib/firebase/config';
import { firestoreSearchProvider, type SearchResults } from '@/services/productivityService';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { ThemeToggle } from '@/components/common/theme-toggle';
import { Badge } from '@/components/ui/badge';
import { ROLE_LABELS } from '@/constants/roles';
import { cn } from '@/lib/utils/cn';
import { isUserOnline, useNow } from '@/lib/utils/presence';
import { setAppPreference } from '@/lib/mobile/preferences';
import { OfflineSyncBanner } from '@/components/mobile/OfflineSyncBanner';
import { QuickAccessSheet } from '@/components/mobile/QuickAccessSheet';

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
  const now = useNow(30_000);
  const myOnline = isUserOnline(profile, now);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [quickAccessOpen, setQuickAccessOpen] = useState(false);
  const isNativeAndroid = Capacitor.isNativePlatform();
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({
    main: true,
    academic: true,
    personal: true,
    admin: true,
  });

  useEffect(() => {
    const onCloseDrawer = () => setSidebarOpen(false);
    const onCloseQuickSheet = () => setQuickAccessOpen(false);
    window.addEventListener('studyhub-close-drawer', onCloseDrawer);
    window.addEventListener('studyhub-close-quick-sheet', onCloseQuickSheet);
    return () => {
      window.removeEventListener('studyhub-close-drawer', onCloseDrawer);
      window.removeEventListener('studyhub-close-quick-sheet', onCloseQuickSheet);
    };
  }, []);

  useEffect(() => {
    if (sidebarOpen) {
      document.body.dataset.drawerOpen = '1';
    } else {
      delete document.body.dataset.drawerOpen;
    }
    return () => {
      delete document.body.dataset.drawerOpen;
    };
  }, [sidebarOpen]);
  const [sidebarPinned, setSidebarPinned] = useState<boolean>(() => localStorage.getItem('studyhub_sidebar_pinned') === '1');
  const [sidebarHovered, setSidebarHovered] = useState(false);
  const sidebarHoverTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [searchResults, setSearchResults] = useState<SearchResults | null>(null);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState(false);
  const searchBoxRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const [pendingCount, setPendingCount] = useState(0);
  const [liveUnreadNotifs, setLiveUnreadNotifs] = useState(0);
  const [livePendingChatReqs, setLivePendingChatReqs] = useState(0);
  const [liveUnreadMessages, setLiveUnreadMessages] = useState(0);
  const [categoryCounts, setCategoryCounts] = useState<Record<string, number>>({});
  const [unreadNotifDocs, setUnreadNotifDocs] = useState<Array<{ id: string; category: string }>>([]);
  const prevPendingRef = useRef<number | null>(null);
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    if (location.pathname.startsWith('/app')) {
      const fullPath = `${location.pathname}${location.search}`;
      void setAppPreference('studyhub_last_route', fullPath);
    }
  }, [location.pathname, location.search]);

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
    const unsubChatReqs = onSnapshot(
      query(collection(db, 'chatRequests'), where('toUid', '==', profile.uid), where('status', '==', 'pending')),
      (snap) => {
        setLivePendingChatReqs(snap.size);
      },
      () => null
    );
    return () => {
      unsubNotifs();
      unsubMsgs();
      unsubChatReqs();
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

  const effectiveUnreadNotifs = unreadNotifications || (liveUnreadNotifs + livePendingChatReqs);
  const effectiveUnreadMessages = unreadMessages || liveUnreadMessages;
  const hasTopLevelNotification = effectiveUnreadNotifs > 0 || effectiveUnreadMessages > 0 || pendingCount > 0;

  const visibleAdminItems = ADMIN_NAV_ITEMS.filter((item) => !item.roles || item.roles.includes(role));

  const handleQuickSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    setSearchFocused(false);
    navigate(`/app/search?q=${encodeURIComponent(searchQuery.trim())}`);
    setSidebarOpen(false);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
        setSearchFocused(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    const onMouseDown = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setSearchFocused(false);
      }
    };
    document.addEventListener('mousedown', onMouseDown);
    return () => document.removeEventListener('mousedown', onMouseDown);
  }, []);

  useEffect(() => {
    setSearchFocused(false);
  }, [location.pathname, location.search]);

  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      setSearchResults(null);
      setSearchLoading(false);
      setSearchError(false);
      return;
    }
    setSearchLoading(true);
    setSearchError(false);
    const timer = setTimeout(() => {
      void firestoreSearchProvider
        .searchAll(trimmed, profile?.schoolId, role, profile)
        .then((res) => {
          setSearchResults(res);
          setSearchLoading(false);
        })
        .catch(() => {
          setSearchError(true);
          setSearchLoading(false);
        });
    }, 250);
    return () => clearTimeout(timer);
  }, [searchQuery, profile?.schoolId, role]);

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

  const toggleSidebarPin = () => {
    setSidebarPinned((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('studyhub_sidebar_pinned', next ? '1' : '0');
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const isDesktopExpanded = sidebarPinned || sidebarHovered;

  const renderNavContent = (expanded: boolean) => (
    <div className="flex h-full flex-col">
      <div className={cn('flex h-16 items-center border-b border-border', expanded ? 'justify-between px-4' : 'justify-center px-2')}>
        <Link to="/app" className="flex items-center gap-2.5 font-semibold" onClick={() => setSidebarOpen(false)}>
          <span className="relative flex h-8 w-8 shrink-0 items-center justify-center">
            <img
              src="/studyhub-logo.png"
              alt="StudyHub logo"
              className="h-8 w-8 rounded-lg object-contain bg-white/95 p-0.5 ring-1 ring-border/60"
            />
            {hasTopLevelNotification && (
              <span
                className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-destructive ring-2 ring-card"
                aria-label="New notifications"
              />
            )}
          </span>
          {expanded && <span className="text-base font-bold tracking-tight whitespace-nowrap">StudyHub</span>}
        </Link>
        {expanded && (
          <Button
            variant="ghost"
            size="icon"
            className="hidden lg:inline-flex h-8 w-8 text-muted-foreground hover:text-foreground"
            title={sidebarPinned ? 'Unpin sidebar (collapse on leave)' : 'Pin sidebar open'}
            aria-label={sidebarPinned ? 'Unpin sidebar' : 'Pin sidebar'}
            onClick={toggleSidebarPin}
          >
            {sidebarPinned ? <PinOff className="h-4 w-4" /> : <Pin className="h-4 w-4" />}
          </Button>
        )}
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

      <nav className={cn('flex-1 overflow-y-auto py-4 space-y-1', expanded ? 'px-3' : 'px-2')} aria-label="Workspace navigation">
        {MAIN_NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const badgeCount = getBadgeCount(item.badgeKey);
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/app'}
              title={!expanded ? item.label : undefined}
              onClick={() => setSidebarOpen(false)}
              className={({ isActive }) =>
                cn(
                  'relative flex items-center rounded-lg py-2 text-sm font-medium transition-all duration-150',
                  expanded ? 'gap-3 px-3' : 'justify-center px-2',
                  isActive
                    ? 'bg-primary/15 text-primary'
                    : 'text-muted-foreground hover:bg-secondary hover:text-foreground'
                )
              }
            >
              <Icon className="h-4 w-4 shrink-0 transition-transform duration-150" />
              {expanded ? (
                <>
                  <span className="truncate">{item.label}</span>
                  {renderBadge(item.badgeKey)}
                </>
              ) : (
                badgeCount > 0 && (
                  <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-destructive" />
                )
              )}
            </NavLink>
          );
        })}

        {visibleAdminItems.length > 0 && (
          <div className="pt-4 mt-4 border-t border-border space-y-1">
            {expanded && (
              <p className="px-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Administration</p>
            )}
            {visibleAdminItems.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  title={!expanded ? item.label : undefined}
                  onClick={() => setSidebarOpen(false)}
                  className={({ isActive }) =>
                    cn(
                      'relative flex items-center rounded-lg py-2 text-sm font-medium transition-all duration-150',
                      expanded ? 'gap-3 px-3' : 'justify-center px-2',
                      isActive
                        ? 'bg-primary/15 text-primary'
                        : 'text-muted-foreground hover:bg-secondary hover:text-foreground'
                    )
                  }
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  {expanded ? (
                    <>
                      <span className="truncate">{item.label}</span>
                      {pendingCount > 0 && (
                        <span className="ml-auto inline-flex items-center gap-1 rounded-full bg-destructive px-1.5 py-0.5 text-[10px] font-semibold text-destructive-foreground">
                          <span className="h-1.5 w-1.5 rounded-full bg-white" />
                          {pendingCount}
                        </span>
                      )}
                    </>
                  ) : (
                    pendingCount > 0 && <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-destructive" />
                  )}
                </NavLink>
              );
            })}
          </div>
        )}
      </nav>

      <div className={cn('border-t border-border', expanded ? 'p-3' : 'p-2')}>
        {expanded ? (
          <div className="flex items-center gap-3 rounded-lg bg-secondary/50 p-2.5">
            <Avatar src={profile?.photoURL} name={profile?.fullName} size="sm" online={myOnline} />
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
        ) : (
          <div className="flex justify-center">
            <Avatar src={profile?.photoURL} name={profile?.fullName} size="sm" online={myOnline} />
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-background text-foreground flex">
      {/* Desktop Sidebar (web only — completely removed on native Android) */}
      {!isNativeAndroid && (
        <aside
          onMouseEnter={() => {
            if (sidebarHoverTimerRef.current) {
              clearTimeout(sidebarHoverTimerRef.current);
              sidebarHoverTimerRef.current = null;
            }
            setSidebarHovered(true);
          }}
          onMouseLeave={() => {
            sidebarHoverTimerRef.current = setTimeout(() => {
              setSidebarHovered(false);
            }, 140);
          }}
          className={cn(
            'hidden lg:block shrink-0 border-r border-border bg-card sticky top-0 h-screen transition-all duration-200 ease-out overflow-hidden',
            isDesktopExpanded ? 'w-64' : 'w-16'
          )}
        >
          {renderNavContent(isDesktopExpanded)}
        </aside>
      )}

      {/* Mobile Drawer (web mobile only — completely removed on native Android) */}
      {!isNativeAndroid && sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex animate-in fade-in duration-150">
          <div className="fixed inset-0 bg-black/60 backdrop-blur-[1px]" onClick={() => setSidebarOpen(false)} />
          <aside className="relative z-10 flex h-full w-80 max-w-[85vw] flex-col border-r border-border bg-card shadow-2xl">
            <div className="flex items-center justify-between border-b border-border px-4 py-3.5 bg-secondary/30">
              <div className="flex items-center gap-3 min-w-0">
                <Avatar src={profile?.photoURL} name={profile?.fullName} size="md" online={myOnline} />
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">{profile?.fullName || 'Student'}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {profile?.username ? `@${profile.username} · ` : ''}
                    {ROLE_LABELS[role]}
                  </p>
                </div>
              </div>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Close navigation"
                onClick={() => setSidebarOpen(false)}
              >
                <X className="h-4 w-4" />
              </Button>
            </div>

            <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-4" aria-label="Mobile drawer navigation">
              {[
                {
                  id: 'main',
                  label: 'MAIN',
                  items: [
                    { label: 'Home', to: '/app', icon: Home },
                    { label: 'Chats', to: '/app/messages', icon: MessageSquare, badgeKey: 'messages' as NavBadgeKey },
                    { label: 'Community', to: '/app/community', icon: Globe2 },
                    { label: 'Meetings', to: '/app/meetings', icon: Video, badgeKey: 'meetings' as NavBadgeKey },
                  ],
                },
                {
                  id: 'academic',
                  label: 'ACADEMIC',
                  items: [
                    { label: 'Explore', to: '/app/explore', icon: Compass },
                    { label: 'My University', to: '/app/school', icon: Building2 },
                    { label: 'Study Groups', to: '/app/groups', icon: Users, badgeKey: 'groups' as NavBadgeKey },
                    { label: 'Projects', to: '/app/projects', icon: FolderKanban, badgeKey: 'projects' as NavBadgeKey },
                    { label: 'Resources', to: '/app/resources', icon: BookOpen, badgeKey: 'resources' as NavBadgeKey },
                    { label: 'Calendar', to: '/app/calendar', icon: Calendar, badgeKey: 'calendar' as NavBadgeKey },
                    { label: 'Announcements', to: '/app/announcements', icon: Megaphone, badgeKey: 'announcements' as NavBadgeKey },
                  ],
                },
                {
                  id: 'personal',
                  label: 'PERSONAL',
                  items: [
                    { label: 'Notifications', to: '/app/notifications', icon: Bell, badgeKey: 'notifications' as NavBadgeKey },
                    { label: 'My Profile', to: '/app/profile', icon: User },
                    { label: 'Settings', to: '/app/settings', icon: Settings },
                  ],
                },
              ].map((section) => {
                const isOpen = openSections[section.id] !== false;
                return (
                  <div key={section.id} className="space-y-1">
                    <button
                      type="button"
                      onClick={() => setOpenSections((prev) => ({ ...prev, [section.id]: !isOpen }))}
                      className="flex w-full items-center justify-between px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
                    >
                      <span>{section.label}</span>
                      <ChevronDown className={cn('h-3.5 w-3.5 transition-transform duration-150', isOpen ? '' : '-rotate-90')} />
                    </button>
                    {isOpen && (
                      <div className="space-y-0.5">
                        {section.items.map((item) => {
                          const Icon = item.icon;
                          const badgeCount = getBadgeCount(item.badgeKey);
                          return (
                            <NavLink
                              key={item.to}
                              to={item.to}
                              end={item.to === '/app'}
                              onClick={() => setSidebarOpen(false)}
                              className={({ isActive }) =>
                                cn(
                                  'flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors',
                                  isActive
                                    ? 'bg-primary/15 text-primary'
                                    : 'text-foreground/85 hover:bg-secondary active:bg-secondary/80'
                                )
                              }
                            >
                              <Icon className="h-4 w-4 shrink-0" />
                              <span className="truncate">{item.label}</span>
                              {badgeCount > 0 && renderBadge(item.badgeKey)}
                            </NavLink>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}

              {visibleAdminItems.length > 0 && (
                <div className="space-y-1 border-t border-border pt-3">
                  <button
                    type="button"
                    onClick={() => setOpenSections((prev) => ({ ...prev, admin: prev.admin === false }))}
                    className="flex w-full items-center justify-between px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
                  >
                    <span>ADMINISTRATION</span>
                    <ChevronDown
                      className={cn(
                        'h-3.5 w-3.5 transition-transform duration-150',
                        openSections.admin !== false ? '' : '-rotate-90'
                      )}
                    />
                  </button>
                  {openSections.admin !== false && (
                    <div className="space-y-0.5">
                      {visibleAdminItems.map((item) => {
                        const Icon = item.icon;
                        return (
                          <NavLink
                            key={item.to}
                            to={item.to}
                            onClick={() => setSidebarOpen(false)}
                            className={({ isActive }) =>
                              cn(
                                'flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors',
                                isActive
                                  ? 'bg-primary/15 text-primary'
                                  : 'text-foreground/85 hover:bg-secondary'
                              )
                            }
                          >
                            <Icon className="h-4 w-4 shrink-0" />
                            <span className="truncate">{item.label}</span>
                            {pendingCount > 0 && (
                              <span className="ml-auto inline-flex items-center rounded-full bg-destructive px-1.5 py-0.5 text-[10px] font-semibold text-destructive-foreground">
                                {pendingCount}
                              </span>
                            )}
                          </NavLink>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </nav>

            <div className="border-t border-border p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
              <p className="px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                ACCOUNT
              </p>
              <button
                type="button"
                onClick={() => {
                  setSidebarOpen(false);
                  void logout();
                }}
                className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-destructive hover:bg-destructive/10 transition-colors"
              >
                <LogOut className="h-4 w-4 shrink-0" />
                <span>Sign Out</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col pb-16 lg:pb-0">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-border bg-background/90 px-4 backdrop-blur-md sm:px-6">
          <div className="flex items-center gap-3 flex-1 min-w-0">
            {!isNativeAndroid && (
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
            )}
            <div ref={searchBoxRef} className="relative max-w-md flex-1">
              <form onSubmit={handleQuickSearch} className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  ref={searchInputRef}
                  type="search"
                  value={searchQuery}
                  onFocus={() => setSearchFocused(true)}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setSearchFocused(true);
                  }}
                  placeholder="Search students, projects, resources..."
                  aria-label="Global search"
                  className="h-9 w-full rounded-lg border border-input bg-card pl-9 pr-14 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
                <kbd className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 hidden sm:inline-flex items-center rounded border border-border bg-secondary px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                  Ctrl+K
                </kbd>
              </form>

              {searchFocused && searchQuery.trim().length > 0 && (
                <div className="absolute left-0 right-0 top-11 z-50 max-h-[70vh] overflow-y-auto rounded-xl border border-border bg-popover text-popover-foreground shadow-xl p-2 space-y-2">
                  {searchLoading ? (
                    <div className="flex items-center justify-center py-4 text-xs text-muted-foreground">
                      <Loader2 className="h-3.5 w-3.5 animate-spin mr-2" />
                      Searching...
                    </div>
                  ) : searchError ? (
                    <p className="p-3 text-center text-xs text-destructive">Failed to load suggestions.</p>
                  ) : !searchResults ||
                    (searchResults.students.length === 0 &&
                      searchResults.projects.length === 0 &&
                      searchResults.resources.length === 0 &&
                      searchResults.groups.length === 0 &&
                      searchResults.schools.length === 0 &&
                      searchResults.posts.length === 0) ? (
                    <p className="p-3 text-center text-xs text-muted-foreground">
                      No matches for &ldquo;{searchQuery.trim()}&rdquo;
                    </p>
                  ) : (
                    <>
                      {searchResults.students.length > 0 && (
                        <div>
                          <p className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                            Students ({searchResults.students.length})
                          </p>
                          {searchResults.students.slice(0, 3).map((s) => (
                            <Link
                              key={s.uid}
                              to={`/app/users/${s.uid}`}
                              onClick={() => setSearchFocused(false)}
                              className="flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-xs hover:bg-secondary transition-colors"
                            >
                              <Avatar src={s.photoURL} name={s.fullName} size="sm" />
                              <div className="min-w-0 flex-1">
                                <p className="font-medium truncate">{s.fullName}</p>
                                <p className="text-[11px] text-muted-foreground truncate">
                                  {s.schoolName || s.department || s.grade}
                                </p>
                              </div>
                            </Link>
                          ))}
                        </div>
                      )}
                      {searchResults.projects.length > 0 && (
                        <div>
                          <p className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                            Projects ({searchResults.projects.length})
                          </p>
                          {searchResults.projects.slice(0, 3).map((p) => (
                            <Link
                              key={p.id}
                              to={`/app/projects/${p.id}`}
                              onClick={() => setSearchFocused(false)}
                              className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs hover:bg-secondary transition-colors"
                            >
                              <FolderKanban className="h-3.5 w-3.5 text-primary shrink-0" />
                              <span className="truncate font-medium">{p.title}</span>
                            </Link>
                          ))}
                        </div>
                      )}
                      {searchResults.resources.length > 0 && (
                        <div>
                          <p className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                            Resources ({searchResults.resources.length})
                          </p>
                          {searchResults.resources.slice(0, 3).map((r) => (
                            <Link
                              key={r.id}
                              to="/app/resources"
                              onClick={() => setSearchFocused(false)}
                              className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs hover:bg-secondary transition-colors"
                            >
                              <BookOpen className="h-3.5 w-3.5 text-primary shrink-0" />
                              <span className="truncate font-medium">{r.title}</span>
                            </Link>
                          ))}
                        </div>
                      )}
                      {searchResults.groups.length > 0 && (
                        <div>
                          <p className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                            Study Groups ({searchResults.groups.length})
                          </p>
                          {searchResults.groups.slice(0, 3).map((g) => (
                            <Link
                              key={g.id}
                              to="/app/groups"
                              onClick={() => setSearchFocused(false)}
                              className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs hover:bg-secondary transition-colors"
                            >
                              <Users className="h-3.5 w-3.5 text-primary shrink-0" />
                              <span className="truncate font-medium">{g.name}</span>
                            </Link>
                          ))}
                        </div>
                      )}
                      {searchResults.schools.length > 0 && (
                        <div>
                          <p className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                            Universities ({searchResults.schools.length})
                          </p>
                          {searchResults.schools.slice(0, 3).map((sc) => (
                            <Link
                              key={sc.id}
                              to="/app/explore"
                              onClick={() => setSearchFocused(false)}
                              className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs hover:bg-secondary transition-colors"
                            >
                              <Building2 className="h-3.5 w-3.5 text-primary shrink-0" />
                              <span className="truncate font-medium">{sc.name}</span>
                            </Link>
                          ))}
                        </div>
                      )}
                      {searchResults.posts.length > 0 && (
                        <div>
                          <p className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                            Community Posts ({searchResults.posts.length})
                          </p>
                          {searchResults.posts.slice(0, 3).map((post) => (
                            <Link
                              key={post.id}
                              to="/app/global"
                              onClick={() => setSearchFocused(false)}
                              className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs hover:bg-secondary transition-colors"
                            >
                              <Globe2 className="h-3.5 w-3.5 text-primary shrink-0" />
                              <span className="truncate">{post.content}</span>
                            </Link>
                          ))}
                        </div>
                      )}
                      <div className="border-t border-border pt-1.5">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="w-full h-8 text-xs text-primary"
                          onClick={() => {
                            setSearchFocused(false);
                            navigate(`/app/search?q=${encodeURIComponent(searchQuery.trim())}`);
                          }}
                        >
                          View all results for &ldquo;{searchQuery.trim()}&rdquo;
                        </Button>
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2">
            {isNativeAndroid && (
              <Button
                variant="ghost"
                size="icon"
                className="relative"
                aria-label="Quick Access"
                title="Quick Access"
                onClick={() => setQuickAccessOpen(true)}
              >
                <LayoutGrid className="h-5 w-5" />
                {(liveUnreadNotifs || unreadNotifications) > 0 && (
                  <span
                    className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-destructive ring-2 ring-background"
                    aria-label="Unread notifications"
                  />
                )}
              </Button>
            )}
            <ThemeToggle />
            <Link to="/app/profile" className="hidden sm:flex items-center gap-2 rounded-lg px-2 py-1 hover:bg-secondary">
              <Avatar src={profile?.photoURL} name={profile?.fullName} size="sm" />
            </Link>
          </div>
        </header>

        <OfflineSyncBanner />

        <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto">{children}</main>
      </div>

      {/* Bottom Navigation (5 tabs on Android; web mobile bottom nav preserved) */}
      <nav
        aria-label="Mobile bottom navigation"
        className={cn(
          'fixed bottom-0 inset-x-0 z-30 flex items-center justify-around border-t border-border bg-card/95 backdrop-blur-md min-h-16 px-2 pb-[env(safe-area-inset-bottom)]',
          isNativeAndroid ? '' : 'lg:hidden'
        )}
      >
        {(isNativeAndroid ? ANDROID_BOTTOM_NAV : MOBILE_BOTTOM_NAV).map((item) => {
          const Icon = item.icon;
          const badgeCount = getBadgeCount(item.badgeKey);
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/app'}
              className={({ isActive }) =>
                cn(
                  'flex flex-col items-center justify-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium transition-colors',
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

      <QuickAccessSheet
        open={quickAccessOpen}
        onClose={() => setQuickAccessOpen(false)}
        unreadNotifications={liveUnreadNotifs || unreadNotifications}
      />
    </div>
  );
}
