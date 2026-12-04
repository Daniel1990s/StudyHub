import { Link } from 'react-router-dom';
import { Building2, CheckCircle2, HelpCircle, Lock, Shield } from 'lucide-react';
import { PublicLayout } from '@/components/layout/PublicLayout';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

export function AboutPage() {
  return (
    <PublicLayout>
      <div className="mx-auto max-w-4xl px-4 py-14 sm:px-6">
        <h1 className="text-3xl font-bold tracking-tight">About StudyHub</h1>
        <p className="mt-4 text-muted-foreground leading-relaxed">
          StudyHub is a multi-school student collaboration platform designed to help students connect across campuses,
          share academic questions, organize study groups, manage team projects, and communicate safely in real time.
        </p>
        <div className="mt-8 grid gap-4 sm:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Academic Focus</CardTitle>
            </CardHeader>
            <CardContent className="text-sm text-muted-foreground">
              Combines structured project boards, resource libraries, calendars, and study groups without distracting
              ad-driven feeds.
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Verified Communities</CardTitle>
            </CardHeader>
            <CardContent className="text-sm text-muted-foreground">
              Every registration is reviewed by an authorized School Admin or Super Admin before community access is
              granted.
            </CardContent>
          </Card>
        </div>
      </div>
    </PublicLayout>
  );
}

export function FeaturesPage() {
  const features = [
    'Real-time School & Global Community Feeds with Questions, Ideas, and Polls',
    'Kanban Project Management with Task Assignments, Priorities, and Deadlines',
    'Subject-based Study Groups with Public & Private Access Controls',
    'Firebase Storage Learning Resource Library with MIME & Size Validation',
    'Direct & Group Messaging with Granular Student Privacy Controls',
    'Token-Authenticated LiveKit Voice & Video Meetings with Screen Sharing',
    'Monthly, Weekly, and Daily Calendar Synced to Deadlines & Meetings',
    'Role-Based Administration with Immutable Audit Logs',
  ];

  return (
    <PublicLayout>
      <div className="mx-auto max-w-4xl px-4 py-14 sm:px-6">
        <h1 className="text-3xl font-bold tracking-tight">Platform Features</h1>
        <p className="mt-3 text-muted-foreground">
          Everything students and schools need for structured, safe, real-time collaboration.
        </p>
        <div className="mt-8 grid gap-3">
          {features.map((feat) => (
            <div key={feat} className="flex items-start gap-3 rounded-xl border border-border bg-card p-4">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
              <span className="text-sm font-medium">{feat}</span>
            </div>
          ))}
        </div>
        <div className="mt-8">
          <Button asChild>
            <Link to="/register">Create your student account</Link>
          </Button>
        </div>
      </div>
    </PublicLayout>
  );
}

export function SchoolsInfoPage() {
  return (
    <PublicLayout>
      <div className="mx-auto max-w-4xl px-4 py-14 sm:px-6">
        <div className="flex items-center gap-3">
          <Building2 className="h-7 w-7 text-primary" />
          <h1 className="text-3xl font-bold tracking-tight">Schools on StudyHub</h1>
        </div>
        <p className="mt-4 text-muted-foreground leading-relaxed">
          Each participating school receives a dedicated community space, scoped School Admin dashboard, registration
          approval queue, and school-only announcements, polls, and study groups—while students can also collaborate in
          the shared Global Community.
        </p>
        <Card className="mt-8">
          <CardHeader>
            <CardTitle>Want to onboard your school?</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 text-sm text-muted-foreground">
            <p>
              Schools are registered by the platform Super Admin, who assigns scoped School Admins to review student
              registrations and moderate school spaces.
            </p>
            <Button variant="outline" asChild>
              <Link to="/support">Contact Platform Support</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    </PublicLayout>
  );
}

export function TermsPage() {
  return (
    <PublicLayout>
      <div className="mx-auto max-w-3xl px-4 py-14 sm:px-6 space-y-4">
        <div className="flex items-center gap-2 text-primary">
          <Shield className="h-5 w-5" />
          <span className="text-sm font-semibold">Platform Guidelines</span>
        </div>
        <h1 className="text-3xl font-bold tracking-tight">Terms & Conditions</h1>
        <p className="text-sm text-muted-foreground leading-relaxed">
          By registering for StudyHub, you agree to maintain respectful academic conduct, respect intellectual property
          when sharing study resources, refrain from harassment or spam, and abide by your school&apos;s code of conduct.
          Administrators may restrict or suspend accounts that violate community safety standards.
        </p>
      </div>
    </PublicLayout>
  );
}

export function PrivacyPage() {
  return (
    <PublicLayout>
      <div className="mx-auto max-w-3xl px-4 py-14 sm:px-6 space-y-4">
        <div className="flex items-center gap-2 text-primary">
          <Lock className="h-5 w-5" />
          <span className="text-sm font-semibold">Student Privacy</span>
        </div>
        <h1 className="text-3xl font-bold tracking-tight">Privacy Policy</h1>
        <p className="text-sm text-muted-foreground leading-relaxed">
          StudyHub never exposes student email addresses or authentication identifiers in public profiles. Students
          control their profile visibility, online status display, activity visibility, and who can send them direct
          messages. Private conversations are restricted strictly to conversation participants.
        </p>
      </div>
    </PublicLayout>
  );
}

export function SupportPage() {
  return (
    <PublicLayout>
      <div className="mx-auto max-w-3xl px-4 py-14 sm:px-6 space-y-6">
        <div className="flex items-center gap-2 text-primary">
          <HelpCircle className="h-5 w-5" />
          <span className="text-sm font-semibold">Help & Support</span>
        </div>
        <h1 className="text-3xl font-bold tracking-tight">Contact & Support</h1>
        <Card>
          <CardContent className="p-6 space-y-3 text-sm text-muted-foreground">
            <p>
              <strong>Pending Registration?</strong> Your school administrator reviews new student applications. Once
              approved, you will receive a notification and gain full workspace access.
            </p>
            <p>
              <strong>Need School Onboarding or Account Assistance?</strong> Reach out to your School Admin or platform
              administrator through your school&apos;s official academic support channel.
            </p>
          </CardContent>
        </Card>
      </div>
    </PublicLayout>
  );
}
