import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Bell, Camera, ChevronRight, Edit3, Loader2, LogOut, Palette, Save, Shield, Upload, X } from 'lucide-react';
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
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { ACADEMIC_SECTIONS, BATCH_YEARS, ETHIOPIAN_DEPARTMENTS } from '@/constants/academics';
import { updateMyProfile } from '@/services/communityService';
import { fetchVisibleProjects } from '@/services/collaborationService';
import { fetchCalendarEvents } from '@/services/productivityService';
import { uploadFileToStorage } from '@/lib/storage/upload';
import { isUserOnline, useNow } from '@/lib/utils/presence';
import { getFriendlyErrorMessage } from '@/lib/utils/errors';
import { ROLE_LABELS } from '@/constants/roles';

export function ProfilePage() {
  const { profile, role, refreshAuth, logout } = useAuth();
  const now = useNow(30_000);
  const projectsQuery = useQuery({
    queryKey: ['profile-projects-count', profile?.schoolId, profile?.uid, role],
    enabled: Boolean(profile?.uid),
    queryFn: () => fetchVisibleProjects(profile?.schoolId, profile?.uid, role),
  });
  const eventsQuery = useQuery({
    queryKey: ['profile-events-count', profile?.schoolId, profile?.uid],
    enabled: Boolean(profile?.uid),
    queryFn: () => fetchCalendarEvents(profile?.schoolId, profile?.uid),
  });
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
  const [pendingPhotoFile, setPendingPhotoFile] = useState<File | null>(null);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);

  const clearPendingPhoto = () => {
    setPendingPhotoFile(null);
    setPhotoPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
  };

  const stopCamera = () => {
    if (cameraStreamRef.current) {
      cameraStreamRef.current.getTracks().forEach((t) => t.stop());
      cameraStreamRef.current = null;
    }
    setCameraOpen(false);
  };

  useEffect(() => {
    return () => {
      if (cameraStreamRef.current) {
        cameraStreamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const handleSelectPhotoFile = (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast.error('Please select a valid image file.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error('Profile picture must be 5 MB or smaller.');
      return;
    }
    setPendingPhotoFile(file);
    setPhotoPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return URL.createObjectURL(file);
    });
  };

  const handleOpenCamera = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      cameraInputRef.current?.click();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 640 } },
        audio: false,
      });
      cameraStreamRef.current = stream;
      setCameraOpen(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play().catch(() => null);
        }
      }, 50);
    } catch {
      cameraInputRef.current?.click();
    }
  };

  const handleCapturePhoto = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) {
      toast.error('Camera is still initializing.');
      return;
    }
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          toast.error('Failed to capture photo.');
          return;
        }
        const capturedFile = new File([blob], `profile-${Date.now()}.jpg`, { type: 'image/jpeg' });
        handleSelectPhotoFile(capturedFile);
        stopCamera();
      },
      'image/jpeg',
      0.9
    );
  };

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
    clearPendingPhoto();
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
      let uploadedPhotoURL: string | undefined;
      if (pendingPhotoFile) {
        const uploaded = await uploadFileToStorage(pendingPhotoFile, `avatars/${profile.uid}`);
        uploadedPhotoURL = uploaded.url;
      }

      await updateMyProfile(profile.uid, {
        fullName: fullName.trim(),
        ...(cleanUsername ? { username: cleanUsername } : {}),
        ...(uploadedPhotoURL ? { photoURL: uploadedPhotoURL } : {}),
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
      clearPendingPhoto();
      await refreshAuth();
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
                src={photoPreviewUrl || profile?.photoURL}
                name={profile?.fullName}
                size="xl"
                online={isUserOnline(profile, now)}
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

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Card>
            <CardContent className="p-4">
              <p className="text-xs text-muted-foreground">Connections</p>
              <p className="text-2xl font-bold">{(profile?.connectionIds ?? []).length}</p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <p className="text-xs text-muted-foreground">Projects</p>
              <p className="text-2xl font-bold">{(projectsQuery.data ?? []).length}</p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <p className="text-xs text-muted-foreground">Events & Reminders</p>
              <p className="text-2xl font-bold">{(eventsQuery.data ?? []).length}</p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <p className="text-xs text-muted-foreground">Skills & Interests</p>
              <p className="text-2xl font-bold">
                {(profile?.skills ?? []).length + (profile?.interests ?? []).length}
              </p>
            </CardContent>
          </Card>
        </div>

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
                <div className="flex flex-col sm:flex-row sm:items-center gap-4 rounded-xl border border-border bg-secondary/20 p-4">
                  <Avatar src={photoPreviewUrl || profile?.photoURL} name={profile?.fullName} size="lg" />
                  <div className="space-y-2 flex-1">
                    <p className="text-sm font-medium">Profile Picture</p>
                    <p className="text-xs text-muted-foreground">
                      Choose an image from your device or take a photo directly with your camera (max 5 MB).
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          handleSelectPhotoFile(e.target.files?.[0]);
                          e.target.value = '';
                        }}
                      />
                      <input
                        ref={cameraInputRef}
                        type="file"
                        accept="image/*"
                        capture="user"
                        className="hidden"
                        onChange={(e) => {
                          handleSelectPhotoFile(e.target.files?.[0]);
                          e.target.value = '';
                        }}
                      />
                      <Button type="button" size="sm" variant="outline" onClick={() => fileInputRef.current?.click()}>
                        <Upload className="h-4 w-4" />
                        Choose from File
                      </Button>
                      <Button type="button" size="sm" variant="outline" onClick={() => void handleOpenCamera()}>
                        <Camera className="h-4 w-4" />
                        Direct Camera
                      </Button>
                      {pendingPhotoFile && (
                        <Button type="button" size="sm" variant="ghost" onClick={clearPendingPhoto}>
                          <X className="h-4 w-4" />
                          Reset Photo
                        </Button>
                      )}
                    </div>
                  </div>
                </div>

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

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Account &amp; Settings</CardTitle>
            <CardDescription>Manage appearance, privacy, notifications, and security.</CardDescription>
          </CardHeader>
          <CardContent className="divide-y divide-border p-0">
            {[
              { label: 'Appearance & Home Layout', desc: '15 themes, font size, density & layout', to: '/app/settings', icon: Palette },
              { label: 'Privacy & Safety', desc: 'Online status, read receipts & blocked users', to: '/app/settings', icon: Shield },
              { label: 'Notification Settings', desc: 'Sounds, previews & category alerts', to: '/app/settings', icon: Bell },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.label}
                  to={item.to}
                  className="flex items-center justify-between gap-3 px-6 py-3.5 hover:bg-secondary/50 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-medium">{item.label}</p>
                      <p className="text-xs text-muted-foreground truncate">{item.desc}</p>
                    </div>
                  </div>
                  <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />
                </Link>
              );
            })}
            <button
              type="button"
              onClick={() => void logout()}
              className="flex w-full items-center justify-between gap-3 px-6 py-3.5 text-left text-destructive hover:bg-destructive/10 transition-colors"
            >
              <div className="flex items-center gap-3">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-destructive/10 text-destructive">
                  <LogOut className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-sm font-medium">Sign Out</p>
                  <p className="text-xs text-muted-foreground">End your current session on this device</p>
                </div>
              </div>
              <ChevronRight className="h-4 w-4 shrink-0" />
            </button>
          </CardContent>
        </Card>

        <Dialog open={cameraOpen} onOpenChange={(next) => { if (!next) stopCamera(); }}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Take Profile Photo</DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              <div className="overflow-hidden rounded-xl border border-border bg-black aspect-square max-h-80 mx-auto flex items-center justify-center">
                <video ref={videoRef} autoPlay playsInline muted className="h-full w-full object-cover" />
              </div>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={stopCamera}>
                  Cancel
                </Button>
                <Button type="button" onClick={handleCapturePhoto}>
                  <Camera className="h-4 w-4" />
                  Capture Photo
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      </div>
    </AppLayout>
  );
}
