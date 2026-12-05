import { useEffect, useState } from 'react';
import { Loader2, Save } from 'lucide-react';
import { toast } from 'sonner';
import { AppLayout } from '@/components/layout/AppLayout';
import { useAuth } from '@/app/providers/AuthProvider';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { updateMyProfile } from '@/services/communityService';
import { getFriendlyErrorMessage } from '@/lib/utils/errors';
import { ROLE_LABELS } from '@/constants/roles';

export function ProfilePage() {
  const { profile, role } = useAuth();
  const [fullName, setFullName] = useState(profile?.fullName ?? '');
  const [username, setUsername] = useState(profile?.username ?? '');
  const [grade, setGrade] = useState(profile?.grade ?? '');
  const [bio, setBio] = useState(profile?.bio ?? '');
  const [location, setLocation] = useState(profile?.location ?? '');
  const [interestsText, setInterestsText] = useState((profile?.interests ?? []).join(', '));
  const [skillsText, setSkillsText] = useState((profile?.skills ?? []).join(', '));
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!profile) return;
    setFullName(profile.fullName ?? '');
    setUsername(profile.username ?? '');
    setGrade(profile.grade ?? '');
    setBio(profile.bio ?? '');
    setLocation(profile.location ?? '');
    setInterestsText((profile.interests ?? []).join(', '));
    setSkillsText((profile.skills ?? []).join(', '));
  }, [profile]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    if (!fullName.trim()) {
      toast.error('Full name cannot be empty.');
      return;
    }
    const cleanUsername = username.trim().toLowerCase();
    if (cleanUsername && !/^[a-z0-9._-]{2,40}$/.test(cleanUsername)) {
      toast.error('Username must be 2–40 characters (lowercase letters, numbers, ., _, -).');
      return;
    }
    setSaving(true);
    try {
      await updateMyProfile(profile.uid, {
        fullName: fullName.trim(),
        ...(cleanUsername ? { username: cleanUsername } : {}),
        grade: grade.trim(),
        bio: bio.trim(),
        location: location.trim(),
        interests: interestsText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        skills: skillsText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      });
      toast.success('Profile updated.');
    } catch (err) {
      toast.error(getFriendlyErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppLayout>
      <div className="mx-auto max-w-3xl space-y-6">
        <Card>
          <CardContent className="flex flex-col sm:flex-row items-start sm:items-center gap-4 p-6">
            <Avatar src={profile?.photoURL} name={profile?.fullName} size="xl" online={profile?.onlineStatusPreference} />
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl font-bold">{profile?.fullName}</h1>
                <Badge>{ROLE_LABELS[role]}</Badge>
              </div>
              <p className="text-sm text-muted-foreground">
                @{profile?.username} · {profile?.schoolName || profile?.schoolId}
              </p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Academic & Collaboration Profile</CardTitle>
            <CardDescription>Keep your academic interests and skills up to date for study groups and projects.</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSave} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label htmlFor="pName">Full name</Label>
                  <Input id="pName" value={fullName} onChange={(e) => setFullName(e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="pUsername">Username</Label>
                  <Input
                    id="pUsername"
                    placeholder="jordan.taylor"
                    value={username}
                    onChange={(e) => setUsername(e.target.value.toLowerCase())}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="pGrade">Grade / Level</Label>
                  <Input id="pGrade" value={grade} onChange={(e) => setGrade(e.target.value)} />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="pLocation">Location (optional)</Label>
                <Input id="pLocation" value={location} onChange={(e) => setLocation(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="pBio">Biography</Label>
                <Textarea id="pBio" value={bio} onChange={(e) => setBio(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="pInterests">Academic Interests (comma-separated)</Label>
                <Input id="pInterests" value={interestsText} onChange={(e) => setInterestsText(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="pSkills">Skills (comma-separated)</Label>
                <Input id="pSkills" value={skillsText} onChange={(e) => setSkillsText(e.target.value)} />
              </div>
              <Button type="submit" disabled={saving}>
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                Save profile
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </AppLayout>
  );
}
