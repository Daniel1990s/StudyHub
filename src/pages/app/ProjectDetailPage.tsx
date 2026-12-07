import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Loader2, Plus, UserPlus } from 'lucide-react';
import { toast } from 'sonner';
import { AppLayout } from '@/components/layout/AppLayout';
import { useAuth } from '@/app/providers/AuthProvider';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { PostFeedWidget } from '@/features/posts/PostFeedWidget';
import {
  calculateProjectProgress,
  callApproveProjectMember,
  createProjectTask,
  fetchMyProjectMembership,
  fetchProjectById,
  fetchProjectMembers,
  fetchProjectTasks,
  requestJoinProject,
  updateProjectTaskStatus,
} from '@/services/collaborationService';
import { getFriendlyErrorMessage } from '@/lib/utils/errors';
import type { TaskPriority, TaskStatus } from '@/types';

const COLUMNS: { id: TaskStatus; label: string }[] = [
  { id: 'todo', label: 'To Do' },
  { id: 'in_progress', label: 'In Progress' },
  { id: 'in_review', label: 'In Review' },
  { id: 'completed', label: 'Completed' },
];

export function ProjectDetailPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const { profile, role } = useAuth();
  const qc = useQueryClient();

  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskPriority, setNewTaskPriority] = useState<TaskPriority>('medium');
  const [creatingTask, setCreatingTask] = useState(false);

  const projectQuery = useQuery({
    queryKey: ['project', projectId],
    queryFn: () => fetchProjectById(projectId!),
    enabled: Boolean(projectId),
  });
  const myMembershipQuery = useQuery({
    queryKey: ['project-my-membership', projectId, profile?.uid],
    queryFn: () => fetchMyProjectMembership(projectId!, profile!.uid),
    enabled: Boolean(projectId && profile?.uid),
  });

  const project = projectQuery.data;
  const myMembership = myMembershipQuery.data;
  const isLeader = project?.leaderId === profile?.uid || role === 'super_admin';
  const isActiveMember = myMembership?.status === 'active' || isLeader;

  const membersQuery = useQuery({
    queryKey: ['project-members', projectId],
    queryFn: () => fetchProjectMembers(projectId!),
    enabled: Boolean(projectId && isActiveMember),
  });
  const tasksQuery = useQuery({
    queryKey: ['project-tasks', projectId],
    queryFn: () => fetchProjectTasks(projectId!),
    enabled: Boolean(projectId && isActiveMember),
  });

  const members = membersQuery.data ?? [];
  const tasks = tasksQuery.data ?? [];
  const progress = calculateProjectProgress(tasks);

  const handleAddTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projectId || !newTaskTitle.trim()) return;
    setCreatingTask(true);
    try {
      await createProjectTask({
        projectId,
        title: newTaskTitle.trim(),
        priority: newTaskPriority,
        status: 'todo',
      });
      setNewTaskTitle('');
      toast.success('Task added.');
      void qc.invalidateQueries({ queryKey: ['project-tasks', projectId] });
    } catch (err) {
      toast.error(getFriendlyErrorMessage(err));
    } finally {
      setCreatingTask(false);
    }
  };

  const handleMoveTask = async (taskId: string, nextStatus: TaskStatus) => {
    if (!projectId) return;
    try {
      await updateProjectTaskStatus(projectId, taskId, nextStatus);
      void qc.invalidateQueries({ queryKey: ['project-tasks', projectId] });
    } catch (err) {
      toast.error(getFriendlyErrorMessage(err));
    }
  };

  if (!project) {
    return (
      <AppLayout>
        <p className="text-sm text-muted-foreground">Loading project...</p>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <Badge variant="secondary">{project.category}</Badge>
              <Badge variant="outline">{project.subject}</Badge>
            </div>
            <h1 className="mt-1 text-2xl font-bold tracking-tight">{project.title}</h1>
            <p className="text-sm text-muted-foreground">{project.description}</p>
          </div>
          {!myMembership && !isLeader && profile ? (
            <Button
              onClick={() =>
                void requestJoinProject(project.id, profile)
                  .then(() => {
                    toast.success('Join request sent to Project Leader.');
                    void qc.invalidateQueries({ queryKey: ['project-my-membership', projectId, profile.uid] });
                    void qc.invalidateQueries({ queryKey: ['project-members', projectId] });
                  })
                  .catch((e) => toast.error(getFriendlyErrorMessage(e)))
              }
            >
              <UserPlus className="h-4 w-4" />
              Request Membership
            </Button>
          ) : myMembership?.status === 'pending' ? (
            <Badge variant="warning">Membership Request Pending</Badge>
          ) : null}
        </div>

        {/* Project Progress Summary */}
        <div className="grid gap-4 sm:grid-cols-4">
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>Progress</CardDescription>
              <CardTitle className="text-2xl">{progress.percentage}%</CardTitle>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>Total Tasks</CardDescription>
              <CardTitle className="text-2xl">{progress.total}</CardTitle>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>Completed</CardDescription>
              <CardTitle className="text-2xl">{progress.completed}</CardTitle>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>Overdue</CardDescription>
              <CardTitle className="text-2xl">{progress.overdue}</CardTitle>
            </CardHeader>
          </Card>
        </div>

        <Tabs defaultValue="board">
          <TabsList>
            <TabsTrigger value="board">Kanban Board</TabsTrigger>
            <TabsTrigger value="members">Members ({members.length})</TabsTrigger>
            <TabsTrigger value="discussion">Discussion</TabsTrigger>
          </TabsList>

          <TabsContent value="board" className="space-y-4">
            {isLeader && (
              <form onSubmit={handleAddTask} className="flex flex-col sm:flex-row gap-2">
                <Input
                  placeholder="New task title..."
                  value={newTaskTitle}
                  onChange={(e) => setNewTaskTitle(e.target.value)}
                  className="sm:max-w-sm"
                />
                <Select
                  value={newTaskPriority}
                  onChange={(e) => setNewTaskPriority(e.target.value as TaskPriority)}
                  className="sm:w-36"
                >
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                  <option value="urgent">Urgent</option>
                </Select>
                <Button type="submit" disabled={creatingTask || !newTaskTitle.trim()}>
                  {creatingTask ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                  Add Task
                </Button>
              </form>
            )}

            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
              {COLUMNS.map((col) => {
                const colTasks = tasks.filter((t) => t.status === col.id);
                return (
                  <div
                    key={col.id}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      const taskId = e.dataTransfer.getData('text/plain');
                      if (taskId && isActiveMember) {
                        void handleMoveTask(taskId, col.id);
                      }
                    }}
                    className="rounded-xl border border-border bg-secondary/30 p-3 space-y-3 min-h-[280px]"
                  >
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-semibold">{col.label}</h3>
                      <Badge variant="outline">{colTasks.length}</Badge>
                    </div>
                    <div className="space-y-2.5">
                      {colTasks.map((task) => (
                        <Card
                          key={task.id}
                          draggable={isActiveMember}
                          onDragStart={(e) => e.dataTransfer.setData('text/plain', task.id)}
                          className="cursor-grab active:cursor-grabbing"
                        >
                          <CardContent className="p-3 space-y-2">
                            <div className="flex items-start justify-between gap-2">
                              <p className="text-sm font-medium leading-snug">{task.title}</p>
                              <Badge
                                variant={
                                  task.priority === 'urgent' || task.priority === 'high' ? 'destructive' : 'secondary'
                                }
                                className="text-[10px] capitalize shrink-0"
                              >
                                {task.priority}
                              </Badge>
                            </div>
                            {isActiveMember && (
                              <Select
                                value={task.status}
                                aria-label={`Status for ${task.title}`}
                                onChange={(e) => void handleMoveTask(task.id, e.target.value as TaskStatus)}
                                className="h-8 text-xs"
                              >
                                {COLUMNS.map((c) => (
                                  <option key={c.id} value={c.id}>
                                    {c.label}
                                  </option>
                                ))}
                              </Select>
                            )}
                          </CardContent>
                        </Card>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </TabsContent>

          <TabsContent value="members" className="space-y-3">
            {members.map((m) => (
              <Card key={m.id}>
                <CardContent className="flex items-center justify-between p-4">
                  <div>
                    <p className="font-semibold text-sm">{m.fullName || m.userId}</p>
                    <p className="text-xs text-muted-foreground capitalize">
                      {m.role} · {m.status}
                    </p>
                  </div>
                  {isLeader && m.status === 'pending' && (
                    <Button
                      size="sm"
                      onClick={() =>
                        void callApproveProjectMember(project.id, m.userId)
                          .then(() => {
                            toast.success('Member approved.');
                            void qc.invalidateQueries({ queryKey: ['project-members', projectId] });
                          })
                          .catch((e) => toast.error(getFriendlyErrorMessage(e)))
                      }
                    >
                      <Check className="h-4 w-4" />
                      Approve
                    </Button>
                  )}
                </CardContent>
              </Card>
            ))}
          </TabsContent>

          <TabsContent value="discussion">
            {isActiveMember ? (
              <PostFeedWidget visibility="project" projectId={project.id} title="Project Discussions" />
            ) : (
              <p className="text-sm text-muted-foreground">Join this project to participate in project discussions.</p>
            )}
          </TabsContent>
        </Tabs>
      </div>
    </AppLayout>
  );
}
