import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Eye, EyeOff, Loader2, PauseCircle, ShieldCheck, Upload, UserPlus } from 'lucide-react';
import { z } from 'zod';
import { toast } from 'sonner';
import { PublicLayout } from '@/components/layout/PublicLayout';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { ACADEMIC_SECTIONS, BATCH_YEARS, ETHIOPIAN_DEPARTMENTS } from '@/constants/academics';
import {
  SECURITY_QUESTIONS_BANK,
  validateSecurityQuestionsSetup,
  type SecurityQuestionEntry,
} from '@/constants/securityQuestions';
import { registerSchema } from '@/lib/validation/schemas';
import { fetchActiveSchools, registerStudent, saveSecurityQuestions } from '@/services/authService';
import { fetchPlatformSettings } from '@/services/adminService';
import { getFriendlyErrorMessage } from '@/lib/utils/errors';
import { isFirebaseConfigured } from '@/lib/firebase/config';
import type { School } from '@/types';

type RegisterValues = z.infer<typeof registerSchema>;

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

export function RegisterPage() {
  const [schools, setSchools] = useState<School[]>([]);
  const [loadingSchools, setLoadingSchools] = useState(true);
  const [registrationEnabled, setRegistrationEnabled] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [securityQuestions, setSecurityQuestions] = useState<SecurityQuestionEntry[]>([
    { questionId: 'q1', answer: '', confirmAnswer: '' },
    { questionId: 'q2', answer: '', confirmAnswer: '' },
    { questionId: 'q3', answer: '', confirmAnswer: '' },
  ]);
  const [securityError, setSecurityError] = useState<string | null>(null);
  const navigate = useNavigate();

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<RegisterValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      acceptTerms: false,
      grade: '',
      department: '',
      section: '',
    },
  });

  const passwordValue = watch('password') || '';
  const strength = useMemo(() => getPasswordStrength(passwordValue), [passwordValue]);

  useEffect(() => {
    if (!isFirebaseConfigured) {
      setLoadingSchools(false);
      return;
    }
    Promise.all([
      fetchActiveSchools().then(setSchools).catch(() => toast.error('Could not load universities list.')),
      fetchPlatformSettings()
        .then((s) => setRegistrationEnabled(s.registrationEnabled))
        .catch(() => null),
    ]).finally(() => setLoadingSchools(false));
  }, []);

  const onSubmit = async (values: RegisterValues) => {
    if (!registrationEnabled) {
      toast.error('Registrations are currently paused by the administrator.');
      return;
    }
    const secCheck = validateSecurityQuestionsSetup(securityQuestions, true);
    if (!secCheck.valid) {
      setSecurityError(secCheck.reason ?? 'Please complete all three security questions.');
      toast.error(secCheck.reason ?? 'Please complete all three security questions.');
      return;
    }
    setSecurityError(null);

    try {
      const selectedSchool = schools.find((s) => s.id === values.schoolId);
      const interests = values.interests
        ? values.interests
            .split(',')
            .map((i) => i.trim())
            .filter(Boolean)
        : [];

      await registerStudent({
        fullName: values.fullName,
        email: values.email,
        password: values.password,
        schoolId: values.schoolId,
        schoolName: selectedSchool?.name,
        grade: values.grade,
        department: values.department,
        section: values.section,
        bio: values.bio,
        interests,
        photoFile,
      });

      await saveSecurityQuestions(securityQuestions).catch(() => {
        toast.warning('Account created, but security questions could not be saved yet. You can set them in Settings.');
      });

      toast.success('Account created! Please verify your email address.');
      navigate('/verify-email');
    } catch (error) {
      toast.error(getFriendlyErrorMessage(error, 'Registration failed. Please review your details.'));
    }
  };

  return (
    <PublicLayout>
      <div className="mx-auto max-w-2xl px-4 py-12">
        <Card>
          <CardHeader>
            <CardTitle className="text-2xl">Create your StudyHub account</CardTitle>
            <CardDescription>
              Select your University, Batch/Year, and Department. One email can only be used for one account.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {!registrationEnabled ? (
              <div className="flex flex-col items-center justify-center py-10 text-center space-y-3">
                <PauseCircle className="h-10 w-10 text-amber-500" />
                <h2 className="text-lg font-semibold">Registrations Temporarily Paused</h2>
                <p className="max-w-md text-sm text-muted-foreground">
                  New student registrations are currently paused by the platform administrator. Please check back later.
                </p>
                <Button variant="outline" asChild>
                  <Link to="/login">Return to Sign in</Link>
                </Button>
              </div>
            ) : (
              <form onSubmit={handleSubmit(onSubmit)} className="space-y-5" noValidate>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="fullName">Full name *</Label>
                    <Input id="fullName" placeholder="Abebe Kebede" {...register('fullName')} />
                    {errors.fullName && <p className="text-xs text-destructive">{errors.fullName.message}</p>}
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="email">Email address *</Label>
                    <Input id="email" type="email" placeholder="abebe@gmail.com" {...register('email')} />
                    {errors.email && <p className="text-xs text-destructive">{errors.email.message}</p>}
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="password">Password *</Label>
                    <div className="relative">
                      <Input
                        id="password"
                        type={showPassword ? 'text' : 'password'}
                        className="pr-10"
                        placeholder="At least 8 characters"
                        {...register('password')}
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
                    {passwordValue && (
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
                    {errors.password && <p className="text-xs text-destructive">{errors.password.message}</p>}
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="confirmPassword">Confirm password *</Label>
                    <Input
                      id="confirmPassword"
                      type={showPassword ? 'text' : 'password'}
                      placeholder="Repeat password"
                      {...register('confirmPassword')}
                    />
                    {errors.confirmPassword && (
                      <p className="text-xs text-destructive">{errors.confirmPassword.message}</p>
                    )}
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="schoolId">University *</Label>
                    <Select id="schoolId" disabled={loadingSchools} {...register('schoolId')}>
                      <option value="">{loadingSchools ? 'Loading universities...' : 'Select university'}</option>
                      {schools.map((school) => (
                        <option key={school.id} value={school.id}>
                          {school.name}
                        </option>
                      ))}
                    </Select>
                    {errors.schoolId && <p className="text-xs text-destructive">{errors.schoolId.message}</p>}
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="grade">Batch / Year *</Label>
                    <Select id="grade" {...register('grade')}>
                      <option value="">Select batch / year</option>
                      {BATCH_YEARS.map((yr) => (
                        <option key={yr} value={yr}>
                          {yr}
                        </option>
                      ))}
                    </Select>
                    {errors.grade && <p className="text-xs text-destructive">{errors.grade.message}</p>}
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="department">Department *</Label>
                    <Select id="department" {...register('department')}>
                      <option value="">Select department</option>
                      {ETHIOPIAN_DEPARTMENTS.map((dept) => (
                        <option key={dept} value={dept}>
                          {dept}
                        </option>
                      ))}
                    </Select>
                    {errors.department && <p className="text-xs text-destructive">{errors.department.message}</p>}
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="section">Section (optional)</Label>
                    <Select id="section" {...register('section')}>
                      <option value="">Select section</option>
                      {ACADEMIC_SECTIONS.map((sec) => (
                        <option key={sec} value={sec}>
                          {sec}
                        </option>
                      ))}
                    </Select>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="photo">Profile photo (optional)</Label>
                  <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-dashed border-border bg-secondary/30 px-4 py-3 text-sm text-muted-foreground hover:bg-secondary/60">
                    <Upload className="h-4 w-4 text-primary" />
                    <span>{photoFile ? photoFile.name : 'Choose a PNG, JPG, or WebP image (max 5 MB)'}</span>
                    <input
                      id="photo"
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="sr-only"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file && file.size <= 5 * 1024 * 1024) {
                          setPhotoFile(file);
                        } else if (file) {
                          toast.error('Profile photo must be under 5 MB.');
                        }
                      }}
                    />
                  </label>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="bio">Short introduction (optional)</Label>
                  <Textarea
                    id="bio"
                    placeholder="Tell fellow students what you are studying or excited to collaborate on..."
                    {...register('bio')}
                  />
                  {errors.bio && <p className="text-xs text-destructive">{errors.bio.message}</p>}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="interests">Interests (comma-separated, optional)</Label>
                  <Input id="interests" placeholder="AI, Robotics, Debate, Web Dev" {...register('interests')} />
                </div>

                <div className="space-y-3 rounded-xl border border-border bg-secondary/20 p-4">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="h-4 w-4 text-primary" />
                    <div>
                      <h3 className="text-sm font-semibold">Security Questions (Account Recovery) *</h3>
                      <p className="text-xs text-muted-foreground">
                        Select 3 different questions and confirm your answers. Answers are hashed securely and never shown publicly.
                      </p>
                    </div>
                  </div>
                  {securityQuestions.map((entry, idx) => {
                    const otherSelected = new Set(
                      securityQuestions.filter((_, i) => i !== idx).map((item) => item.questionId)
                    );
                    return (
                      <div key={idx} className="space-y-2 rounded-lg border border-border bg-card p-3">
                        <div className="space-y-1">
                          <Label htmlFor={`sec-q-${idx}`}>Security Question {idx + 1} *</Label>
                          <Select
                            id={`sec-q-${idx}`}
                            value={entry.questionId}
                            onChange={(e) => {
                              const nextId = e.target.value;
                              setSecurityQuestions((prev) =>
                                prev.map((item, i) => (i === idx ? { ...item, questionId: nextId } : item))
                              );
                            }}
                          >
                            {SECURITY_QUESTIONS_BANK.map((q) => (
                              <option key={q.id} value={q.id} disabled={otherSelected.has(q.id)}>
                                {q.question}
                              </option>
                            ))}
                          </Select>
                        </div>
                        <div className="grid gap-3 sm:grid-cols-2">
                          <div className="space-y-1">
                            <Label htmlFor={`sec-a-${idx}`}>Answer *</Label>
                            <Input
                              id={`sec-a-${idx}`}
                              placeholder="Enter answer"
                              value={entry.answer}
                              onChange={(e) => {
                                const val = e.target.value;
                                setSecurityQuestions((prev) =>
                                  prev.map((item, i) => (i === idx ? { ...item, answer: val } : item))
                                );
                              }}
                            />
                          </div>
                          <div className="space-y-1">
                            <Label htmlFor={`sec-ca-${idx}`}>Confirm answer *</Label>
                            <Input
                              id={`sec-ca-${idx}`}
                              placeholder="Confirm answer"
                              value={entry.confirmAnswer ?? ''}
                              onChange={(e) => {
                                const val = e.target.value;
                                setSecurityQuestions((prev) =>
                                  prev.map((item, i) => (i === idx ? { ...item, confirmAnswer: val } : item))
                                );
                              }}
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                  {securityError && <p className="text-xs text-destructive">{securityError}</p>}
                </div>

                <div className="flex items-start gap-2.5 pt-1">
                  <input
                    id="acceptTerms"
                    type="checkbox"
                    className="mt-1 h-4 w-4 rounded border-input text-primary focus:ring-ring"
                    {...register('acceptTerms')}
                  />
                  <label htmlFor="acceptTerms" className="text-sm text-muted-foreground">
                    I agree to the{' '}
                    <Link to="/terms" className="text-primary hover:underline">
                      Terms &amp; Conditions
                    </Link>{' '}
                    and{' '}
                    <Link to="/privacy" className="text-primary hover:underline">
                      Privacy Policy
                    </Link>
                    .
                  </label>
                </div>
                {errors.acceptTerms && <p className="text-xs text-destructive">{errors.acceptTerms.message}</p>}

                <Button type="submit" className="w-full" disabled={isSubmitting}>
                  {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />}
                  Submit registration
                </Button>
              </form>
            )}

            <p className="mt-6 text-center text-sm text-muted-foreground">
              Already have an account?{' '}
              <Link to="/login" className="font-medium text-primary hover:underline">
                Sign in
              </Link>
            </p>
          </CardContent>
        </Card>
      </div>
    </PublicLayout>
  );
}
