import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  Calendar,
  FolderKanban,
  Globe2,
  GraduationCap,
  MessageSquare,
  ShieldCheck,
  Users,
  Video,
} from 'lucide-react';
import { PublicLayout } from '@/components/layout/PublicLayout';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';

const HIGHLIGHTS = [
  {
    icon: Globe2,
    title: 'School & Global Communities',
    description: 'Connect with classmates in your verified school space or collaborate across schools globally.',
  },
  {
    icon: FolderKanban,
    title: 'Projects & Kanban Boards',
    description: 'Organize academic and personal projects with drag-and-drop task boards, deadlines, and roles.',
  },
  {
    icon: Users,
    title: 'Study Groups',
    description: 'Join subject-focused study groups with shared discussions, files, events, and live meetings.',
  },
  {
    icon: BookOpen,
    title: 'Learning Resources',
    description: 'Share and discover verified notes, slides, and study guides with strict permission controls.',
  },
  {
    icon: MessageSquare,
    title: 'Privacy-First Messaging',
    description: 'Real-time direct and group chat with granular student privacy controls and blocking.',
  },
  {
    icon: Video,
    title: 'LiveKit Voice & Video',
    description: 'Host secure, token-authenticated study sessions and project syncs with screen sharing.',
  },
];

export function LandingPage() {
  return (
    <PublicLayout>
      <section className="relative overflow-hidden border-b border-border py-16 sm:py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-3xl text-center">
            <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-primary/25 bg-primary/10 px-3.5 py-1 text-xs font-semibold text-primary">
              <ShieldCheck className="h-3.5 w-3.5" />
              Verified Multi-School Student Collaboration
            </div>
            <h1 className="text-4xl font-bold tracking-tight sm:text-5xl lg:text-6xl">
              Where students across schools{' '}
              <span className="brand-text-gradient">learn, build, and collaborate</span>
            </h1>
            <p className="mt-6 text-base text-muted-foreground sm:text-lg">
              StudyHub brings together school communities, cross-school study groups, Kanban project boards,
              educational resources, real-time chat, and LiveKit meetings in one secure academic workspace.
            </p>
            <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-3">
              <Button size="lg" className="w-full sm:w-auto" asChild>
                <Link to="/register">
                  Join StudyHub
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
              <Button size="lg" variant="outline" className="w-full sm:w-auto" asChild>
                <Link to="/features">Explore features</Link>
              </Button>
            </div>
          </div>

          <div className="mt-16 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {HIGHLIGHTS.map((item) => {
              const Icon = item.icon;
              return (
                <Card key={item.title} className="transition-shadow hover:shadow-md">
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

      <section className="py-16 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="rounded-2xl border border-border bg-card p-8 sm:p-12 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
            <div className="max-w-2xl">
              <div className="flex items-center gap-2 text-sm font-semibold text-primary">
                <GraduationCap className="h-4 w-4" />
                Built for student safety & accountability
              </div>
              <h2 className="mt-2 text-2xl font-bold sm:text-3xl">
                Every student account is school-verified and admin-approved.
              </h2>
              <p className="mt-3 text-sm text-muted-foreground sm:text-base">
                Role-based permissions, school-scoped moderation, student-controlled messaging privacy, and Firebase
                security rules keep your academic workspace safe and focused.
              </p>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <Button variant="outline" asChild>
                <Link to="/schools">Partner Schools</Link>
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
