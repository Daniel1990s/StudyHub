import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Loader2, LogOut, MailCheck, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { PublicLayout } from '@/components/layout/PublicLayout';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/app/providers/AuthProvider';
import { resendVerification, syncEmailVerifiedFlag } from '@/services/authService';
import { getFriendlyErrorMessage } from '@/lib/utils/errors';

export function VerifyEmailPage() {
  const { firebaseUser, refreshAuth, logout } = useAuth();
  const [sending, setSending] = useState(false);
  const [checking, setChecking] = useState(false);
  const navigate = useNavigate();

  const handleResend = async () => {
    if (!firebaseUser) return;
    setSending(true);
    try {
      await resendVerification(firebaseUser);
      toast.success('Verification email sent. Please check your inbox.');
    } catch (error) {
      toast.error(getFriendlyErrorMessage(error, 'Could not resend verification email.'));
    } finally {
      setSending(false);
    }
  };

  const handleCheck = async () => {
    if (!firebaseUser) return;
    setChecking(true);
    try {
      await refreshAuth();
      if (firebaseUser.emailVerified) {
        await syncEmailVerifiedFlag(firebaseUser);
        toast.success('Email verified!');
        navigate('/pending-approval');
      } else {
        toast.info('Email is not verified yet. Please click the link in your inbox.');
      }
    } catch (error) {
      toast.error(getFriendlyErrorMessage(error));
    } finally {
      setChecking(false);
    }
  };

  return (
    <PublicLayout>
      <div className="mx-auto flex min-h-[calc(100vh-10rem)] max-w-md items-center px-4 py-12">
        <Card className="w-full text-center">
          <CardHeader>
            <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary">
              <MailCheck className="h-6 w-6" />
            </div>
            <CardTitle>Verify your email address</CardTitle>
            <CardDescription>
              We sent a verification link to <strong>{firebaseUser?.email}</strong>. Verify your email to continue.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <Button className="w-full" onClick={handleCheck} disabled={checking}>
              {checking ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
              I have verified my email
            </Button>
            <Button variant="outline" className="w-full" onClick={handleResend} disabled={sending}>
              {sending && <Loader2 className="h-4 w-4 animate-spin" />}
              Resend verification email
            </Button>
            <Button variant="ghost" className="w-full text-muted-foreground" onClick={() => void logout()}>
              <LogOut className="h-4 w-4" />
              Sign out
            </Button>
          </CardContent>
        </Card>
      </div>
    </PublicLayout>
  );
}
