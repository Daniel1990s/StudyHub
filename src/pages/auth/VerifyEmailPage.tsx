import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Loader2, LogOut, MailCheck, RefreshCw, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { PublicLayout } from '@/components/layout/PublicLayout';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuth } from '@/app/providers/AuthProvider';
import { resendVerification } from '@/services/authService';
import { callApi } from '@/lib/api/client';
import { getFriendlyErrorMessage } from '@/lib/utils/errors';

export function VerifyEmailPage() {
  const { firebaseUser, refreshAuth, logout } = useAuth();
  const [sending, setSending] = useState(false);
  const [checking, setChecking] = useState(false);
  const [humanAnswer, setHumanAnswer] = useState('');
  const autoSentUidRef = useRef<string | null>(null);
  const navigate = useNavigate();

  useEffect(() => {
    if (!firebaseUser || firebaseUser.emailVerified) return;
    const key = `studyhub_verif_sent_${firebaseUser.uid}`;
    let status: string | null = null;
    try {
      status = sessionStorage.getItem(key);
    } catch {
      status = null;
    }
    if (status === '1' || status === 'pending' || autoSentUidRef.current === firebaseUser.uid) {
      return;
    }
    autoSentUidRef.current = firebaseUser.uid;
    try {
      sessionStorage.setItem(key, 'pending');
    } catch {
      // ignore
    }
    setSending(true);
    resendVerification(firebaseUser)
      .then(() => {
        try {
          sessionStorage.setItem(key, '1');
        } catch {
          // ignore
        }
        toast.success('Verification email sent. Please check your inbox.');
      })
      .catch((error) => {
        try {
          sessionStorage.removeItem(key);
        } catch {
          // ignore
        }
        toast.error(getFriendlyErrorMessage(error, 'Could not send verification email.'));
      })
      .finally(() => {
        setSending(false);
      });
  }, [firebaseUser]);

  const challenge = useMemo(() => {
    const a = Math.floor(Math.random() * 8) + 2;
    const b = Math.floor(Math.random() * 8) + 2;
    return { a, b, expected: String(a + b) };
  }, []);

  const handleResend = async () => {
    if (!firebaseUser) return;
    setSending(true);
    try {
      await resendVerification(firebaseUser);
      try {
        sessionStorage.setItem(`studyhub_verif_sent_${firebaseUser.uid}`, '1');
      } catch {
        // ignore
      }
      toast.success('Verification email sent. Please check your inbox.');
    } catch (error) {
      toast.error(getFriendlyErrorMessage(error, 'Could not resend verification email.'));
    } finally {
      setSending(false);
    }
  };

  const handleCheck = async () => {
    if (!firebaseUser) return;
    if (humanAnswer.trim() !== challenge.expected) {
      toast.error('Please solve the human verification question correctly.');
      return;
    }
    setChecking(true);
    try {
      const verified = await refreshAuth();
      if (verified) {
        let pendingProfile: Record<string, unknown> | undefined;
        try {
          const raw = sessionStorage.getItem(`studyhub_pending_reg_${firebaseUser.uid}`);
          if (raw) pendingProfile = JSON.parse(raw) as Record<string, unknown>;
        } catch {
          // ignore
        }
        await callApi('/api/auth-admin', {
          action: 'markEmailVerified',
          ...(pendingProfile ? { fallbackProfile: pendingProfile } : {}),
        });
        toast.success('Email & human verification complete! Waiting for admin approval.');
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
              We sent a verification link to <strong>{firebaseUser?.email}</strong>. Verify your email and complete the
              human check below to submit your application for admin approval.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="rounded-lg border border-border bg-secondary/40 p-3.5 text-left space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-primary">
                <ShieldCheck className="h-4 w-4" />
                Human Verification (Anti-Bot Check)
              </div>
              <Label htmlFor="humanCheck" className="text-xs">
                What is {challenge.a} + {challenge.b}?
              </Label>
              <Input
                id="humanCheck"
                inputMode="numeric"
                placeholder="Enter answer"
                value={humanAnswer}
                onChange={(e) => setHumanAnswer(e.target.value)}
              />
            </div>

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
