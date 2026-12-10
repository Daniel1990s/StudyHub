import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { sendPasswordResetEmail } from 'firebase/auth';
import { toast } from 'sonner';
import { AppLayout } from '@/components/layout/AppLayout';
import { useAuth } from '@/app/providers/AuthProvider';
import { requireAuth } from '@/lib/firebase/config';
import { useThemeStore, type DensityPreference, type FontSizePreference, type ThemePreference } from '@/stores/themeStore';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { fetchAllSchools } from '@/services/adminService';
import { updateMyProfile, validateDiscoveryAcademicInfo } from '@/services/communityService';
import { getFriendlyErrorMessage } from '@/lib/utils/errors';
import type { MessagingPrivacy, ProfileVisibility } from '@/types';

export function SettingsPage() {
  const { profile, role, refreshAuth, logout } = useAuth();
  const queryClient = useQueryClient();
  const { preference, setPreference, fontSize, setFontSize, density, setDensity, resetToDefault } = useThemeStore();
  const [blockedSearch, setBlockedSearch] = useState('');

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
      await updateMyProfile(profile.uid, patch);
      await refreshAuth();
      void queryClient.invalidateQueries({ queryKey: ['global-search'] });
      toast.success('Privacy preference updated.');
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
            <Button size="sm" variant="outline" onClick={() => { resetToDefault(); toast.success('Appearance reset to default.'); }}>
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
                <option value="comfortable">Comfortable</option>
                <option value="compact">Compact</option>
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
                          onClick={() =>
                            void updateSetting({
                              blockedUserIds: (profile?.blockedUserIds ?? []).filter((id) => id !== blockedUid),
                            })
                          }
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
      </div>
    </AppLayout>
  );
}
