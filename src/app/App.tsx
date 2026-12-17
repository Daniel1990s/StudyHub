import { Suspense, lazy, useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { Keyboard } from '@capacitor/keyboard';
import { SplashScreen } from '@capacitor/splash-screen';
import { QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'sonner';
import { AuthProvider, useAuth } from '@/app/providers/AuthProvider';
import { PublicOnly, RequireApprovedUser, RequireAuth, RequireRole } from '@/app/guards/RouteGuards';
import { ErrorBoundary } from '@/components/common/error-boundary';
import { useThemeStore } from '@/stores/themeStore';
import { initServerClockCalibration } from '@/lib/utils/dates';
import { queryClient } from '@/lib/queryClient';
import { hydratePreferencesFromNative } from '@/lib/mobile/preferences';
import { initNetworkListener, registerOfflineHandler } from '@/lib/mobile/offlineQueue';
import { initNativePushNotifications } from '@/lib/mobile/pushNotifications';
import { callApi } from '@/lib/api/client';
import { Skeleton } from '@/components/ui/skeleton';

const LandingPage = lazy(() => import('@/pages/public/LandingPage').then((m) => ({ default: m.LandingPage })));
const AboutPage = lazy(() => import('@/pages/public/PublicInfoPages').then((m) => ({ default: m.AboutPage })));
const FeaturesPage = lazy(() => import('@/pages/public/PublicInfoPages').then((m) => ({ default: m.FeaturesPage })));
const SchoolsInfoPage = lazy(() =>
  import('@/pages/public/PublicInfoPages').then((m) => ({ default: m.SchoolsInfoPage }))
);
const TermsPage = lazy(() => import('@/pages/public/PublicInfoPages').then((m) => ({ default: m.TermsPage })));
const PrivacyPage = lazy(() => import('@/pages/public/PublicInfoPages').then((m) => ({ default: m.PrivacyPage })));
const SupportPage = lazy(() => import('@/pages/public/PublicInfoPages').then((m) => ({ default: m.SupportPage })));

const LoginPage = lazy(() => import('@/pages/auth/LoginPage').then((m) => ({ default: m.LoginPage })));
const RegisterPage = lazy(() => import('@/pages/auth/RegisterPage').then((m) => ({ default: m.RegisterPage })));
const ForgotPasswordPage = lazy(() =>
  import('@/pages/auth/ForgotPasswordPage').then((m) => ({ default: m.ForgotPasswordPage }))
);
const VerifyEmailPage = lazy(() => import('@/pages/auth/VerifyEmailPage').then((m) => ({ default: m.VerifyEmailPage })));
const PendingApprovalPage = lazy(() =>
  import('@/pages/auth/PendingApprovalPage').then((m) => ({ default: m.PendingApprovalPage }))
);

const DashboardPage = lazy(() => import('@/pages/app/DashboardPage').then((m) => ({ default: m.DashboardPage })));
const CommunityHubPage = lazy(() => import('@/pages/app/CommunityHubPage').then((m) => ({ default: m.CommunityHubPage })));
const ExplorePage = lazy(() => import('@/pages/app/CommunityPages').then((m) => ({ default: m.ExplorePage })));
const GlobalCommunityPage = lazy(() =>
  import('@/pages/app/CommunityPages').then((m) => ({ default: m.GlobalCommunityPage }))
);
const MySchoolPage = lazy(() => import('@/pages/app/CommunityPages').then((m) => ({ default: m.MySchoolPage })));
const StudyGroupsPage = lazy(() => import('@/pages/app/StudyGroupsPage').then((m) => ({ default: m.StudyGroupsPage })));
const ProjectsPage = lazy(() => import('@/pages/app/ProjectsPage').then((m) => ({ default: m.ProjectsPage })));
const ProjectDetailPage = lazy(() =>
  import('@/pages/app/ProjectDetailPage').then((m) => ({ default: m.ProjectDetailPage }))
);
const ResourcesPage = lazy(() => import('@/pages/app/ResourcesPage').then((m) => ({ default: m.ResourcesPage })));
const MessagesPage = lazy(() => import('@/pages/app/MessagesPage').then((m) => ({ default: m.MessagesPage })));
const MeetingsPage = lazy(() => import('@/pages/app/MeetingsPage').then((m) => ({ default: m.MeetingsPage })));
const CalendarPage = lazy(() => import('@/pages/app/CalendarPage').then((m) => ({ default: m.CalendarPage })));
const NotificationsPage = lazy(() =>
  import('@/pages/app/NotificationsPage').then((m) => ({ default: m.NotificationsPage }))
);
const AnnouncementsPage = lazy(() =>
  import('@/pages/app/AnnouncementsPage').then((m) => ({ default: m.AnnouncementsPage }))
);
const SearchPage = lazy(() => import('@/pages/app/SearchPage').then((m) => ({ default: m.SearchPage })));
const ProfilePage = lazy(() => import('@/pages/app/ProfilePage').then((m) => ({ default: m.ProfilePage })));
const UserProfileViewPage = lazy(() =>
  import('@/pages/app/UserProfileViewPage').then((m) => ({ default: m.UserProfileViewPage }))
);
const SettingsPage = lazy(() => import('@/pages/app/SettingsPage').then((m) => ({ default: m.SettingsPage })));

const SuperAdminDashboardPage = lazy(() =>
  import('@/pages/admin/SuperAdminDashboardPage').then((m) => ({ default: m.SuperAdminDashboardPage }))
);
const SchoolAdminDashboardPage = lazy(() =>
  import('@/pages/admin/SchoolAdminDashboardPage').then((m) => ({ default: m.SchoolAdminDashboardPage }))
);
const DepartmentAdminDashboardPage = lazy(() =>
  import('@/pages/admin/DepartmentAdminDashboardPage').then((m) => ({ default: m.DepartmentAdminDashboardPage }))
);

function NativeBridge() {
  const { profile, accountStatus } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (!profile?.uid || accountStatus !== 'approved') return;
    let cancelled = false;
    let cleanup: (() => void) | null = null;

    void initNativePushNotifications(profile.uid, (route) => {
      navigate(route);
    }).then((fn) => {
      if (cancelled) {
        fn();
      } else {
        cleanup = fn;
      }
    });

    return () => {
      cancelled = true;
      cleanup?.();
    };
  }, [profile?.uid, accountStatus, navigate]);

  return null;
}

function RouteFallback() {
  return (
    <div className="mx-auto max-w-4xl p-6 space-y-4">
      <Skeleton className="h-8 w-48" />
      <Skeleton className="h-40 w-full" />
    </div>
  );
}

function RootEntry() {
  const { firebaseUser, emailVerified, accountStatus, profile, loading } = useAuth();
  const storeLayout = useThemeStore((s) => s.homeLayout);
  const isNative = Capacitor.isNativePlatform();

  if (loading && isNative) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-background p-6 space-y-4">
        <img
          src="/studyhub-logo.png"
          alt="StudyHub"
          className="h-16 w-16 rounded-2xl object-contain bg-white p-1.5 shadow-md"
        />
        <p className="text-sm text-muted-foreground">Restoring your StudyHub session...</p>
      </div>
    );
  }

  if (firebaseUser) {
    if (!emailVerified) return <Navigate to="/verify-email" replace />;
    if (accountStatus !== 'approved') return <Navigate to="/pending-approval" replace />;
    let savedRoute: string | null = null;
    try {
      savedRoute = localStorage.getItem('studyhub_last_route');
    } catch {
      savedRoute = null;
    }
    const layout = profile?.homeLayout ?? storeLayout;
    const defaultRoute = layout === 'chats_first' ? '/app/messages' : '/app';
    const target = savedRoute && savedRoute.startsWith('/app') ? savedRoute : defaultRoute;
    return <Navigate to={target} replace />;
  }

  return <LandingPage />;
}

export function App() {
  const syncSystemTheme = useThemeStore((s) => s.syncSystemTheme);

  useEffect(() => {
    initServerClockCalibration();
    registerOfflineHandler('api_call', async (op) => {
      const endpoint = String(op.payload.endpoint ?? '');
      const body = (op.payload.body as Record<string, unknown> | undefined) ?? {};
      if (!endpoint) return;
      await callApi(endpoint, body);
    });

    void hydratePreferencesFromNative().then(() => {
      useThemeStore.getState().rehydrateFromStorage();
    });

    let cleanupNetwork: (() => void) | null = null;
    void initNetworkListener().then((fn) => {
      cleanupNetwork = fn;
    });

    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = () => syncSystemTheme();
    media.addEventListener('change', handler);

    let backHandle: { remove: () => Promise<void> } | null = null;
    if (Capacitor.isNativePlatform()) {
      void SplashScreen.hide().catch(() => null);
      void Keyboard.setAccessoryBarVisible({ isVisible: true }).catch(() => null);
      void CapApp.addListener('backButton', ({ canGoBack }) => {
        if (document.body.dataset.quickSheetOpen === '1') {
          window.dispatchEvent(new CustomEvent('studyhub-close-quick-sheet'));
          return;
        }
        if (document.body.dataset.drawerOpen === '1') {
          window.dispatchEvent(new CustomEvent('studyhub-close-drawer'));
          return;
        }
        if (document.body.dataset.chatThreadOpen === '1') {
          window.dispatchEvent(new CustomEvent('studyhub-close-chat-thread'));
          return;
        }
        if (canGoBack) {
          window.history.back();
        } else {
          void CapApp.exitApp();
        }
      }).then((handle) => {
        backHandle = handle;
      });
    }

    return () => {
      media.removeEventListener('change', handler);
      cleanupNetwork?.();
      if (backHandle) {
        void backHandle.remove();
      }
    };
  }, [syncSystemTheme]);

  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <BrowserRouter>
            <NativeBridge />
            <Suspense fallback={<RouteFallback />}>
              <Routes>
                {/* Public Routes */}
                <Route path="/" element={<RootEntry />} />
                <Route path="/about" element={<AboutPage />} />
                <Route path="/features" element={<FeaturesPage />} />
                <Route path="/schools" element={<SchoolsInfoPage />} />
                <Route path="/terms" element={<TermsPage />} />
                <Route path="/privacy" element={<PrivacyPage />} />
                <Route path="/support" element={<SupportPage />} />

                {/* Auth Routes */}
                <Route path="/login" element={<PublicOnly><LoginPage /></PublicOnly>} />
                <Route path="/register" element={<PublicOnly><RegisterPage /></PublicOnly>} />
                <Route path="/forgot-password" element={<PublicOnly><ForgotPasswordPage /></PublicOnly>} />
                <Route path="/verify-email" element={<RequireAuth><VerifyEmailPage /></RequireAuth>} />
                <Route path="/pending-approval" element={<RequireAuth><PendingApprovalPage /></RequireAuth>} />

                {/* Approved Student & Collaboration Routes */}
                <Route path="/app" element={<RequireApprovedUser><DashboardPage /></RequireApprovedUser>} />
                <Route path="/app/community" element={<RequireApprovedUser><CommunityHubPage /></RequireApprovedUser>} />
                <Route path="/app/explore" element={<RequireApprovedUser><ExplorePage /></RequireApprovedUser>} />
                <Route path="/app/global" element={<RequireApprovedUser><GlobalCommunityPage /></RequireApprovedUser>} />
                <Route path="/app/school" element={<RequireApprovedUser><MySchoolPage /></RequireApprovedUser>} />
                <Route path="/app/groups" element={<RequireApprovedUser><StudyGroupsPage /></RequireApprovedUser>} />
                <Route path="/app/projects" element={<RequireApprovedUser><ProjectsPage /></RequireApprovedUser>} />
                <Route path="/app/projects/:projectId" element={<RequireApprovedUser><ProjectDetailPage /></RequireApprovedUser>} />
                <Route path="/app/resources" element={<RequireApprovedUser><ResourcesPage /></RequireApprovedUser>} />
                <Route path="/app/messages" element={<RequireApprovedUser><MessagesPage /></RequireApprovedUser>} />
                <Route path="/app/meetings" element={<RequireApprovedUser><MeetingsPage /></RequireApprovedUser>} />
                <Route path="/app/calendar" element={<RequireApprovedUser><CalendarPage /></RequireApprovedUser>} />
                <Route path="/app/notifications" element={<RequireApprovedUser><NotificationsPage /></RequireApprovedUser>} />
                <Route path="/app/announcements" element={<RequireApprovedUser><AnnouncementsPage /></RequireApprovedUser>} />
                <Route path="/app/search" element={<RequireApprovedUser><SearchPage /></RequireApprovedUser>} />
                <Route path="/app/profile" element={<RequireApprovedUser><ProfilePage /></RequireApprovedUser>} />
                <Route path="/app/users/:uid" element={<RequireApprovedUser><UserProfileViewPage /></RequireApprovedUser>} />
                <Route path="/app/settings" element={<RequireApprovedUser><SettingsPage /></RequireApprovedUser>} />

                {/* Role-Protected Administrative Routes */}
                <Route
                  path="/app/admin/super"
                  element={
                    <RequireApprovedUser>
                      <RequireRole allowedRoles={['super_admin']}>
                        <SuperAdminDashboardPage />
                      </RequireRole>
                    </RequireApprovedUser>
                  }
                />
                <Route
                  path="/app/admin/school"
                  element={
                    <RequireApprovedUser>
                      <RequireRole allowedRoles={['school_admin', 'super_admin']}>
                        <SchoolAdminDashboardPage />
                      </RequireRole>
                    </RequireApprovedUser>
                  }
                />
                <Route
                  path="/app/admin/department"
                  element={
                    <RequireApprovedUser>
                      <RequireRole allowedRoles={['department_admin']}>
                        <DepartmentAdminDashboardPage />
                      </RequireRole>
                    </RequireApprovedUser>
                  }
                />

                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Suspense>
          </BrowserRouter>
          <Toaster richColors position="top-right" />
        </AuthProvider>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}
