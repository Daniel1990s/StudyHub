import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { EmailAuthProvider, reauthenticateWithCredential, sendPasswordResetEmail } from 'firebase/auth';
import { Loader2, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { AppLayout } from '@/components/layout/AppLayout';
import { useAuth } from '@/app/providers/AuthProvider';
import { requireAuth } from '@/lib/firebase/config';
import { useThemeStore, type DensityPreference, type FontSizePreference, type ThemePreference } from '@/stores/themeStore';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import {
  SECURITY_QUESTIONS_BANK,
  validateSecurityQuestionsSetup,
  type SecurityQuestionEntry,
} from '@/constants/securityQuestions';
import { getSecurityQuestionsStatus, saveSecurityQuestions } from '@/services/authService';
import { fetchAllSchools } from '@/services/adminService';
import { Capacitor } from '@capacitor/core';
import { unblockUser, updateMyPreferences, validateDiscoveryAcademicInfo } from '@/services/communityService';
import { getFriendlyErrorMessage } from '@/lib/utils/errors';
import type { HomeLayoutPreference, MessagingPrivacy, ProfileVisibility } from '@/types';

export function SettingsPage() {
  const { profile, role, logout } = useAuth();
  const queryClient = useQueryClient();
  const {
    preference,
    setPreference,
    fontSize,
    setFontSize,
    density,
    setDensity,
    homeLayout,
    setHomeLayout,
    resetToDefault,
  } = useThemeStore();
  const [blockedSearch, setBlockedSearch] = useState('');
  const [secEditing, setSecEditing] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [secSaving, setSecSaving] = useState(false);
  const [secQuestions, setSecQuestions] = useState<SecurityQuestionEntry[]>([
    { questionId: 'q1', answer: '', confirmAnswer: '' },
    { questionId: 'q2', answer: '', confirmAnswer: '' },
    { questionId: 'q3', answer: '', confirmAnswer: '' },
  ]);

  const secStatusQuery = useQuery({
    queryKey: ['security-questions-status', profile?.uid],
    queryFn: getSecurityQuestionsStatus,
    enabled: Boolean(profile?.uid),
    retry: false,
  });

  const handleSaveSecurityQuestions = async (e: React.FormEvent) => {
    e.preventDefault();
    const user = requireAuth().currentUser;
    if (!user || !user.email) return;
    if (!currentPassword) {
      toast.error('Please enter your current password to verify your identity.');
      return;
    }
    const check = validateSecurityQuestionsSetup(secQuestions, true);
    if (!check.valid) {
      toast.error(check.reason ?? 'Please complete all three security questions.');
      return;
    }
    setSecSaving(true);
    try {
      const cred = EmailAuthProvider.credential(user.email, currentPassword);
      await reauthenticateWithCredential(user, cred);
      await saveSecurityQuestions(secQuestions);
      await secStatusQuery.refetch();
      toast.success('Security questions updated.');
      setSecEditing(false);
      setCurrentPassword('');
      setSecQuestions([
        { questionId: 'q1', answer: '', confirmAnswer: '' },
        { questionId: 'q2', answer: '', confirmAnswer: '' },
        { questionId: 'q3', answer: '', confirmAnswer: '' },
      ]);
    } catch (err) {
      toast.error(getFriendlyErrorMessage(err, 'Could not update security questions.'));
    } finally {
      setSecSaving(false);
    }
  };

  const schoolsQuery = useQuery({
    queryKey: ['settings-schools', role],
    queryFn: () => fetchAllSchools(role),
    enabled: Boolean(profile?.uid),
  });
  const mySchool = (schoolsQuery.data ?? []).find((s) => s.id === profile?.schoolId) ?? null;
  const discoveryCheck = profile
    ? validateDiscoveryAcademicInfo(profile, mySchool)
    : { valid: false, reason: 'Profile is still loading.' };

  const updateSetting = async (patch: Record<string, unknown>) => {
    if (!profile) return;
    if (patch.allowDiscovery === true) {
      const check = validateDiscoveryAcademicInfo(profile, mySchool);
      if (!check.valid) {
        toast.error(check.reason ?? 'Complete your university and department before enabling discovery.');
        return;
      }
    }
    try {
      const res = await updateMyPreferences(profile.uid, patch);
      void queryClient.invalidateQueries({ queryKey: ['global-search'] });
      toast.success(
        res.queued
          ? 'Saved offline. Will sync automatically when reconnected.'
          : 'Settings updated.'
      );
    } catch (err) {
      toast.error(getFriendlyErrorMessage(err));
    }
  };

  return (
    <AppLayout>
      <div className="mx-auto max-w-3xl space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Settings & Privacy</h1>
          <p className="text-sm text-muted-foreground">Manage your appearance, messaging privacy, and discovery controls.</p>
        </div>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Appearance</CardTitle>
              <CardDescription>Choose from 15 themes, font size, and layout density.</CardDescription>
            </div>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                resetToDefault();
                if (profile?.uid) {
                  void updateMyPreferences(profile.uid, { homeLayout: 'dashboard_first' }).catch(() => null);
                }
                toast.success('Appearance preferences reset to default.');
              }}
            >
              Reset to Default
            </Button>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="themePref">Theme</Label>
              <Select
                id="themePref"
                value={preference}
                onChange={(e) => setPreference(e.target.value as ThemePreference)}
              >
                <option value="system">System default</option>
                <option value="purple_dark">Purple Dark</option>
                <option value="midnight_blue">Midnight Blue</option>
                <option value="dark_indigo">Dark Indigo</option>
                <option value="emerald_night">Emerald Night</option>
                <option value="cyberpunk">Cyberpunk</option>
                <option value="ocean_deep">Ocean Deep</option>
                <option value="pure_white">Pure White</option>
                <option value="lavender_mist">Lavender Mist</option>
                <option value="mint_fresh">Mint Fresh</option>
                <option value="rose_blush">Rose Blush</option>
                <option value="gold_luxury">Gold Luxury</option>
                <option value="violet_galaxy">Violet Galaxy</option>
                <option value="graphite">Graphite</option>
                <option value="silver_cloud">Silver Cloud</option>
                <option value="burgundy">Burgundy</option>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="fontSize">Font Size</Label>
              <Select id="fontSize" value={fontSize} onChange={(e) => setFontSize(e.target.value as FontSizePreference)}>
                <option value="sm">Small</option>
                <option value="md">Medium (Default)</option>
                <option value="lg">Large</option>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="densityPref">Layout Density</Label>
              <Select id="densityPref" value={density} onChange={(e) => setDensity(e.target.value as DensityPreference)}>
                <option value="compact">Compact</option>
                <option value="comfortable">Comfortable</option>
                <option value="spacious">Spacious</option>
              </Select>
            </div>
            <div className="space-y-1.5 sm:col-span-3">
              <Label htmlFor="homeLayoutPref">Home Screen Layout</Label>
              <Select
                id="homeLayoutPref"
                value={profile?.homeLayout ?? homeLayout}
                onChange={(e) => {
                  const next = e.target.value as HomeLayoutPreference;
                  setHomeLayout(next);
                  void updateSetting({ homeLayout: next });
                }}
                className="max-w-sm"
              >
                <option value="chats_first">Chats First (Telegram-style recent chats &amp; unread)</option>
                <option value="dashboard_first">Dashboard First (Academic overview &amp; meetings)</option>
                <option value="hybrid">Hybrid Home (Recent chats + academic updates)</option>
              </Select>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Privacy & Student Safety</CardTitle>
            <CardDescription>Control who can view your profile and message you.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="space-y-1.5">
              <Label htmlFor="msgPriv">Who can message me</Label>
              <Select
                id="msgPriv"
                value={profile?.messagingPrivacy ?? 'school'}
                onChange={(e) => void updateSetting({ messagingPrivacy: e.target.value as MessagingPrivacy })}
                className="max-w-xs"
              >
                <option value="everyone">Everyone on StudyHub</option>
                <option value="school">Students from my school</option>
                <option value="connections">My accepted connections</option>
                <option value="nobody">Nobody</option>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="profVis">Profile visibility</Label>
              <Select
                id="profVis"
                value={profile?.profileVisibility ?? 'school'}
                onChange={(e) => void updateSetting({ profileVisibility: e.target.value as ProfileVisibility })}
                className="max-w-xs"
              >
                <option value="public">Public (Approved StudyHub students)</option>
                <option value="school">My School only</option>
                <option value="private">Private</option>
              </Select>
            </div>

            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium">Show my school on profile</p>
                <p className="text-xs text-muted-foreground">Display your school name in the student directory.</p>
              </div>
              <Switch
                checked={profile?.showSchool !== false}
                onCheckedChange={(v) => void updateSetting({ showSchool: v })}
              />
            </div>

            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium">Show online status</p>
                <p className="text-xs text-muted-foreground">Let peers see when you are active.</p>
              </div>
              <Switch
                checked={Boolean(profile?.onlineStatusPreference)}
                onCheckedChange={(v) => void updateSetting({ onlineStatusPreference: v })}
              />
            </div>

            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium">Show last seen</p>
                <p className="text-xs text-muted-foreground">Display your last active timestamp to peers.</p>
              </div>
              <Switch
                checked={profile?.lastSeenVisibility !== false}
                onCheckedChange={(v) => void updateSetting({ lastSeenVisibility: v })}
              />
            </div>

            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium">Read receipts</p>
                <p className="text-xs text-muted-foreground">Let others see when you have read their messages.</p>
              </div>
              <Switch
                checked={profile?.readReceipts !== false}
                onCheckedChange={(v) => void updateSetting({ readReceipts: v })}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="groupAddPriv">Who can add me to groups</Label>
              <Select
                id="groupAddPriv"
                value={profile?.groupAddPrivacy ?? 'school'}
                onChange={(e) => void updateSetting({ groupAddPrivacy: e.target.value as MessagingPrivacy })}
                className="max-w-xs"
              >
                <option value="everyone">Everyone on StudyHub</option>
                <option value="school">Students from my university</option>
                <option value="connections">My accepted connections</option>
                <option value="nobody">Nobody</option>
              </Select>
            </div>

            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium">Notification sounds</p>
                <p className="text-xs text-muted-foreground">Play sound alerts for incoming messages and meetings.</p>
              </div>
              <Switch
                checked={profile?.notificationSounds !== false}
                onCheckedChange={(v) => void updateSetting({ notificationSounds: v })}
              />
            </div>

            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium">Notification message previews</p>
                <p className="text-xs text-muted-foreground">Show message text inside push notifications (off hides private content).</p>
              </div>
              <Switch
                checked={profile?.notificationPreviews !== false}
                onCheckedChange={(v) => void updateSetting({ notificationPreviews: v })}
              />
            </div>

            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium">Message notifications</p>
                <p className="text-xs text-muted-foreground">Receive alerts for private and group messages.</p>
              </div>
              <Switch
                checked={profile?.messageNotifications !== false}
                onCheckedChange={(v) => void updateSetting({ messageNotifications: v })}
              />
            </div>

            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium">Meeting notifications</p>
                <p className="text-xs text-muted-foreground">Receive invitations and reminders for LiveKit meetings.</p>
              </div>
              <Switch
                checked={profile?.meetingNotifications !== false}
                onCheckedChange={(v) => void updateSetting({ meetingNotifications: v })}
              />
            </div>

            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium">Community &amp; academic notifications</p>
                <p className="text-xs text-muted-foreground">Receive alerts for announcements, polls, projects, and calendar events.</p>
              </div>
              <Switch
                checked={profile?.communityNotifications !== false}
                onCheckedChange={(v) => void updateSetting({ communityNotifications: v })}
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-medium">
                    {profile?.allowDiscovery !== false ? 'Visible / Discoverable in Explore' : 'Hidden / Not Discoverable'}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {profile?.allowDiscovery !== false
                      ? 'Visible only to students in your university and department (all academic years/batches).'
                      : 'Hidden from Explore, student search, and recommendations. Your account, projects, and chats are preserved.'}
                  </p>
                </div>
                <Switch
                  checked={profile?.allowDiscovery !== false}
                  onCheckedChange={(v) => void updateSetting({ allowDiscovery: v })}
                />
              </div>
              {!discoveryCheck.valid && (
                <p className="text-xs text-amber-400">
                  {discoveryCheck.reason}{' '}
                  <Link to="/app/profile" className="underline font-medium">
                    Update academic info
                  </Link>
                </p>
              )}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Account & Security</CardTitle>
            <CardDescription>Manage your password and active session.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-3">
            <Button
              variant="outline"
              onClick={() => {
                const email = profile?.email || requireAuth().currentUser?.email;
                if (!email) return;
                void sendPasswordResetEmail(requireAuth(), email)
                  .then(() => toast.success(`Password reset email sent to ${email}.`))
                  .catch((e) => toast.error(getFriendlyErrorMessage(e)));
              }}
            >
              Send Password Reset Email
            </Button>
            <Button variant="destructive" onClick={() => void logout()}>
              Sign Out
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-primary" />
                <CardTitle>Security Questions (Account Recovery)</CardTitle>
                <Badge variant={secStatusQuery.data?.configured ? 'secondary' : 'outline'}>
                  {secStatusQuery.data?.configured ? 'Configured (3)' : 'Not configured'}
                </Badge>
              </div>
              <CardDescription>
                Update your three recovery security questions after verifying your current password.
              </CardDescription>
            </div>
            {!secEditing && (
              <Button size="sm" variant="outline" onClick={() => setSecEditing(true)}>
                {secStatusQuery.data?.configured ? 'Update Questions' : 'Set Up Questions'}
              </Button>
            )}
          </CardHeader>
          {secEditing && (
            <CardContent>
              <form onSubmit={(e) => void handleSaveSecurityQuestions(e)} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="sec-current-pw">Current Password *</Label>
                  <Input
                    id="sec-current-pw"
                    type="password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="Verify your identity"
                    className="max-w-sm"
                  />
                </div>
                {secQuestions.map((entry, idx) => {
                  const otherSelected = new Set(
                    secQuestions.filter((_, i) => i !== idx).map((item) => item.questionId)
                  );
                  return (
                    <div key={idx} className="space-y-2 rounded-lg border border-border bg-secondary/20 p-3">
                      <div className="space-y-1">
                        <Label htmlFor={`settings-sec-q-${idx}`}>Security Question {idx + 1}</Label>
                        <Select
                          id={`settings-sec-q-${idx}`}
                          value={entry.questionId}
                          onChange={(e) => {
                            const nextId = e.target.value;
                            setSecQuestions((prev) =>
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
                        <Input
                          placeholder="Answer"
                          value={entry.answer}
                          onChange={(e) => {
                            const val = e.target.value;
                            setSecQuestions((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, answer: val } : item))
                            );
                          }}
                        />
                        <Input
                          placeholder="Confirm answer"
                          value={entry.confirmAnswer ?? ''}
                          onChange={(e) => {
                            const val = e.target.value;
                            setSecQuestions((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, confirmAnswer: val } : item))
                            );
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
                <div className="flex items-center gap-2">
                  <Button type="submit" disabled={secSaving}>
                    {secSaving && <Loader2 className="h-4 w-4 animate-spin" />}
                    Save Security Questions
                  </Button>
                  <Button type="button" variant="ghost" onClick={() => setSecEditing(false)} disabled={secSaving}>
                    Cancel
                  </Button>
                </div>
              </form>
            </CardContent>
          )}
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Blocked Users ({profile?.blockedUserIds?.length ?? 0})</CardTitle>
            <CardDescription>Unblock users you previously blocked.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {(profile?.blockedUserIds ?? []).length === 0 ? (
              <p className="text-xs text-muted-foreground">You have not blocked any users.</p>
            ) : (
              <>
                <Input
                  placeholder="Search blocked user IDs..."
                  value={blockedSearch}
                  onChange={(e) => setBlockedSearch(e.target.value)}
                  className="max-w-xs"
                />
                <div className="space-y-2">
                  {(profile?.blockedUserIds ?? [])
                    .filter((id) => !blockedSearch.trim() || id.toLowerCase().includes(blockedSearch.toLowerCase()))
                    .map((blockedUid) => (
                      <div key={blockedUid} className="flex items-center justify-between rounded-lg border border-border p-2.5 text-xs">
                        <span className="font-mono">{blockedUid}</span>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            if (!profile) return;
                            void unblockUser(profile.uid, blockedUid)
                              .then(() => toast.success('User unblocked.'))
                              .catch((err) => toast.error(getFriendlyErrorMessage(err)));
                          }}
                        >
                          Unblock
                        </Button>
                      </div>
                    ))}
                </div>
              </>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Active Sessions</CardTitle>
            <CardDescription>Current device session and authentication status.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5 text-sm">
              <p className="font-medium">
                {Capacitor.isNativePlatform()
                  ? `StudyHub Android App (${Capacitor.getPlatform()})`
                  : 'Web Browser Session'}
              </p>
              <p className="text-xs text-muted-foreground">
                Signed in as {profile?.email || profile?.fullName} · Persistent session enabled
              </p>
            </div>
            <Button variant="outline" size="sm" onClick={() => void logout()}>
              Sign Out This Device
            </Button>
          </CardContent>
        </Card>
      </div>
    </AppLayout>
  );
}
