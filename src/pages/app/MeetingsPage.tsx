import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { LiveKitRoom, VideoConference } from '@livekit/components-react';
import '@livekit/components-styles';
import { ExternalLink, Loader2, Phone, PhoneOff, Plus, Video, VideoOff } from 'lucide-react';
import { toast } from 'sonner';
import { AppLayout } from '@/components/layout/AppLayout';
import { useAuth } from '@/app/providers/AuthProvider';
import { isAdminRole } from '@/constants/roles';
import { isLiveKitConfigured } from '@/lib/firebase/config';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import {
  callCreateMeeting,
  callDeleteMeeting,
  callEndMeeting,
  callGenerateLiveKitToken,
  fetchMeetings,
} from '@/services/communicationService';
import { formatDateTime } from '@/lib/utils/dates';
import { getFriendlyErrorMessage } from '@/lib/utils/errors';

export function MeetingsPage() {
  const { profile, role } = useAuth();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [scope, setScope] = useState<'global' | 'school'>(role === 'super_admin' ? 'global' : 'school');

  useEffect(() => {
    if (role === 'super_admin') {
      setScope('global');
    } else {
      setScope('school');
    }
  }, [role]);
  const [scheduledAt, setScheduledAt] = useState('');
  const [duration, setDuration] = useState(45);
  const [creating, setCreating] = useState(false);

  const [activeToken, setActiveToken] = useState<string | null>(null);
  const [activeProvider, setActiveProvider] = useState<'livekit' | 'vdo' | null>(null);
  const [activeRoomName, setActiveRoomName] = useState<string | null>(null);
  const [activeIsHost, setActiveIsHost] = useState(false);
  const [activeMeetingId, setActiveMeetingId] = useState<string | null>(null);
  const [joiningId, setJoiningId] = useState<string | null>(null);
  const [videoServer, setVideoServer] = useState<'p2p' | 'sfu'>('p2p');
  const [callMode, setCallMode] = useState<'video' | 'audio'>('video');
  const fallbackTriggeredRef = useRef(false);
  const connectedRef = useRef(false);

  // Fast 3.5-second timeout if LiveKit WebSocket/ICE hangs instead of waiting minutes
  useEffect(() => {
    if (activeProvider !== 'livekit' || connectedRef.current) return;
    const timer = setTimeout(() => {
      if (!connectedRef.current && !fallbackTriggeredRef.current) {
        fallbackTriggeredRef.current = true;
        toast.info('LiveKit connection timed out; switching to fast video room...');
        setActiveProvider('vdo');
        setActiveToken(null);
        setActiveRoomName((prev) => prev || (activeMeetingId ? `studyhub-${activeMeetingId}` : 'studyhub-room'));
      }
    }, 3500);
    return () => clearTimeout(timer);
  }, [activeProvider, activeMeetingId]);

  const meetingsQuery = useQuery({
    queryKey: ['meetings', profile?.uid, profile?.schoolId, role],
    queryFn: () => fetchMeetings(profile!.uid, profile?.schoolId, role),
    enabled: Boolean(profile?.uid),
  });

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !scheduledAt) return;
    setCreating(true);
    try {
      await callCreateMeeting({
        title: title.trim(),
        description: description.trim(),
        scope: role === 'super_admin' ? scope : 'school',
        scheduledAt: new Date(scheduledAt).toISOString(),
        duration,
      });
      toast.success('Meeting scheduled and users notified!');
      setOpen(false);
      setTitle('');
      setDescription('');
      void qc.invalidateQueries({ queryKey: ['meetings'] });
    } catch (err) {
      toast.error(getFriendlyErrorMessage(err));
    } finally {
      setCreating(false);
    }
  };

  const requestMediaPermissions = async (mode: 'video' | 'audio' = 'video') => {
    if (!navigator.mediaDevices?.getUserMedia) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: mode === 'video' });
      stream.getTracks().forEach((t) => t.stop());
    } catch {
      try {
        const audioOnly = await navigator.mediaDevices.getUserMedia({ audio: true });
        audioOnly.getTracks().forEach((t) => t.stop());
      } catch {
        toast.info('Please allow camera and microphone access in your device settings for the meeting.');
      }
    }
  };

  const handleJoin = async (
    meetingId: string,
    hostId?: string,
    fallbackRoomName?: string,
    mode: 'video' | 'audio' = 'video'
  ) => {
    setJoiningId(meetingId);
    setCallMode(mode);
    fallbackTriggeredRef.current = false;
    connectedRef.current = false;
    void requestMediaPermissions(mode);

    // If LiveKit is not configured and we already have the room name, open immediately
    // while updating meeting status in the background so users don't wait on a cold API call.
    if (!isLiveKitConfigured && fallbackRoomName) {
      setActiveRoomName(fallbackRoomName);
      setActiveMeetingId(meetingId);
      setActiveIsHost(Boolean(hostId && hostId === profile?.uid));
      setActiveProvider('vdo');
      setActiveToken(null);
      setJoiningId(null);

      void callGenerateLiveKitToken(meetingId)
        .then(() => qc.invalidateQueries({ queryKey: ['meetings'] }))
        .catch(() => null);
      return;
    }

    try {
      const tokenPromise = callGenerateLiveKitToken(meetingId);
      const res = fallbackRoomName
        ? await Promise.race([
            tokenPromise,
            new Promise<never>((_, reject) =>
              setTimeout(() => reject(new Error('Token request timed out')), 3500)
            ),
          ])
        : await tokenPromise;

      setActiveRoomName(res.roomName || fallbackRoomName || `studyhub-${meetingId}`);
      setActiveMeetingId(meetingId);
      setActiveIsHost(Boolean(res.isHost || (hostId && hostId === profile?.uid)));
      if (res.provider === 'livekit' && res.token && isLiveKitConfigured) {
        setActiveProvider('livekit');
        setActiveToken(res.token);
      } else {
        setActiveProvider('vdo');
        setActiveToken(null);
      }
      void qc.invalidateQueries({ queryKey: ['meetings'] });
    } catch (err) {
      if (fallbackRoomName) {
        setActiveRoomName(fallbackRoomName);
        setActiveMeetingId(meetingId);
        setActiveIsHost(Boolean(hostId && hostId === profile?.uid));
        setActiveProvider('vdo');
        setActiveToken(null);
      } else {
        toast.error(getFriendlyErrorMessage(err));
      }
    } finally {
      setJoiningId(null);
    }
  };

  const leaveRoom = () => {
    fallbackTriggeredRef.current = false;
    connectedRef.current = false;
    setActiveToken(null);
    setActiveProvider(null);
    setActiveRoomName(null);
    setActiveIsHost(false);
    setActiveMeetingId(null);
    setVideoServer('p2p');
    setCallMode('video');
  };

  const getEmbedRoomUrl = (roomName: string, isHost: boolean) => {
    const cleanRoom = `StudyHub-${roomName.replace(/[^a-zA-Z0-9_-]/g, '')}`;
    const label = encodeURIComponent(profile?.fullName || (isHost ? 'Host' : 'Student'));
    const videoFlag = callMode === 'video' ? '1' : '0';
    if (videoServer === 'sfu') {
      return `https://sfu.mirotalk.com/join?room=${cleanRoom}&name=${label}&audio=1&video=${videoFlag}&notify=0`;
    }
    return `https://p2p.mirotalk.com/join/${cleanRoom}?name=${label}&audio=1&video=${videoFlag}&notify=0`;
  };

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Voice & Video Meetings</h1>
            <p className="text-sm text-muted-foreground">
              Join live study sessions and announcements scheduled by Super Admin and University Admins.
            </p>
          </div>
          {isAdminRole(role) && (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                disabled={creating}
                onClick={async () => {
                  setCreating(true);
                  try {
                    const res = (await callCreateMeeting({
                      title: `${profile?.fullName || 'Admin'}'s Live Session`,
                      description: 'Instant hosted meeting',
                      scope: role === 'super_admin' ? 'global' : 'school',
                      scheduledAt: new Date().toISOString(),
                      duration: 60,
                    })) as { meetingId?: string; roomName?: string };
                    toast.success('Live meeting hosted!');
                    void qc.invalidateQueries({ queryKey: ['meetings'] });
                    if (res?.meetingId) {
                      void handleJoin(res.meetingId, profile?.uid, res.roomName);
                    }
                  } catch (err) {
                    toast.error(getFriendlyErrorMessage(err));
                  } finally {
                    setCreating(false);
                  }
                }}
              >
                <Video className="h-4 w-4" />
                Host Meeting
              </Button>
              <Dialog open={open} onOpenChange={setOpen}>
                <DialogTrigger asChild>
                  <Button>
                    <Plus className="h-4 w-4" />
                    Schedule Meeting
                  </Button>
                </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Schedule Meeting</DialogTitle>
                </DialogHeader>
                <form onSubmit={handleCreate} className="space-y-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="mTitle">Meeting Title</Label>
                    <Input id="mTitle" value={title} onChange={(e) => setTitle(e.target.value)} required />
                  </div>
                  {role === 'super_admin' && (
                    <div className="space-y-1.5">
                      <Label htmlFor="mScope">Audience</Label>
                      <Select
                        id="mScope"
                        value={scope}
                        onChange={(e) => setScope(e.target.value as 'global' | 'school')}
                      >
                        <option value="global">Global (All Universities)</option>
                        <option value="school">My University only</option>
                      </Select>
                    </div>
                  )}
                  <div className="space-y-1.5">
                    <Label htmlFor="mDesc">Description (optional)</Label>
                    <Input id="mDesc" value={description} onChange={(e) => setDescription(e.target.value)} />
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="mDate">Date & Time</Label>
                      <Input
                        id="mDate"
                        type="datetime-local"
                        value={scheduledAt}
                        onChange={(e) => setScheduledAt(e.target.value)}
                        required
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="mDur">Duration (mins)</Label>
                      <Input
                        id="mDur"
                        type="number"
                        min={10}
                        max={240}
                        value={duration}
                        onChange={(e) => setDuration(Number(e.target.value))}
                      />
                    </div>
                  </div>
                  <Button type="submit" className="w-full" disabled={creating}>
                    {creating && <Loader2 className="h-4 w-4 animate-spin" />}
                    Create Meeting
                  </Button>
                </form>
              </DialogContent>
            </Dialog>
            </div>
          )}
        </div>

        {activeProvider === 'livekit' && activeToken && isLiveKitConfigured ? (
          <Card className="overflow-hidden">
            <CardHeader className="flex flex-row items-center justify-between border-b border-border py-3">
              <CardTitle className="text-base">Live Meeting Room</CardTitle>
              <Button size="sm" variant="destructive" onClick={leaveRoom}>
                <PhoneOff className="h-4 w-4" />
                Leave Room
              </Button>
            </CardHeader>
            <div className="h-[540px] bg-black" data-lk-theme="default">
              <LiveKitRoom
                token={activeToken}
                serverUrl={import.meta.env.VITE_LIVEKIT_URL}
                connect
                video={callMode === 'video'}
                audio
                onConnected={() => {
                  connectedRef.current = true;
                }}
                onError={() => {
                  fallbackTriggeredRef.current = true;
                  toast.info('LiveKit unavailable; opening video room...');
                  setActiveProvider('vdo');
                  setActiveToken(null);
                  setActiveRoomName((prev) => prev || (activeMeetingId ? `studyhub-${activeMeetingId}` : 'studyhub-room'));
                }}
                onDisconnected={() => {
                  if (connectedRef.current && !fallbackTriggeredRef.current) {
                    leaveRoom();
                  } else if (!fallbackTriggeredRef.current) {
                    fallbackTriggeredRef.current = true;
                    setActiveProvider('vdo');
                    setActiveToken(null);
                  }
                }}
              >
                <VideoConference />
              </LiveKitRoom>
            </div>
          </Card>
        ) : activeProvider === 'vdo' && activeRoomName ? (
          <Card className="overflow-hidden">
            <CardHeader className="flex flex-row items-center justify-between border-b border-border py-3">
              <div className="flex items-center gap-2">
                <CardTitle className="text-base">Live Meeting Room</CardTitle>
                {activeIsHost && <Badge variant="success">Host</Badge>}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setCallMode((prev) => (prev === 'video' ? 'audio' : 'video'))}
                >
                  {callMode === 'video' ? <VideoOff className="h-4 w-4" /> : <Video className="h-4 w-4" />}
                  {callMode === 'video' ? 'Audio Only' : 'Enable Video'}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setVideoServer((prev) => (prev === 'p2p' ? 'sfu' : 'p2p'))}
                >
                  {videoServer === 'p2p' ? 'Switch to SFU Server' : 'Switch to P2P Server'}
                </Button>
                <a href={getEmbedRoomUrl(activeRoomName, activeIsHost)} target="_blank" rel="noreferrer">
                  <Button size="sm" variant="outline">
                    <ExternalLink className="h-4 w-4" />
                    Open in Tab
                  </Button>
                </a>
                <Button size="sm" variant="destructive" onClick={leaveRoom}>
                  <PhoneOff className="h-4 w-4" />
                  Leave Room
                </Button>
              </div>
            </CardHeader>
            <div className="h-[540px] bg-black">
              <iframe
                key={`${videoServer}-${callMode}`}
                title="Live Meeting"
                src={getEmbedRoomUrl(activeRoomName, activeIsHost)}
                allow="camera *; microphone *; display-capture *; fullscreen *; autoplay *; clipboard-write *; speaker-selection *"
                allowFullScreen
                className="h-full w-full border-0"
              />
            </div>
          </Card>
        ) : (meetingsQuery.data ?? []).length === 0 ? (
          <EmptyState
            icon={Video}
            title="No meetings scheduled"
            description="Meetings scheduled by administrators will appear here."
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {(meetingsQuery.data ?? []).map((m) => (
              <Card key={m.id}>
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5">
                      <Badge variant={m.status === 'live' ? 'success' : 'secondary'} className="capitalize">
                        {m.status}
                      </Badge>
                      {m.scope && (
                        <Badge variant="outline" className="capitalize text-[10px]">
                          {m.scope}
                        </Badge>
                      )}
                    </div>
                    <span className="text-xs text-muted-foreground">{m.duration} min</span>
                  </div>
                  <CardTitle className="mt-2 text-base">{m.title}</CardTitle>
                  <CardDescription>{formatDateTime(m.scheduledAt)}</CardDescription>
                </CardHeader>
                <CardContent className="flex items-center gap-2">
                  {m.status !== 'ended' && (
                    <>
                      <Button
                        size="sm"
                        className="flex-1"
                        disabled={joiningId === m.id}
                        onClick={() => void handleJoin(m.id, m.hostId, m.liveKitRoomName, 'video')}
                      >
                        {joiningId === m.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Video className="h-3.5 w-3.5" />}
                        {m.status === 'scheduled' && (m.hostId === profile?.uid || isAdminRole(role))
                          ? 'Start Video'
                          : 'Video'}
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={joiningId === m.id}
                        onClick={() => void handleJoin(m.id, m.hostId, m.liveKitRoomName, 'audio')}
                        title="Fast voice call"
                      >
                        <Phone className="h-3.5 w-3.5" />
                        Voice
                      </Button>
                    </>
                  )}
                  {(m.hostId === profile?.uid || role === 'super_admin') && m.status !== 'ended' && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        void callEndMeeting(m.id).then(() => {
                          toast.success('Meeting ended.');
                          if (activeMeetingId === m.id) setActiveToken(null);
                          void qc.invalidateQueries({ queryKey: ['meetings'] });
                        })
                      }
                    >
                      End
                    </Button>
                  )}
                  {role === 'super_admin' && (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-destructive"
                      onClick={() => {
                        if (!window.confirm(`Delete meeting "${m.title}"?`)) return;
                        void callDeleteMeeting(m.id)
                          .then(() => {
                            toast.success('Meeting deleted.');
                            void qc.invalidateQueries({ queryKey: ['meetings'] });
                          })
                          .catch((e) => toast.error(getFriendlyErrorMessage(e)));
                      }}
                    >
                      Delete
                    </Button>
                  )}
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>
    </AppLayout>
  );
}
