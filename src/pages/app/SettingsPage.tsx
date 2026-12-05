import { toast } from 'sonner';
import { AppLayout } from '@/components/layout/AppLayout';
import { useAuth } from '@/app/providers/AuthProvider';
import { useThemeStore, type ThemePreference } from '@/stores/themeStore';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { updateMyProfile } from '@/services/communityService';
import { getFriendlyErrorMessage } from '@/lib/utils/errors';
import type { MessagingPrivacy, ProfileVisibility } from '@/types';

export function SettingsPage() {
  const { profile } = useAuth();
  const { preference, setPreference } = useThemeStore();

  const updateSetting = async (patch: Record<string, unknown>) => {
    if (!profile) return;
    try {
      await updateMyProfile(profile.uid, patch);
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
          <CardHeader>
            <CardTitle>Appearance</CardTitle>
            <CardDescription>Choose your preferred color theme.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            <Label htmlFor="themePref">Theme</Label>
            <Select
              id="themePref"
              value={preference}
              onChange={(e) => setPreference(e.target.value as ThemePreference)}
              className="max-w-xs"
            >
              <option value="system">System default</option>
              <option value="light">Light mode</option>
              <option value="dark">Dark Indigo</option>
              <option value="midnight">Midnight AMOLED</option>
              <option value="ocean">Ocean Blue</option>
              <option value="forest">Academic Forest</option>
              <option value="sunset">Sunset Amber</option>
            </Select>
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
                <p className="text-sm font-medium">Allow student directory discovery</p>
                <p className="text-xs text-muted-foreground">Appear in search and student discovery filters.</p>
              </div>
              <Switch
                checked={profile?.allowDiscovery !== false}
                onCheckedChange={(v) => void updateSetting({ allowDiscovery: v })}
              />
            </div>
          </CardContent>
        </Card>
      </div>
    </AppLayout>
  );
}
