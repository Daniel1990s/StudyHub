import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BarChart3, Check, Megaphone, Pencil, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { AppLayout } from '@/components/layout/AppLayout';
import { useAuth } from '@/app/providers/AuthProvider';
import { isAdminRole } from '@/constants/roles';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import {
  createAnnouncement,
  createPoll,
  deleteAnnouncement,
  deletePoll,
  fetchAnnouncements,
  fetchMyPollVotes,
  fetchPolls,
  updateAnnouncement,
  updatePoll,
  voteInPoll,
} from '@/services/productivityService';
import { formatRelativeTime } from '@/lib/utils/dates';
import { getFriendlyErrorMessage } from '@/lib/utils/errors';
import type { Announcement, Poll } from '@/types';

export function AnnouncementsPage() {
  const { profile, role } = useAuth();
  const qc = useQueryClient();
  const [annOpen, setAnnOpen] = useState(false);
  const [pollOpen, setPollOpen] = useState(false);

  const [editingAnn, setEditingAnn] = useState<Announcement | null>(null);
  const [annTitle, setAnnTitle] = useState('');
  const [annContent, setAnnContent] = useState('');
  const [annScope, setAnnScope] = useState<'global' | 'school'>(role === 'super_admin' ? 'global' : 'school');
  const [annPriority, setAnnPriority] = useState<'normal' | 'important' | 'urgent'>('normal');

  const [editingPoll, setEditingPoll] = useState<Poll | null>(null);
  const [pollTitle, setPollTitle] = useState('');
  const [pollOptions, setPollOptions] = useState('Option A\nOption B\nOption C');
  const [pollClosed, setPollClosed] = useState(false);

  const annQuery = useQuery({
    queryKey: ['announcements', profile?.schoolId],
    queryFn: () => fetchAnnouncements(profile?.schoolId),
  });
  const pollsQuery = useQuery({
    queryKey: ['polls', profile?.schoolId],
    queryFn: () => fetchPolls(profile?.schoolId),
  });
  const pollIds = (pollsQuery.data ?? []).map((p) => p.id);
  const myPollVotesQuery = useQuery({
    queryKey: ['poll-votes', profile?.uid, pollIds.join(',')],
    enabled: Boolean(profile?.uid) && pollIds.length > 0,
    queryFn: () => fetchMyPollVotes(pollIds, profile!.uid),
  });

  const canManageAnnouncement = (a: Announcement) =>
    role === 'super_admin' ||
    (role === 'school_admin' && a.scope === 'school' && a.schoolId === profile?.schoolId) ||
    (role === 'department_admin' &&
      a.scope === 'school' &&
      a.schoolId === profile?.schoolId &&
      Boolean(profile?.department) &&
      (a.department ?? '').trim().toLowerCase() === profile!.department!.trim().toLowerCase());

  const canManagePoll = (p: Poll) =>
    role === 'super_admin' ||
    p.authorId === profile?.uid ||
    (role === 'school_admin' && p.scope === 'school' && p.schoolId === profile?.schoolId);

  const openCreateAnn = () => {
    setEditingAnn(null);
    setAnnTitle('');
    setAnnContent('');
    setAnnScope(role === 'super_admin' ? 'global' : 'school');
    setAnnPriority('normal');
    setAnnOpen(true);
  };

  const openEditAnn = (a: Announcement) => {
    setEditingAnn(a);
    setAnnTitle(a.title);
    setAnnContent(a.content);
    setAnnScope(a.scope === 'school' ? 'school' : 'global');
    setAnnPriority(a.priority);
    setAnnOpen(true);
  };

  const handleSaveAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !annTitle.trim() || !annContent.trim()) return;
    try {
      const effectiveScope = role === 'super_admin' ? annScope : 'school';
      if (editingAnn) {
        await updateAnnouncement(editingAnn.id, {
          title: annTitle.trim(),
          content: annContent.trim(),
          priority: annPriority,
          ...(role === 'department_admin'
            ? { scope: 'school', schoolId: profile.schoolId ?? null, department: profile.department ?? null }
            : role === 'super_admin'
              ? { scope: effectiveScope, schoolId: effectiveScope === 'school' ? (profile.schoolId ?? null) : null }
              : {}),
        });
        toast.success('Announcement updated.');
      } else {
        await createAnnouncement({
          title: annTitle.trim(),
          content: annContent.trim(),
          scope: effectiveScope,
          schoolId: effectiveScope === 'school' ? (profile.schoolId ?? null) : null,
          ...(role === 'department_admin' && profile.department ? { department: profile.department } : {}),
          authorId: profile.uid,
          authorName: profile.fullName,
          priority: annPriority,
        });
        toast.success('Announcement published.');
      }
      setAnnOpen(false);
      setEditingAnn(null);
      setAnnTitle('');
      setAnnContent('');
      void qc.invalidateQueries({ queryKey: ['announcements'] });
    } catch (err) {
      toast.error(getFriendlyErrorMessage(err));
    }
  };

  const handleDeleteAnnouncement = async (id: string) => {
    try {
      await deleteAnnouncement(id);
      toast.success('Announcement deleted.');
      void qc.invalidateQueries({ queryKey: ['announcements'] });
    } catch (err) {
      toast.error(getFriendlyErrorMessage(err));
    }
  };

  const openCreatePoll = () => {
    setEditingPoll(null);
    setPollTitle('');
    setPollOptions('Option A\nOption B\nOption C');
    setPollClosed(false);
    setPollOpen(true);
  };

  const openEditPoll = (p: Poll) => {
    setEditingPoll(p);
    setPollTitle(p.title);
    setPollOptions(p.options.map((o) => o.label).join('\n'));
    setPollClosed(Boolean(p.closed));
    setPollOpen(true);
  };

  const handleSavePoll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !pollTitle.trim()) return;
    const labels = pollOptions
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    if (labels.length < 2) {
      toast.error('Provide at least two poll options.');
      return;
    }
    try {
      if (editingPoll) {
        const updatedOptions = labels.map((label, idx) => {
          const existing = editingPoll.options[idx];
          return {
            id: existing?.id ?? `opt_${idx}`,
            label,
            votesCount: existing?.label === label ? (existing.votesCount ?? 0) : (existing?.votesCount ?? 0),
          };
        });
        await updatePoll(editingPoll.id, {
          title: pollTitle.trim(),
          options: updatedOptions,
          closed: pollClosed,
        });
        toast.success('Poll updated.');
      } else {
        await createPoll({
          title: pollTitle.trim(),
          optionLabels: labels,
          allowMultiple: false,
          scope: role === 'school_admin' && profile.schoolId ? 'school' : 'global',
          schoolId: profile.schoolId,
          authorId: profile.uid,
        });
        toast.success('Poll created.');
      }
      setPollOpen(false);
      setEditingPoll(null);
      setPollTitle('');
      void qc.invalidateQueries({ queryKey: ['polls'] });
    } catch (err) {
      toast.error(getFriendlyErrorMessage(err));
    }
  };

  const handleDeletePoll = async (id: string) => {
    try {
      await deletePoll(id);
      toast.success('Poll deleted.');
      void qc.invalidateQueries({ queryKey: ['polls'] });
    } catch (err) {
      toast.error(getFriendlyErrorMessage(err));
    }
  };

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Announcements & Polls</h1>
            <p className="text-sm text-muted-foreground">Official school/global updates and community polls.</p>
          </div>
          <div className="flex gap-2">
            <Dialog open={pollOpen} onOpenChange={(next) => { setPollOpen(next); if (!next) setEditingPoll(null); }}>
              <DialogTrigger asChild>
                <Button variant="outline" onClick={openCreatePoll}>
                  <BarChart3 className="h-4 w-4" />
                  New Poll
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>{editingPoll ? 'Edit Poll' : 'Create Community Poll'}</DialogTitle>
                </DialogHeader>
                <form onSubmit={handleSavePoll} className="space-y-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="pTitle">Question</Label>
                    <Input id="pTitle" value={pollTitle} onChange={(e) => setPollTitle(e.target.value)} required />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="pOpts">Options (one per line)</Label>
                    <Textarea id="pOpts" value={pollOptions} onChange={(e) => setPollOptions(e.target.value)} required />
                  </div>
                  {editingPoll && (
                    <label className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={pollClosed}
                        onChange={(e) => setPollClosed(e.target.checked)}
                      />
                      Close poll (stop new votes)
                    </label>
                  )}
                  <Button type="submit" className="w-full">
                    {editingPoll ? 'Update Poll' : 'Publish Poll'}
                  </Button>
                </form>
              </DialogContent>
            </Dialog>

            {isAdminRole(role) && (
              <Dialog open={annOpen} onOpenChange={(next) => { setAnnOpen(next); if (!next) setEditingAnn(null); }}>
                <DialogTrigger asChild>
                  <Button onClick={openCreateAnn}>
                    <Plus className="h-4 w-4" />
                    New Announcement
                  </Button>
                </DialogTrigger>
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle>{editingAnn ? 'Edit Announcement' : 'Publish Announcement'}</DialogTitle>
                  </DialogHeader>
                  <form onSubmit={handleSaveAnnouncement} className="space-y-4">
                    <div className="space-y-1.5">
                      <Label htmlFor="aTitle">Title</Label>
                      <Input id="aTitle" value={annTitle} onChange={(e) => setAnnTitle(e.target.value)} required />
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      {role === 'super_admin' && (
                        <div className="space-y-1.5">
                          <Label htmlFor="aScope">Scope</Label>
                          <Select
                            id="aScope"
                            value={annScope}
                            onChange={(e) => setAnnScope(e.target.value as 'global' | 'school')}
                          >
                            <option value="global">Global</option>
                            <option value="school">My School</option>
                          </Select>
                        </div>
                      )}
                      <div className="space-y-1.5">
                        <Label htmlFor="aPrio">Priority</Label>
                        <Select
                          id="aPrio"
                          value={annPriority}
                          onChange={(e) => setAnnPriority(e.target.value as 'normal' | 'important' | 'urgent')}
                        >
                          <option value="normal">Normal</option>
                          <option value="important">Important</option>
                          <option value="urgent">Urgent</option>
                        </Select>
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="aBody">Message</Label>
                      <Textarea
                        id="aBody"
                        value={annContent}
                        onChange={(e) => setAnnContent(e.target.value)}
                        required
                      />
                    </div>
                    <Button type="submit" className="w-full">
                      {editingAnn ? 'Update Announcement' : 'Publish'}
                    </Button>
                  </form>
                </DialogContent>
              </Dialog>
            )}
          </div>
        </div>

        <Tabs defaultValue="announcements">
          <TabsList>
            <TabsTrigger value="announcements">Announcements</TabsTrigger>
            <TabsTrigger value="polls">Polls</TabsTrigger>
          </TabsList>

          <TabsContent value="announcements" className="space-y-3">
            {(annQuery.data ?? []).length === 0 ? (
              <EmptyState
                icon={Megaphone}
                title="No announcements yet"
                description="Official school and platform announcements will appear here."
              />
            ) : (
              (annQuery.data ?? []).map((a) => (
                <Card key={a.id}>
                  <CardHeader className="pb-2">
                    <div className="flex items-center justify-between gap-2">
                      <CardTitle className="text-base">{a.title}</CardTitle>
                      <div className="flex items-center gap-1.5">
                        <Badge variant="outline" className="capitalize">
                          {a.scope}
                        </Badge>
                        <Badge variant={a.priority === 'urgent' ? 'destructive' : 'secondary'}>{a.priority}</Badge>
                        {canManageAnnouncement(a) && (
                          <>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7"
                              onClick={() => openEditAnn(a)}
                              aria-label="Edit announcement"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 text-destructive hover:text-destructive"
                              onClick={() => void handleDeleteAnnouncement(a.id)}
                              aria-label="Delete announcement"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </>
                        )}
                      </div>
                    </div>
                    <CardDescription>
                      {a.authorName} · {formatRelativeTime(a.createdAt)}
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <p className="text-sm whitespace-pre-wrap">{a.content}</p>
                  </CardContent>
                </Card>
              ))
            )}
          </TabsContent>

          <TabsContent value="polls" className="space-y-4">
            {(pollsQuery.data ?? []).length === 0 ? (
              <EmptyState icon={BarChart3} title="No active polls" description="Create a poll to gather student feedback." />
            ) : (
              (pollsQuery.data ?? []).map((poll) => (
                <Card key={poll.id}>
                  <CardHeader>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <CardTitle className="text-base">{poll.title}</CardTitle>
                        <CardDescription>
                          {poll.totalVotes ?? 0} total votes{poll.closed ? ' · Closed' : ''}
                        </CardDescription>
                      </div>
                      {canManagePoll(poll) && (
                        <div className="flex items-center gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7"
                            onClick={() => openEditPoll(poll)}
                            aria-label="Edit poll"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7 text-destructive hover:text-destructive"
                            onClick={() => void handleDeletePoll(poll.id)}
                            aria-label="Delete poll"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      )}
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-2">
                    {poll.options.map((opt) => {
                      const pct =
                        poll.totalVotes > 0 ? Math.round(((opt.votesCount ?? 0) / poll.totalVotes) * 100) : 0;
                      const myVotes = myPollVotesQuery.data?.[poll.id] ?? [];
                      const hasVoted = myVotes.length > 0;
                      const isChosen = myVotes.includes(opt.id);
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          disabled={hasVoted || poll.closed}
                          onClick={() => {
                            if (!profile) return;
                            void voteInPoll(poll.id, profile.uid, [opt.id])
                              .then(() => {
                                toast.success('Vote recorded!');
                                void qc.invalidateQueries({ queryKey: ['polls'] });
                                void qc.invalidateQueries({ queryKey: ['poll-votes'] });
                                void qc.invalidateQueries({ queryKey: ['dashboard-polls'] });
                                void qc.invalidateQueries({ queryKey: ['dashboard-poll-votes'] });
                              })
                              .catch((e) => toast.error(getFriendlyErrorMessage(e)));
                          }}
                          className={`relative w-full overflow-hidden rounded-lg border p-2.5 text-left transition-colors ${
                            isChosen
                              ? 'border-primary'
                              : 'border-border hover:bg-secondary/50'
                          } ${hasVoted || poll.closed ? 'cursor-default' : ''}`}
                        >
                          {pct > 0 && (
                            <div
                              className={`pointer-events-none absolute inset-y-0 left-0 transition-all duration-300 ${
                                isChosen ? 'bg-primary/20' : 'bg-primary/10'
                              }`}
                              style={{ width: `${pct}%` }}
                            />
                          )}
                          <div className="relative z-10 flex items-center justify-between text-sm">
                            <span className="inline-flex items-center gap-1.5 font-medium">
                              {isChosen && <Check className="h-3.5 w-3.5 shrink-0 text-primary" />}
                              <span>{opt.label}</span>
                            </span>
                            <span className={`text-xs ${isChosen ? 'font-semibold text-primary' : 'text-muted-foreground'}`}>
                              {opt.votesCount ?? 0} ({pct}%)
                            </span>
                          </div>
                          <div className="relative z-10 mt-1.5 h-1.5 w-full rounded-full bg-secondary overflow-hidden">
                            <div className="h-full bg-primary transition-all duration-300" style={{ width: `${pct}%` }} />
                          </div>
                        </button>
                      );
                    })}
                  </CardContent>
                </Card>
              ))
            )}
          </TabsContent>
        </Tabs>
      </div>
    </AppLayout>
  );
}
