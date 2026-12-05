import { useEffect, useState } from 'react';
import { Edit3, Loader2, Save, X } from 'lucide-react';
import { toast } from 'sonner';
import { AppLayout } from '@/components/layout/AppLayout';
import { useAuth } from '@/app/providers/AuthProvider';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { ACADEMIC_SECTIONS, BATCH_YEARS, ETHIOPIAN_DEPARTMENTS } from '@/constants/academics';
import { updateMyProfile } from '@/services/communityService';
import { getFriendlyErrorMessage } from '@/lib/utils/errors';
import { ROLE_LABELS } from '@/constants/roles';

export function ProfilePage() {
  const { profile, role } = useAuth();
  const [editing, setEditing] = useState(false);
  const [fullName, setFullName] = useState(profile?.fullName ?? '');
  const [username, setUsername] = useState(profile?.username ?? '');
  const [grade, setGrade] = useState(profile?.grade ?? '');
  const [department, setDepartment] = useState(profile?.department ?? '');
  const [section, setSection] = useState(profile?.section ?? '');
  const [bio, setBio] = useState(profile?.bio ?? '');
  const [location, setLocation] = useState(profile?.location ?? '');
  const [interestsText, setInterestsText] = useState((profile?.interests ?? []).join(', '));
  const [skillsText, setSkillsText] = useState((profile?.skills ?? []).join(', '));
  const [saving, setSaving] = useState(false);

  const syncFromProfile = () => {
    if (!profile) return;
    setFullName(profile.fullName ?? '');
    setUsername(profile.username ?? '');
    setGrade(profile.grade ?? '');
    setDepartment(profile.department ?? '');
    setSection(profile.section ?? '');
    setBio(profile.bio ?? '');
    setLocation(profile.location ?? '');
    setInterestsText((profile.interests ?? []).join(', '));
    setSkillsText((profile.skills ?? []).join(', '));
  };

  useEffect(() => {
    syncFromProfile();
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
        department: department.trim(),
        section: section.trim(),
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
      setEditing(false);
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
          <CardContent className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-6">
            <div className="flex items-center gap-4">
              <Avatar
                src={profile?.photoURL}
                name={profile?.fullName}
                size="xl"
                online={profile?.onlineStatusPreference}
              />
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-xl font-bold">{profile?.fullName}</h1>
                  <Badge>{ROLE_LABELS[role]}</Badge>
                </div>
                <p className="text-sm text-muted-foreground">
                  {profile?.username ? `@${profile.username} · ` : ''}
                  {profile?.schoolName || profile?.schoolId || 'Platform-wide'}
                  {profile?.grade ? ` · ${profile.grade}` : ''}
                  {profile?.department ? ` · ${profile.department}` : ''}
                  {profile?.section ? ` · ${profile.section}` : ''}
                </p>
              </div>
            </div>

            {!editing && (
              <Button variant="outline" onClick={() => setEditing(true)}>
                <Edit3 className="h-4 w-4" />
                Edit Profile
              </Button>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Academic & Collaboration Profile</CardTitle>
            <CardDescription>
              {editing
                ? 'Update your details and click Save Profile.'
                : 'Click Edit Profile above to modify your information.'}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {!editing ? (
              <div className="space-y-4 text-sm">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Biography</p>
                  <p className="mt-1">{profile?.bio || 'No biography added yet.'}</p>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Interests</p>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {(profile?.interests ?? []).length > 0 ? (
                        profile!.interests.map((t) => (
                          <Badge key={t} variant="secondary">
                            {t}
                          </Badge>
                        ))
                      ) : (
                        <span className="text-muted-foreground">None listed</span>
                      )}
                    </div>
                  </div>
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Skills</p>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {(profile?.skills ?? []).length > 0 ? (
                        profile!.skills.map((s) => (
                          <Badge key={s} variant="outline">
                            {s}
                          </Badge>
                        ))
                      ) : (
                        <span className="text-muted-foreground">None listed</span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSave} className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="pName">Full name</Label>
                    <Input id="pName" value={fullName} onChange={(e) => setFullName(e.target.value)} />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="pUsername">Username</Label>
                    <Input
                      id="pUsername"
                      placeholder="abebe.k"
                      value={username}
                      onChange={(e) => setUsername(e.target.value.toLowerCase())}
                    />
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="pGrade">Batch / Year</Label>
                    <Select id="pGrade" value={grade} onChange={(e) => setGrade(e.target.value)}>
                      <option value="">Select batch / year</option>
                      {BATCH_YEARS.map((yr) => (
                        <option key={yr} value={yr}>
                          {yr}
                        </option>
                      ))}
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="pDept">Department</Label>
                    <Select id="pDept" value={department} onChange={(e) => setDepartment(e.target.value)}>
                      <option value="">Select department</option>
                      {ETHIOPIAN_DEPARTMENTS.map((dept) => (
                        <option key={dept} value={dept}>
                          {dept}
                        </option>
                      ))}
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="pSec">Section</Label>
                    <Select id="pSec" value={section} onChange={(e) => setSection(e.target.value)}>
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
                <div className="flex flex-wrap gap-2">
                  <Button type="submit" disabled={saving}>
                    {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                    Save Profile
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      syncFromProfile();
                      setEditing(false);
                    }}
                  >
                    <X className="h-4 w-4" />
                    Cancel
                  </Button>
                </div>
              </form>
            )}
          </CardContent>
        </Card>
      </div>
    </AppLayout>
  );
}
