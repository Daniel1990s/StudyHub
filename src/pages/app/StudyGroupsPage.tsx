import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, Lock, Plus, Users } from 'lucide-react';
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
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { PostFeedWidget } from '@/features/posts/PostFeedWidget';
import { ETHIOPIAN_DEPARTMENTS } from '@/constants/academics';
import {
  createStudyGroup,
  fetchStudyGroupMembers,
  fetchStudyGroups,
  joinStudyGroup,
  leaveStudyGroup,
} from '@/services/collaborationService';
import { getFriendlyErrorMessage } from '@/lib/utils/errors';
import type { StudyGroup } from '@/types';

export function StudyGroupsPage() {
  const { profile, role } = useAuth();
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [selectedGroup, setSelectedGroup] = useState<StudyGroup | null>(null);
  const [open, setOpen] = useState(false);

  const [name, setName] = useState('');
  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState<string>(ETHIOPIAN_DEPARTMENTS[0]);
  const [description, setDescription] = useState('');
  const [visibility, setVisibility] = useState<'public' | 'private'>('public');
  const [creating, setCreating] = useState(false);

  const groupsQuery = useQuery({
    queryKey: ['study-groups', profile?.schoolId, role],
    queryFn: () => fetchStudyGroups(profile?.schoolId, role),
  });

  const groupMembersQuery = useQuery({
    queryKey: ['study-group-members', selectedGroup?.id],
    queryFn: () => fetchStudyGroupMembers(selectedGroup!.id),
    enabled: Boolean(selectedGroup?.id),
  });

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !name.trim() || !subject.trim() || !description.trim()) return;
    setCreating(true);
    try {
      await createStudyGroup({
        owner: profile,
        name: name.trim(),
        subject: subject.trim(),
        category,
        description: description.trim(),
        visibility,
      });
      toast.success('Study group created!');
      setOpen(false);
      setName('');
      setSubject('');
      setDescription('');
      void qc.invalidateQueries({ queryKey: ['study-groups'] });
    } catch (err) {
      toast.error(getFriendlyErrorMessage(err));
    } finally {
      setCreating(false);
    }
  };

  const handleJoin = async (group: StudyGroup) => {
    if (!profile) return;
    try {
      const status = await joinStudyGroup(group, profile);
      toast.success(status === 'active' ? `Joined ${group.name}!` : 'Access request sent.');
      void qc.invalidateQueries({ queryKey: ['study-groups'] });
    } catch (err) {
      toast.error(getFriendlyErrorMessage(err));
    }
  };

  const handleLeave = async (group: StudyGroup) => {
    if (!profile) return;
    const isActive = groupMembersQuery.data?.some((m) => m.userId === profile.uid && m.status === 'active') ?? true;
    try {
      await leaveStudyGroup(group.id, profile.uid, isActive);
      toast.success(`Left ${group.name}.`);
      void qc.invalidateQueries({ queryKey: ['study-groups'] });
      void qc.invalidateQueries({ queryKey: ['study-group-members', group.id] });
    } catch (err) {
      toast.error(getFriendlyErrorMessage(err));
    }
  };

  const filtered = (groupsQuery.data ?? []).filter((g) => {
    const matchesSearch =
      !search.trim() ||
      g.name.toLowerCase().includes(search.toLowerCase()) ||
      g.subject.toLowerCase().includes(search.toLowerCase());
    const matchesCat = categoryFilter === 'all' || (g.category ?? '') === categoryFilter;
    if (!matchesSearch || !matchesCat) return false;
    if (g.visibility === 'public') return true;
    return role === 'super_admin' || g.ownerId === profile?.uid;
  });

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Study Groups</h1>
            <p className="text-sm text-muted-foreground">
              Public groups are open to all students; private groups are accessible only to invited members.
            </p>
          </div>
          {isAdminRole(role) && (
            <Dialog open={open} onOpenChange={setOpen}>
              <DialogTrigger asChild>
                <Button>
                  <Plus className="h-4 w-4" />
                  Create Study Group
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Create Study Group</DialogTitle>
                </DialogHeader>
                <form onSubmit={handleCreate} className="space-y-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="sgName">Group name</Label>
                    <Input id="sgName" value={name} onChange={(e) => setName(e.target.value)} required />
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="sgSub">Subject</Label>
                      <Input id="sgSub" value={subject} onChange={(e) => setSubject(e.target.value)} required />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="sgCat">Category / Department</Label>
                      <Select id="sgCat" value={category} onChange={(e) => setCategory(e.target.value)}>
                        {ETHIOPIAN_DEPARTMENTS.map((dept) => (
                          <option key={dept} value={dept}>
                            {dept}
                          </option>
                        ))}
                      </Select>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="sgVis">Privacy</Label>
                      <Select
                        id="sgVis"
                        value={visibility}
                        onChange={(e) => setVisibility(e.target.value as 'public' | 'private')}
                      >
                        <option value="public">Public (Any user can access)</option>
                        <option value="private">Private (Invited users only)</option>
                      </Select>
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="sgDesc">Description</Label>
                    <Textarea
                      id="sgDesc"
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      required
                    />
                  </div>
                  <Button type="submit" className="w-full" disabled={creating}>
                    {creating && <Loader2 className="h-4 w-4 animate-spin" />}
                    Create Group
                  </Button>
                </form>
              </DialogContent>
            </Dialog>
          )}
        </div>

        <div className="flex flex-col gap-3 sm:flex-row">
          <Input
            placeholder="Search study groups by name or subject..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="sm:max-w-sm"
          />
          <Select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} className="sm:max-w-xs">
            <option value="all">All categories</option>
            {ETHIOPIAN_DEPARTMENTS.map((dept) => (
              <option key={dept} value={dept}>
                {dept}
              </option>
            ))}
          </Select>
        </div>

        {selectedGroup ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-xl font-bold">{selectedGroup.name}</h2>
                  {selectedGroup.category && <Badge variant="secondary">{selectedGroup.category}</Badge>}
                  <Badge variant="outline">{selectedGroup.subject}</Badge>
                </div>
                <p className="text-sm text-muted-foreground mt-1">{selectedGroup.description}</p>
              </div>
              <div className="flex items-center gap-2">
                {selectedGroup.ownerId !== profile?.uid && (
                  groupMembersQuery.data?.some((m) => m.userId === profile?.uid) ? (
                    <Button size="sm" variant="destructive" onClick={() => void handleLeave(selectedGroup)}>
                      Leave Group
                    </Button>
                  ) : (
                    <Button size="sm" onClick={() => void handleJoin(selectedGroup)}>
                      Join Group
                    </Button>
                  )
                )}
                <Button variant="outline" onClick={() => setSelectedGroup(null)}>
                  All Groups
                </Button>
              </div>
            </div>
            {(groupMembersQuery.data ?? []).length > 0 && (
              <Card>
                <CardHeader className="py-3">
                  <CardTitle className="text-sm">Members ({groupMembersQuery.data?.length ?? 0})</CardTitle>
                </CardHeader>
                <CardContent className="flex flex-wrap gap-2 pt-0">
                  {(groupMembersQuery.data ?? []).map((m) => (
                    <Badge key={m.id} variant={m.role === 'owner' ? 'default' : 'secondary'}>
                      {m.fullName || m.userId} {m.role === 'owner' ? '(Owner)' : ''}
                    </Badge>
                  ))}
                </CardContent>
              </Card>
            )}
            <PostFeedWidget visibility="study_group" groupId={selectedGroup.id} title="Group Discussions" />
          </div>
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={Users}
            title="No study groups yet"
            description={
              isAdminRole(role)
                ? 'Create a study group for students to collaborate.'
                : 'Study groups created by administrators will appear here.'
            }
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map((g) => (
              <Card key={g.id} className="flex flex-col justify-between">
                <CardHeader>
                  <div className="flex items-center justify-between gap-2">
                    <Badge variant="secondary">{g.subject}</Badge>
                    <Badge variant="outline" className="capitalize inline-flex items-center gap-1">
                      {g.visibility === 'private' && <Lock className="h-3 w-3" />}
                      {g.visibility}
                    </Badge>
                  </div>
                  <CardTitle className="mt-2">{g.name}</CardTitle>
                  <CardDescription className="line-clamp-2">{g.description}</CardDescription>
                </CardHeader>
                <CardContent className="flex items-center justify-between pt-2 border-t border-border">
                  <span className="text-xs text-muted-foreground">{g.memberCount ?? 1} members</span>
                  <div className="flex gap-2">
                    <Button size="sm" variant="outline" onClick={() => setSelectedGroup(g)}>
                      Open
                    </Button>
                    {g.visibility === 'public' && (
                      <Button size="sm" onClick={() => void handleJoin(g)}>
                        Join
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>
    </AppLayout>
  );
}
