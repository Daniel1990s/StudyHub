import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bookmark,
  Flag,
  Loader2,
  MessageCircle,
  Paperclip,
  Send,
  Smile,
  Trash2,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/app/providers/AuthProvider';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Avatar } from '@/components/ui/avatar';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import {
  addComment,
  createPost,
  deleteComment,
  deletePost,
  fetchComments,
  fetchPostReactions,
  fetchPostsFeed,
  submitReport,
  toggleCommentReaction,
  toggleReaction,
} from '@/services/communityService';
import { formatRelativeTime } from '@/lib/utils/dates';
import { getFriendlyErrorMessage } from '@/lib/utils/errors';
import type { Post, PostType, ReactionType, VisibilityScope } from '@/types';

const REACTIONS: { type: ReactionType; emoji: string; label: string; highlight?: boolean }[] = [
  { type: 'like', emoji: '👍', label: 'Like' },
  { type: 'love', emoji: '❤️', label: 'Love' },
  { type: 'helpful', emoji: '🌟', label: 'Helpful', highlight: true },
  { type: 'interesting', emoji: '💡', label: 'Insightful' },
  { type: 'celebrate', emoji: '🎉', label: 'Celebrate' },
  { type: 'clap', emoji: '👏', label: 'Bravo' },
  { type: 'fire', emoji: '🔥', label: 'Fire' },
  { type: 'curious', emoji: '🤔', label: 'Curious' },
];

const REACTION_EMOJI_MAP: Record<ReactionType, string> = Object.fromEntries(
  REACTIONS.map((r) => [r.type, r.emoji])
) as Record<ReactionType, string>;

const COMMENT_EMOJI_GROUPS: { label: string; emojis: string[] }[] = [
  { label: 'Happy & Joy', emojis: ['😀', '😄', '😁', '😆', '😂', '🤣', '😊', '🥳', '🤩', '😎'] },
  { label: 'Satisfied & Proud', emojis: ['😌', '😇', '🥰', '😍', '🤗', '🤝', '👌', '✅', '💯', '🏆'] },
  { label: 'Angry & Frustrated', emojis: ['😠', '😡', '🤬', '😤', '😒', '🙄', '😑', '💢', '😣', '😫'] },
  { label: 'Jealous & Skeptical', emojis: ['😒', '🤨', '🧐', '😏', '👀', '😬', '🫣', '🫤', '🤫', '🤥'] },
  { label: 'Terrified & Shocked', emojis: ['😱', '😨', '😰', '😧', '😦', '😮', '😲', '🤯', '🥶', '😵'] },
  { label: 'Sad & Tired', emojis: ['😢', '😭', '😔', '😞', '🥺', '💔', '😴', '🥱', '🤕', '🤒'] },
  { label: 'Study & Reactions', emojis: ['👍', '👏', '🙌', '🙏', '🔥', '🌟', '💡', '📚', '📝', '🎓'] },
];

export function PostFeedWidget({
  visibility,
  schoolId,
  projectId,
  groupId,
  title = 'Community Feed',
}: {
  visibility: VisibilityScope;
  schoolId?: string;
  projectId?: string;
  groupId?: string;
  title?: string;
}) {
  const { profile, role } = useAuth();
  const qc = useQueryClient();
  const [sortBy, setSortBy] = useState<'latest' | 'popular'>('latest');
  const [pageSize, setPageSize] = useState(25);
  const [feedSearch, setFeedSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | PostType>('all');
  const [postType, setPostType] = useState<PostType>('general');
  const [content, setContent] = useState('');
  const [hashtagsText, setHashtagsText] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [openCommentsFor, setOpenCommentsFor] = useState<string | null>(null);
  const [openTrayFor, setOpenTrayFor] = useState<string | null>(null);
  const [reactionsModalPostId, setReactionsModalPostId] = useState<string | null>(null);
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());
  const trayCloseTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const openReactionTray = (postId: string) => {
    if (trayCloseTimer.current) {
      clearTimeout(trayCloseTimer.current);
      trayCloseTimer.current = null;
    }
    setOpenTrayFor(postId);
  };

  const scheduleCloseTray = (postId: string) => {
    if (trayCloseTimer.current) clearTimeout(trayCloseTimer.current);
    trayCloseTimer.current = setTimeout(() => {
      setOpenTrayFor((prev) => (prev === postId ? null : prev));
    }, 750);
  };

  const queryKey = ['posts', visibility, schoolId, projectId, groupId, sortBy, pageSize];
  const postsQuery = useQuery({
    queryKey,
    queryFn: () => fetchPostsFeed({ visibility, schoolId, projectId, groupId, sortBy, pageSize }),
  });

  const handleCreatePost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !content.trim()) return;
    setSubmitting(true);
    try {
      const hashtags = hashtagsText
        .split(/[\s,]+/)
        .map((t) => t.replace(/^#/, '').trim())
        .filter(Boolean);

      await createPost({
        author: profile,
        type: postType,
        content: content.trim(),
        visibility,
        schoolId,
        projectId,
        groupId,
        hashtags,
        files,
      });

      setContent('');
      setHashtagsText('');
      setFiles([]);
      toast.success('Post published!');
      void qc.invalidateQueries({ queryKey: ['posts'] });
    } catch (err) {
      toast.error(getFriendlyErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleReact = async (postId: string, type: ReactionType) => {
    if (!profile) return;
    const prevPosts = qc.getQueryData<Post[]>(['posts', visibility, schoolId, projectId, groupId, sortBy, pageSize]);
    qc.setQueryData<Post[]>(
      ['posts', visibility, schoolId, projectId, groupId, sortBy, pageSize],
      (old) =>
        old?.map((p) => {
          if (p.id !== postId) return p;
          return {
            ...p,
            reactionCounts: {
              like: p.reactionCounts?.like ?? 0,
              love: p.reactionCounts?.love ?? 0,
              helpful: p.reactionCounts?.helpful ?? 0,
              interesting: p.reactionCounts?.interesting ?? 0,
              ...(p.reactionCounts ?? {}),
              [type]: Math.max(0, (p.reactionCounts?.[type] ?? 0) + 1),
            } as Post['reactionCounts'],
          };
        })
    );
    try {
      await toggleReaction(postId, profile, type);
      void qc.invalidateQueries({ queryKey: ['posts'] });
      if (reactionsModalPostId === postId) {
        void qc.invalidateQueries({ queryKey: ['post-reactions', postId] });
      }
    } catch (err) {
      if (prevPosts) {
        qc.setQueryData(['posts', visibility, schoolId, projectId, groupId, sortBy, pageSize], prevPosts);
      }
      toast.error(getFriendlyErrorMessage(err));
    }
  };

  const handleDelete = async (postId: string) => {
    if (!window.confirm('Delete this post?')) return;
    try {
      await deletePost(postId);
      toast.success('Post deleted.');
      void qc.invalidateQueries({ queryKey: ['posts'] });
    } catch (err) {
      toast.error(getFriendlyErrorMessage(err));
    }
  };

  const handleReport = async (post: Post) => {
    if (!profile) return;
    const reason = window.prompt('Why are you reporting this post?');
    if (!reason?.trim()) return;
    try {
      await submitReport({
        reporterId: profile.uid,
        targetType: 'post',
        targetId: post.id,
        reason: reason.trim(),
        schoolId: post.schoolId,
      });
      toast.success('Report submitted to moderators.');
    } catch (err) {
      toast.error(getFriendlyErrorMessage(err));
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">{title}</h2>
        <div className="flex flex-wrap items-center gap-2">
          <Input
            value={feedSearch}
            onChange={(e) => setFeedSearch(e.target.value)}
            placeholder="Search posts..."
            className="h-8 w-44 text-xs"
            aria-label="Search posts"
          />
          <Select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as 'all' | PostType)}
            className="h-8 w-36 text-xs"
            aria-label="Filter by post type"
          >
            <option value="all">All types</option>
            <option value="general">General</option>
            <option value="question">Question</option>
            <option value="idea">Idea</option>
            <option value="academic_discussion">Academic</option>
            <option value="project_update">Project Update</option>
          </Select>
          <Button
            size="sm"
            variant={sortBy === 'latest' ? 'default' : 'outline'}
            onClick={() => setSortBy('latest')}
          >
            Latest
          </Button>
          <Button
            size="sm"
            variant={sortBy === 'popular' ? 'default' : 'outline'}
            onClick={() => setSortBy('popular')}
          >
            Popular
          </Button>
        </div>
      </div>

      {/* Composer */}
      <Card>
        <CardContent className="p-4">
          <form onSubmit={handleCreatePost} className="space-y-3">
            <div className="flex items-center gap-2">
              <Select
                value={postType}
                onChange={(e) => setPostType(e.target.value as PostType)}
                className="w-44 h-9 text-xs"
                aria-label="Post type"
              >
                <option value="general">General Post</option>
                <option value="question">Question</option>
                <option value="idea">Idea</option>
                <option value="academic_discussion">Academic Discussion</option>
                <option value="project_update">Project Update</option>
              </Select>
              <Input
                value={hashtagsText}
                onChange={(e) => setHashtagsText(e.target.value)}
                placeholder="#calculus #physics"
                className="h-9 text-xs"
                aria-label="Hashtags"
              />
            </div>
            <Textarea
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Share a question, study tip, or idea with fellow students..."
              className="min-h-[84px]"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-muted-foreground hover:bg-secondary">
                <Paperclip className="h-3.5 w-3.5" />
                <span>{files.length > 0 ? `${files.length} file(s) attached` : 'Attach image/file'}</span>
                <input
                  type="file"
                  multiple
                  accept="image/*,.pdf,.txt"
                  className="sr-only"
                  onChange={(e) => setFiles(Array.from(e.target.files ?? []))}
                />
              </label>
              <Button type="submit" size="sm" disabled={submitting || !content.trim()}>
                {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                Post
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Posts List */}
      {postsQuery.isLoading ? (
        <div className="flex items-center justify-center py-10 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin mr-2" />
          Loading posts...
        </div>
      ) : postsQuery.isError ? (
        <EmptyState
          icon={MessageCircle}
          title="Could not load posts"
          description={getFriendlyErrorMessage(postsQuery.error)}
        />
      ) : (() => {
        const q = feedSearch.trim().toLowerCase();
        const visiblePosts = (postsQuery.data ?? []).filter((p) => {
          if (typeFilter !== 'all' && p.type !== typeFilter) return false;
          if (!q) return true;
          return (
            (p.content ?? '').toLowerCase().includes(q) ||
            (p.authorName ?? '').toLowerCase().includes(q) ||
            (p.hashtags ?? []).some((h) => h.toLowerCase().includes(q))
          );
        });
        if (visiblePosts.length === 0) {
          return (
            <EmptyState
              icon={MessageCircle}
              title="No posts found"
              description="Try adjusting your search or start the conversation by sharing a post."
            />
          );
        }
        return (
          <div className="space-y-4">
            {visiblePosts.map((post) => (
            <Card key={post.id}>
              <CardHeader className="pb-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <Avatar src={post.authorPhotoURL} name={post.authorName} size="md" />
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          to={`/app/users/${post.authorId}`}
                          className="text-sm font-semibold hover:text-primary hover:underline"
                        >
                          {post.authorName || 'Student'}
                        </Link>
                        <Badge variant="secondary" className="text-[11px] capitalize">
                          {post.type.replace('_', ' ')}
                        </Badge>
                        {(post.reactionCounts?.helpful ?? 0) > 0 && (
                          <Badge variant="success" className="text-[11px]">
                            🌟 Helpful ({post.reactionCounts?.helpful})
                          </Badge>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {post.authorSchoolName ? `${post.authorSchoolName} · ` : ''}
                        {formatRelativeTime(post.createdAt)}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label="Save post"
                      onClick={() =>
                        setSavedIds((prev) => {
                          const next = new Set(prev);
                          if (next.has(post.id)) next.delete(post.id);
                          else next.add(post.id);
                          return next;
                        })
                      }
                    >
                      <Bookmark className={`h-4 w-4 ${savedIds.has(post.id) ? 'fill-primary text-primary' : ''}`} />
                    </Button>
                    {post.authorId === profile?.uid ? (
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label="Delete post"
                        onClick={() => void handleDelete(post.id)}
                      >
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    ) : (
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label="Report post"
                        onClick={() => void handleReport(post)}
                      >
                        <Flag className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                </div>
              </CardHeader>

              <CardContent className="space-y-3">
                <p className="whitespace-pre-wrap text-sm leading-relaxed">{post.content}</p>

                {post.hashtags && post.hashtags.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {post.hashtags.map((tag) => (
                      <span key={tag} className="text-xs font-medium text-primary">
                        #{tag}
                      </span>
                    ))}
                  </div>
                )}

                {post.media && post.media.length > 0 && (
                  <div className="grid gap-2 sm:grid-cols-2">
                    {post.media.map((m) =>
                      m.contentType.startsWith('image/') ? (
                        <img
                          key={m.url}
                          src={m.url}
                          alt={m.name}
                          className="max-h-64 w-full rounded-lg border border-border object-cover"
                        />
                      ) : (
                        <a
                          key={m.url}
                          href={m.url}
                          target="_blank"
                          rel="noreferrer"
                          className="flex items-center gap-2 rounded-lg border border-border p-2.5 text-xs font-medium hover:bg-secondary"
                        >
                          <Paperclip className="h-4 w-4 text-primary" />
                          <span className="truncate">{m.name}</span>
                        </a>
                      )
                    )}
                  </div>
                )}

                <div className="space-y-2 pt-2 border-t border-border">
                  {/* Reaction summary row */}
                  {(() => {
                    const activeReactions = REACTIONS.filter((r) => (post.reactionCounts?.[r.type] ?? 0) > 0);
                    const totalReactions = activeReactions.reduce(
                      (sum, r) => sum + (post.reactionCounts?.[r.type] ?? 0),
                      0
                    );
                    if (totalReactions === 0) return null;
                    const canViewReactors = post.authorId === profile?.uid || role === 'super_admin';
                    return (
                      <div className="flex items-center justify-between text-xs text-muted-foreground">
                        <button
                          type="button"
                          disabled={!canViewReactors}
                          onClick={() => canViewReactors && setReactionsModalPostId(post.id)}
                          className={`inline-flex items-center gap-1.5 ${
                            canViewReactors ? 'hover:text-foreground hover:underline cursor-pointer' : 'cursor-default'
                          }`}
                        >
                          <span className="inline-flex items-center -space-x-0.5">
                            {activeReactions.slice(0, 5).map((r) => (
                              <span key={r.type} title={`${r.label}: ${post.reactionCounts?.[r.type] ?? 0}`}>
                                {r.emoji}
                              </span>
                            ))}
                          </span>
                          <span>{totalReactions}</span>
                          {canViewReactors && <span className="text-[11px] opacity-80">· View who reacted</span>}
                        </button>
                      </div>
                    );
                  })()}

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      {/* Facebook-style hover/tap reaction picker */}
                      <div
                        className="relative"
                        onMouseEnter={() => openReactionTray(post.id)}
                        onMouseLeave={() => scheduleCloseTray(post.id)}
                      >
                        {openTrayFor === post.id && (
                          <div
                            role="toolbar"
                            aria-label="Choose a reaction"
                            className="absolute bottom-full left-0 z-20 mb-1.5 flex items-center gap-1 rounded-full border border-border bg-card px-2 py-1.5 shadow-lg"
                          >
                            {REACTIONS.map((r) => (
                              <button
                                key={r.type}
                                type="button"
                                title={r.label}
                                aria-label={r.label}
                                onClick={() => {
                                  setOpenTrayFor(null);
                                  void handleReact(post.id, r.type);
                                }}
                                className="flex h-8 w-8 items-center justify-center rounded-full text-lg transition-transform hover:scale-125 hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                              >
                                {r.emoji}
                              </button>
                            ))}
                          </div>
                        )}
                        <div className="inline-flex items-center">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-8 px-2.5 text-xs gap-1.5"
                            onClick={() => {
                              const isTouch = window.matchMedia('(hover: none)').matches;
                              if (isTouch) {
                                setOpenTrayFor((prev) => (prev === post.id ? null : post.id));
                              } else {
                                void handleReact(post.id, 'like');
                              }
                            }}
                          >
                            <span aria-hidden="true">👍</span>
                            <span>Like</span>
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            aria-label="More emoji reactions"
                            className="h-8 px-1.5 text-xs text-muted-foreground"
                            onClick={() => setOpenTrayFor((prev) => (prev === post.id ? null : post.id))}
                          >
                            ▾
                          </Button>
                        </div>
                      </div>

                      {/* Prominent 1-click Helpful button */}
                      <Button
                        type="button"
                        variant={(post.reactionCounts?.helpful ?? 0) > 0 ? 'secondary' : 'ghost'}
                        size="sm"
                        className={`h-8 px-2.5 text-xs gap-1.5 ${
                          (post.reactionCounts?.helpful ?? 0) > 0
                            ? 'border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                            : ''
                        }`}
                        onClick={() => void handleReact(post.id, 'helpful')}
                      >
                        <span aria-hidden="true">🌟</span>
                        <span>Helpful</span>
                        {(post.reactionCounts?.helpful ?? 0) > 0 && (
                          <span className="font-semibold">{post.reactionCounts?.helpful}</span>
                        )}
                      </Button>
                    </div>

                    <div className="flex items-center gap-1">
                      {(post.authorId === profile?.uid || role === 'super_admin') && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-8 text-xs text-muted-foreground"
                          onClick={() => setReactionsModalPostId(post.id)}
                        >
                          <Users className="h-3.5 w-3.5" />
                          Who reacted
                        </Button>
                      )}
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-8 text-xs"
                        onClick={() => setOpenCommentsFor((prev) => (prev === post.id ? null : post.id))}
                      >
                        <MessageCircle className="h-3.5 w-3.5" />
                        Comments ({post.commentCount ?? 0})
                      </Button>
                    </div>
                  </div>
                </div>

                {openCommentsFor === post.id && <PostCommentsSection postId={post.id} />}
              </CardContent>
            </Card>
          ))}
          {(postsQuery.data ?? []).length >= pageSize && (
            <div className="flex justify-center pt-2">
              <Button variant="outline" size="sm" onClick={() => setPageSize((prev) => prev + 25)}>
                Load more posts
              </Button>
            </div>
          )}
        </div>
        );
      })()}

      <PostReactionsDialog
        postId={reactionsModalPostId}
        onClose={() => setReactionsModalPostId(null)}
      />
    </div>
  );
}

function PostReactionsDialog({ postId, onClose }: { postId: string | null; onClose: () => void }) {
  const reactionsQuery = useQuery({
    queryKey: ['post-reactions', postId],
    queryFn: () => fetchPostReactions(postId!),
    enabled: Boolean(postId),
  });

  return (
    <Dialog open={Boolean(postId)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>People who reacted</DialogTitle>
        </DialogHeader>
        {reactionsQuery.isLoading ? (
          <p className="text-sm text-muted-foreground">Loading reactions...</p>
        ) : (reactionsQuery.data ?? []).length === 0 ? (
          <p className="text-sm text-muted-foreground">No reactions yet.</p>
        ) : (
          <div className="space-y-2.5 max-h-80 overflow-y-auto">
            {(reactionsQuery.data ?? []).map((r) => (
              <Link
                key={r.id}
                to={`/app/users/${r.userId}`}
                onClick={onClose}
                className="flex items-center justify-between rounded-lg border border-border p-2.5 hover:bg-secondary/60 transition-colors"
              >
                <div className="flex items-center gap-2.5">
                  <Avatar src={r.userPhotoURL} name={r.userName || r.userId} size="sm" />
                  <div>
                    <p className="text-sm font-medium text-primary hover:underline">{r.userName || r.userId}</p>
                    <p className="text-[11px] text-muted-foreground">{formatRelativeTime(r.createdAt)}</p>
                  </div>
                </div>
                <span className="text-lg" title={r.reactionType}>
                  {REACTION_EMOJI_MAP[r.reactionType] ?? '👍'}
                </span>
              </Link>
            ))}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function PostCommentsSection({ postId }: { postId: string }) {
  const { profile, role } = useAuth();
  const qc = useQueryClient();
  const [text, setText] = useState('');
  const [replyTarget, setReplyTarget] = useState<{ id: string; authorName: string } | null>(null);
  const [sending, setSending] = useState(false);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [openCommentTrayFor, setOpenCommentTrayFor] = useState<string | null>(null);
  const commentTrayTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const openCommentTray = (commentId: string) => {
    if (commentTrayTimer.current) {
      clearTimeout(commentTrayTimer.current);
      commentTrayTimer.current = null;
    }
    setOpenCommentTrayFor(commentId);
  };

  const scheduleCloseCommentTray = (commentId: string) => {
    if (commentTrayTimer.current) clearTimeout(commentTrayTimer.current);
    commentTrayTimer.current = setTimeout(() => {
      setOpenCommentTrayFor((prev) => (prev === commentId ? null : prev));
    }, 750);
  };

  const commentsQuery = useQuery({
    queryKey: ['comments', postId],
    queryFn: () => fetchComments(postId, 50),
  });

  const handleCommentReact = async (commentId: string, type: ReactionType) => {
    if (!profile) return;
    try {
      await toggleCommentReaction(postId, commentId, profile, type);
      void qc.invalidateQueries({ queryKey: ['comments', postId] });
    } catch (err) {
      toast.error(getFriendlyErrorMessage(err));
    }
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !text.trim()) return;
    setSending(true);
    try {
      await addComment({
        postId,
        author: profile,
        content: text.trim(),
        parentCommentId: replyTarget?.id ?? null,
      });
      setText('');
      setReplyTarget(null);
      setShowEmojiPicker(false);
      void qc.invalidateQueries({ queryKey: ['comments', postId] });
    } catch (err) {
      toast.error(getFriendlyErrorMessage(err));
    } finally {
      setSending(false);
    }
  };

  const allComments = commentsQuery.data ?? [];
  const topLevelComments = allComments.filter((c) => !c.parentCommentId);
  const repliesByParent = new Map<string, typeof allComments>();
  for (const c of allComments) {
    if (c.parentCommentId) {
      const list = repliesByParent.get(c.parentCommentId) ?? [];
      list.push(c);
      repliesByParent.set(c.parentCommentId, list);
    }
  }

  const renderCommentCard = (c: (typeof allComments)[number], isReply = false) => {
    const activeReactions = REACTIONS.filter((r) => (c.reactionCounts?.[r.type] ?? 0) > 0);
    const totalReactions = activeReactions.reduce((sum, r) => sum + (c.reactionCounts?.[r.type] ?? 0), 0);

    return (
      <div
        key={c.id}
        className={`rounded-lg bg-card p-2.5 text-sm border border-border ${isReply ? 'ml-6 border-l-2 border-l-primary/40' : ''}`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-xs">{c.authorName || 'Student'}</span>
            {(c.reactionCounts?.helpful ?? 0) > 0 && (
              <Badge variant="success" className="text-[10px] px-1.5 py-0">
                🌟 Helpful ({c.reactionCounts?.helpful})
              </Badge>
            )}
          </div>
          <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
            <span>{formatRelativeTime(c.createdAt)}</span>
            <button
              type="button"
              className="hover:text-primary font-medium"
              onClick={() =>
                setReplyTarget({
                  id: isReply && c.parentCommentId ? c.parentCommentId : c.id,
                  authorName: c.authorName || 'Student',
                })
              }
            >
              Reply
            </button>
            {(c.authorId === profile?.uid || role === 'super_admin') && (
              <button
                type="button"
                className="text-destructive hover:underline"
                onClick={() =>
                  void deleteComment(postId, c.id).then(() => qc.invalidateQueries({ queryKey: ['comments', postId] }))
                }
              >
                Delete
              </button>
            )}
          </div>
        </div>
        <p className="mt-1 text-xs leading-relaxed whitespace-pre-wrap">{c.content}</p>

        {/* Comment Reaction Bar */}
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            <div
              className="relative"
              onMouseEnter={() => openCommentTray(c.id)}
              onMouseLeave={() => scheduleCloseCommentTray(c.id)}
            >
              {openCommentTrayFor === c.id && (
                <div
                  role="toolbar"
                  aria-label="Choose a comment reaction"
                  className="absolute bottom-full left-0 z-20 mb-1 flex items-center gap-0.5 rounded-full border border-border bg-card px-1.5 py-1 shadow-lg"
                >
                  {REACTIONS.map((r) => (
                    <button
                      key={r.type}
                      type="button"
                      title={r.label}
                      aria-label={r.label}
                      onClick={() => {
                        setOpenCommentTrayFor(null);
                        void handleCommentReact(c.id, r.type);
                      }}
                      className="flex h-7 w-7 items-center justify-center rounded-full text-base transition-transform hover:scale-125 hover:bg-secondary"
                    >
                      {r.emoji}
                    </button>
                  ))}
                </div>
              )}
              <div className="inline-flex items-center">
                <button
                  type="button"
                  onClick={() => {
                    const isTouch = window.matchMedia('(hover: none)').matches;
                    if (isTouch) {
                      setOpenCommentTrayFor((prev) => (prev === c.id ? null : c.id));
                    } else {
                      void handleCommentReact(c.id, 'like');
                    }
                  }}
                  className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-muted-foreground hover:bg-secondary hover:text-foreground"
                >
                  <span>👍</span>
                  <span>Like</span>
                </button>
                <button
                  type="button"
                  aria-label="More comment reactions"
                  onClick={() => setOpenCommentTrayFor((prev) => (prev === c.id ? null : c.id))}
                  className="rounded px-1 py-0.5 text-[11px] text-muted-foreground hover:bg-secondary hover:text-foreground"
                >
                  ▾
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={() => void handleCommentReact(c.id, 'helpful')}
              className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] ${
                (c.reactionCounts?.helpful ?? 0) > 0
                  ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-medium'
                  : 'text-muted-foreground hover:bg-secondary hover:text-foreground'
              }`}
            >
              <span>🌟</span>
              <span>Helpful</span>
            </button>
          </div>

          {totalReactions > 0 && (
            <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
              {activeReactions.slice(0, 4).map((r) => (
                <span key={r.type} title={`${r.label}: ${c.reactionCounts?.[r.type] ?? 0}`}>
                  {r.emoji}
                </span>
              ))}
              <span>{totalReactions}</span>
            </span>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="mt-3 space-y-3 rounded-lg bg-secondary/40 p-3">
      <div className="space-y-2">
        {topLevelComments.map((c) => (
          <div key={c.id} className="space-y-1.5">
            {renderCommentCard(c, false)}
            {(repliesByParent.get(c.id) ?? []).map((reply) => renderCommentCard(reply, true))}
          </div>
        ))}
      </div>

      {replyTarget && (
        <div className="flex items-center justify-between rounded-md bg-primary/10 px-2.5 py-1 text-xs text-primary">
          <span>Replying to {replyTarget.authorName}</span>
          <button type="button" className="font-medium hover:underline" onClick={() => setReplyTarget(null)}>
            Cancel
          </button>
        </div>
      )}

      <div className="relative">
        {showEmojiPicker && (
          <div className="mb-2 rounded-xl border border-border bg-card p-3 shadow-lg max-h-56 overflow-y-auto space-y-2.5">
            {COMMENT_EMOJI_GROUPS.map((group) => (
              <div key={group.label}>
                <p className="text-[11px] font-semibold text-muted-foreground mb-1">{group.label}</p>
                <div className="flex flex-wrap gap-1">
                  {group.emojis.map((emoji) => (
                    <button
                      key={`${group.label}-${emoji}`}
                      type="button"
                      onClick={() => setText((prev) => `${prev}${emoji}`)}
                      className="flex h-7 w-7 items-center justify-center rounded-md text-base hover:bg-secondary transition-transform hover:scale-110"
                    >
                      {emoji}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
        <form onSubmit={handleAdd} className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label="Insert emoji"
            title="Insert emoji"
            className="h-9 w-9 shrink-0"
            onClick={() => setShowEmojiPicker((prev) => !prev)}
          >
            <Smile className="h-4 w-4" />
          </Button>
          <Input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={replyTarget ? `Reply to ${replyTarget.authorName}...` : 'Write a comment...'}
            className="h-9 text-xs"
          />
          <Button type="submit" size="sm" disabled={sending || !text.trim()}>
            Send
          </Button>
        </form>
      </div>
    </div>
  );
}
