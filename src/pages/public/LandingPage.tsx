import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  Building2,
  Calendar,
  CheckCircle2,
  Compass,
  FolderKanban,
  Globe2,
  GraduationCap,
  Lock,
  MessageSquare,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Users,
  Video,
} from 'lucide-react';
import { PublicLayout } from '@/components/layout/PublicLayout';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';

const HIGHLIGHTS = [
  {
    icon: Compass,
    title: 'University & Department Explore',
    description:
      'Discover peers within your university and department across all academic years, with instant visibility toggles.',
  },
  {
    icon: MessageSquare,
    title: 'Real-Time Chat & Requests',
    description:
      'Send cross-university chat requests, reply, react with emojis, edit or delete messages, and manage blocked or muted threads.',
  },
  {
    icon: FolderKanban,
    title: 'Projects & Kanban Boards',
    description:
      'Organize academic and research projects with task boards, deadlines, team roles, and shared milestones.',
  },
  {
    icon: Users,
    title: 'Study Groups & Global Community',
    description:
      'Join subject-focused study groups or collaborate in the global community feed with verified students.',
  },
  {
    icon: BookOpen,
    title: 'Verified Learning Resources',
    description:
      'Share and discover notes, slides, and study guides scoped by university or global visibility.',
  },
  {
    icon: Video,
    title: 'Live Voice & Video Meetings',
    description:
      'Host or join instant voice and video study sessions with fast P2P/SFU rooms and screen sharing.',
  },
];

const WORKFLOW_STEPS = [
  {
    step: '01',
    icon: Lock,
    title: 'Register & Secure Your Account',
    description:
      'Sign up with your university, department, and year, verify your email, and set three security questions for safe recovery.',
  },
  {
    step: '02',
    icon: UserCheck,
    title: 'University Admin Approval',
    description:
      'Verified administrators review your application so every member of the workspace is a real, trusted student.',
  },
  {
    step: '03',
    icon: Sparkles,
    title: 'Learn, Build & Connect',
    description:
      'Explore peers in your department, join projects and study groups, schedule calendar notes, and chat in real time.',
  },
];

const ROLES = [
  {
    icon: GraduationCap,
    role: 'Students',
    summary: 'Explore department peers, collaborate on projects, share notes, and connect across universities.',
  },
  {
    icon: Users,
    role: 'Department Sub-Admins',
    summary: 'Manage department students, announcements, moderation reports, and academic activities.',
  },
  {
    icon: Building2,
    role: 'University Admins',
    summary: 'Approve university applications, manage departments, and assign department sub-admins.',
  },
  {
    icon: ShieldCheck,
    role: 'Super Admins',
    summary: 'Oversee universities, platform settings, role assignments, and global moderation.',
  },
];

export function LandingPage() {
  return (
    <PublicLayout>
      {/* Hero Section */}
      <section className="relative overflow-hidden border-b border-border py-16 sm:py-24">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 -top-24 mx-auto h-72 max-w-3xl rounded-full bg-primary/15 blur-3xl"
        />
        <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-3xl text-center">
            <div className="mb-5 flex justify-center">
              <img
                src="/studyhub-logo.png"
                alt="StudyHub logo"
                className="h-16 w-16 rounded-2xl object-contain bg-white/95 p-1.5 shadow-md ring-1 ring-border/70"
              />
            </div>
            <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-primary/25 bg-primary/10 px-3.5 py-1 text-xs font-semibold text-primary">
              <ShieldCheck className="h-3.5 w-3.5" />
              Verified Multi-University Student Collaboration
            </div>
            <h1 className="text-4xl font-bold tracking-tight sm:text-5xl lg:text-6xl">
              Where university students{' '}
              <span className="brand-text-gradient">learn, build, and collaborate</span>
            </h1>
            <p className="mt-6 text-base text-muted-foreground sm:text-lg">
              StudyHub brings together university communities, department discovery, Kanban project boards,
              study groups, verified resources, real-time messaging, and live video meetings in one secure workspace.
            </p>
            <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-3">
              <Button size="lg" className="w-full sm:w-auto" asChild>
                <Link to="/register">
                  Create Free Account
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
              <Button size="lg" variant="outline" className="w-full sm:w-auto" asChild>
                <Link to="/login">Sign In</Link>
              </Button>
              <Button size="lg" variant="ghost" className="w-full sm:w-auto" asChild>
                <Link to="/features">Explore Features</Link>
              </Button>
            </div>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-primary" />
                Email &amp; Security-Question Protected
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-primary" />
                Department-Scoped Discovery
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-primary" />
                15 Custom Light &amp; Dark Themes
              </span>
            </div>
          </div>

          <div className="mt-16 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {HIGHLIGHTS.map((item) => {
              const Icon = item.icon;
              return (
                <Card key={item.title} className="transition-all hover:-translate-y-0.5 hover:shadow-md">
                  <CardContent className="p-6">
                    <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                      <Icon className="h-5 w-5" />
                    </div>
                    <h2 className="text-base font-semibold">{item.title}</h2>
                    <p className="mt-2 text-sm text-muted-foreground leading-relaxed">{item.description}</p>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section className="border-b border-border py-16 sm:py-20 bg-secondary/20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl text-center mb-12">
            <Badge variant="outline" className="mb-3">
              Simple Onboarding
            </Badge>
            <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">How StudyHub works</h2>
            <p className="mt-3 text-sm text-muted-foreground sm:text-base">
              Built for academic trust from day one—every student is verified before entering the workspace.
            </p>
          </div>
          <div className="grid gap-6 md:grid-cols-3">
            {WORKFLOW_STEPS.map((item) => {
              const Icon = item.icon;
              return (
                <Card key={item.step}>
                  <CardContent className="p-6 space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                        <Icon className="h-5 w-5" />
                      </div>
                      <span className="text-xs font-bold tracking-widest text-muted-foreground">STEP {item.step}</span>
                    </div>
                    <h3 className="text-base font-semibold">{item.title}</h3>
                    <p className="text-sm text-muted-foreground leading-relaxed">{item.description}</p>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </div>
      </section>

      {/* Role Hierarchy & Safety */}
      <section className="py-16 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 space-y-12">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {ROLES.map((item) => {
              const Icon = item.icon;
              return (
                <Card key={item.role} className="bg-card/80">
                  <CardContent className="p-5 space-y-2.5">
                    <div className="flex items-center gap-2 text-primary font-semibold text-sm">
                      <Icon className="h-4 w-4 shrink-0" />
                      <span>{item.role}</span>
                    </div>
                    <p className="text-xs text-muted-foreground leading-relaxed">{item.summary}</p>
                  </CardContent>
                </Card>
              );
            })}
          </div>

          <div className="rounded-2xl border border-border bg-card p-8 sm:p-12 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
            <div className="max-w-2xl">
              <div className="flex items-center gap-2 text-sm font-semibold text-primary">
                <Globe2 className="h-4 w-4" />
                Built for student safety &amp; accountability
              </div>
              <h2 className="mt-2 text-2xl font-bold sm:text-3xl">
                Every student account is university-verified and admin-approved.
              </h2>
              <p className="mt-3 text-sm text-muted-foreground sm:text-base">
                Strict role-based permissions, department-scoped moderation, student-controlled messaging privacy, and
                Firebase security rules keep your academic workspace safe and focused.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <Button variant="outline" asChild>
                <Link to="/schools">Partner Universities</Link>
              </Button>
              <Button asChild>
                <Link to="/login">
                  <Calendar className="h-4 w-4" />
                  Open Workspace
                </Link>
              </Button>
            </div>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}
