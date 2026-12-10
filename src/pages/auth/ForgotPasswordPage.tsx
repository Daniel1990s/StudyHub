import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeft, CheckCircle2, Eye, EyeOff, KeyRound, Loader2, Mail, ShieldCheck } from 'lucide-react';
import { z } from 'zod';
import { toast } from 'sonner';
import { PublicLayout } from '@/components/layout/PublicLayout';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { forgotPasswordSchema } from '@/lib/validation/schemas';
import {
  completeRecoveryPasswordReset,
  sendPasswordReset,
  startAccountRecovery,
  verifyRecoveryAnswers,
} from '@/services/authService';
import type { SecurityQuestionOption } from '@/constants/securityQuestions';
import { getFriendlyErrorMessage } from '@/lib/utils/errors';

type Values = z.infer<typeof forgotPasswordSchema>;
type RecoveryStep = 'email' | 'questions' | 'reset' | 'email_sent' | 'done';

function getPasswordStrength(pw: string): { score: number; label: string; color: string } {
  let score = 0;
  if (pw.length >= 8) score += 1;
  if (/[A-Z]/.test(pw)) score += 1;
  if (/[a-z]/.test(pw)) score += 1;
  if (/[0-9]/.test(pw)) score += 1;
  if (/[^A-Za-z0-9]/.test(pw)) score += 1;

  if (score <= 2) return { score, label: 'Weak', color: 'bg-destructive' };
  if (score <= 3) return { score, label: 'Fair', color: 'bg-amber-500' };
  if (score === 4) return { score, label: 'Good', color: 'bg-blue-500' };
  return { score, label: 'Strong', color: 'bg-emerald-500' };
}

export function ForgotPasswordPage() {
  const [step, setStep] = useState<RecoveryStep>('email');
  const [recoveryEmail, setRecoveryEmail] = useState('');
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [resetToken, setResetToken] = useState<string | null>(null);
  const [questions, setQuestions] = useState<SecurityQuestionOption[]>([]);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [genericNotice, setGenericNotice] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    getValues,
    formState: { errors, isSubmitting },
  } = useForm<Values>({ resolver: zodResolver(forgotPasswordSchema) });

  const strength = useMemo(() => getPasswordStrength(newPassword), [newPassword]);

  const handleStartSecurityQuestions = async (values: Values) => {
    setGenericNotice(null);
    setBusy(true);
    try {
      const res = await startAccountRecovery(values.email);
      setRecoveryEmail(values.email);
      if (res.sessionId && res.questions.length >= 3) {
        setSessionId(res.sessionId);
        setQuestions(res.questions);
        setAnswers({});
        setStep('questions');
      } else {
        setGenericNotice(
          'If security-question recovery is configured for this account, questions will appear. Otherwise, use the verified email reset link below.'
        );
      }
    } catch (error) {
      toast.error(getFriendlyErrorMessage(error, 'Could not start account recovery.'));
    } finally {
      setBusy(false);
    }
  };

  const handleSendResetEmail = async () => {
    const email = (getValues('email') || recoveryEmail).trim();
    if (!email) {
      toast.error('Please enter your email address first.');
      return;
    }
    setBusy(true);
    try {
      await sendPasswordReset(email);
      setStep('email_sent');
      toast.success('If an account exists for that email, reset instructions have been sent.');
    } catch {
      // Never expose whether an email belongs to an account
      setStep('email_sent');
      toast.success('If an account exists for that email, reset instructions have been sent.');
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyAnswers = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sessionId) return;
    const payload = questions.map((q) => ({
      questionId: q.id,
      answer: answers[q.id] ?? '',
    }));
    if (payload.some((a) => !a.answer.trim())) {
      toast.error('Please answer all three security questions.');
      return;
    }

    setBusy(true);
    try {
      const res = await verifyRecoveryAnswers(sessionId, payload);
      if (res.verified && res.resetToken) {
        setResetToken(res.resetToken);
        setStep('reset');
        toast.success('Security verification passed. Choose your new password.');
      }
    } catch (error) {
      toast.error(getFriendlyErrorMessage(error, 'Verification failed.'));
    } finally {
      setBusy(false);
    }
  };

  const handleCompleteReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sessionId || !resetToken) {
      toast.error('Recovery session is invalid. Please start again.');
      setStep('email');
      return;
    }
    if (newPassword.length < 8 || !/[A-Z]/.test(newPassword) || !/[a-z]/.test(newPassword) || !/[0-9]/.test(newPassword)) {
      toast.error('Password must be at least 8 characters and include uppercase, lowercase, and a number.');
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error('Passwords do not match.');
      return;
    }

    setBusy(true);
    try {
      await completeRecoveryPasswordReset({
        sessionId,
        resetToken,
        newPassword,
        confirmPassword,
      });
      setStep('done');
      setSessionId(null);
      setResetToken(null);
      toast.success('Password reset complete! You can now sign in with your new password.');
    } catch (error) {
      toast.error(getFriendlyErrorMessage(error, 'Could not complete password reset.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <PublicLayout>
      <div className="mx-auto flex min-h-[calc(100vh-10rem)] max-w-md items-center px-4 py-12">
        <Card className="w-full">
          <CardHeader>
            <CardTitle>Account Recovery</CardTitle>
            <CardDescription>
              {step === 'email' && 'Enter your registered email address to recover access via security questions or email reset.'}
              {step === 'questions' && 'Answer all three security questions you configured during registration.'}
              {step === 'reset' && 'Set a strong new password for your StudyHub account.'}
              {step === 'email_sent' && 'Check your inbox for password reset instructions.'}
              {step === 'done' && 'Your password has been updated successfully.'}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {step === 'email_sent' ? (
              <div className="space-y-4 text-center py-4">
                <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-500" />
                <p className="text-sm text-muted-foreground">
                  If an account exists for that email, a verified password reset link has been sent. Check your inbox and spam folder.
                </p>
                <Button variant="outline" className="w-full" asChild>
                  <Link to="/login">Return to sign in</Link>
                </Button>
              </div>
            ) : step === 'done' ? (
              <div className="space-y-4 text-center py-4">
                <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-500" />
                <p className="text-sm text-muted-foreground">
                  Your password has been reset. Use your new password to sign in.
                </p>
                <Button className="w-full" asChild>
                  <Link to="/login">Sign in with new password</Link>
                </Button>
              </div>
            ) : step === 'questions' ? (
              <form onSubmit={handleVerifyAnswers} className="space-y-4">
                {questions.map((q, idx) => (
                  <div key={q.id} className="space-y-1.5">
                    <Label htmlFor={`rec-q-${q.id}`}>
                      {idx + 1}. {q.question}
                    </Label>
                    <Input
                      id={`rec-q-${q.id}`}
                      value={answers[q.id] ?? ''}
                      onChange={(e) => setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))}
                      placeholder="Your answer"
                      autoComplete="off"
                    />
                  </div>
                ))}
                <Button type="submit" className="w-full" disabled={busy}>
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
                  Verify Answers
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  className="w-full"
                  onClick={() => {
                    setStep('email');
                    setSessionId(null);
                  }}
                >
                  <ArrowLeft className="h-4 w-4" />
                  Use another recovery option
                </Button>
              </form>
            ) : step === 'reset' && sessionId && resetToken ? (
              <form onSubmit={handleCompleteReset} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="newPassword">New Password</Label>
                  <div className="relative">
                    <Input
                      id="newPassword"
                      type={showPassword ? 'text' : 'password'}
                      className="pr-10"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="At least 8 characters"
                    />
                    <button
                      type="button"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  {newPassword && (
                    <div className="space-y-1 pt-1">
                      <div className="h-1.5 w-full rounded-full bg-secondary overflow-hidden">
                        <div
                          className={`h-full transition-all ${strength.color}`}
                          style={{ width: `${(strength.score / 5) * 100}%` }}
                        />
                      </div>
                      <p className="text-[11px] text-muted-foreground">Strength: {strength.label}</p>
                    </div>
                  )}
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="confirmNewPassword">Confirm New Password</Label>
                  <Input
                    id="confirmNewPassword"
                    type={showPassword ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Repeat new password"
                  />
                </div>
                <Button type="submit" className="w-full" disabled={busy}>
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
                  Reset Password
                </Button>
              </form>
            ) : (
              <form onSubmit={handleSubmit(handleStartSecurityQuestions)} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="email">Email address</Label>
                  <Input id="email" type="email" placeholder="abebe@gmail.com" {...register('email')} />
                  {errors.email && <p className="text-xs text-destructive">{errors.email.message}</p>}
                </div>
                {genericNotice && (
                  <p className="rounded-lg border border-border bg-secondary/40 p-3 text-xs text-muted-foreground">
                    {genericNotice}
                  </p>
                )}
                <Button type="submit" className="w-full" disabled={isSubmitting || busy}>
                  {isSubmitting || busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
                  Recover with Security Questions
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="w-full"
                  disabled={busy}
                  onClick={() => void handleSendResetEmail()}
                >
                  <Mail className="h-4 w-4" />
                  Send Verified Reset Link to Email
                </Button>
                <Button variant="ghost" className="w-full" asChild>
                  <Link to="/login">
                    <ArrowLeft className="h-4 w-4" />
                    Back to sign in
                  </Link>
                </Button>
              </form>
            )}
          </CardContent>
        </Card>
      </div>
    </PublicLayout>
  );
}
