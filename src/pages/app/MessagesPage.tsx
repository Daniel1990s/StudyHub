import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { doc, getDoc } from 'firebase/firestore';
import { MessageSquare, Paperclip, Plus, Send, Smile, Trash2, Users } from 'lucide-react';
import { toast } from 'sonner';
import { AppLayout } from '@/components/layout/AppLayout';
import { useAuth } from '@/app/providers/AuthProvider';
import { requireDb } from '@/lib/firebase/config';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import {
  canMessageUser,
  createConversation,
  markConversationRead,
  sendChatMessage,
  softDeleteChatMessage,
  subscribeToConversations,
  subscribeToMessages,
} from '@/services/communicationService';
import { formatRelativeTime } from '@/lib/utils/dates';
import { getFriendlyErrorMessage } from '@/lib/utils/errors';
import type { ChatMessage, Conversation, UserProfile } from '@/types';

export function MessagesPage() {
  const { profile } = useAuth();
  const [searchParams] = useSearchParams();
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [text, setText] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [groupOpen, setGroupOpen] = useState(false);

  const CHAT_EMOJIS = [
    '😀', '😄', '😂', '🥰', '😍', '🤩', '😎', '😌', '🤗', '🤝',
    '👍', '👏', '🙌', '🔥', '🌟', '💡', '🎉', '💯', '✅', '❤️',
    '😠', '😤', '😒', '🤨', '😱', '😰', '😢', '😭', '😴', '🙏',
  ];
  const [groupTitle, setGroupTitle] = useState('');
  const [participantUids, setParticipantUids] = useState('');

  useEffect(() => {
    if (!profile?.uid) return;
    return subscribeToConversations(profile.uid, (items) => {
      setConversations(items);
      if (!activeId && items.length > 0) {
        setActiveId(items[0].id);
      }
    });
  }, [profile?.uid, activeId]);

  // Handle ?with=<uid> deep link from Student Directory
  useEffect(() => {
    const targetUid = searchParams.get('with');
    if (!targetUid || !profile) return;

    const existing = conversations.find(
      (c) => c.type === 'direct' && c.participantIds.includes(targetUid)
    );
    if (existing) {
      setActiveId(existing.id);
      return;
    }

    (async () => {
      try {
        const snap = await getDoc(doc(requireDb(), 'users', targetUid));
        if (!snap.exists()) return;
        const recipient = { uid: snap.id, ...snap.data() } as UserProfile;
        const check = canMessageUser(profile, recipient);
        if (!check.allowed) {
          toast.error(check.reason ?? 'Cannot message this user.');
          return;
        }
        const id = await createConversation({
          type: 'direct',
          participantIds: [targetUid],
          createdBy: profile.uid,
          title: recipient.fullName,
        });
        setActiveId(id);
      } catch (err) {
        toast.error(getFriendlyErrorMessage(err));
      }
    })();
  }, [searchParams, profile, conversations]);

  useEffect(() => {
    if (!activeId) {
      setMessages([]);
      return;
    }
    if (profile?.uid) {
      void markConversationRead(activeId, profile.uid).catch(() => null);
    }
    return subscribeToMessages(activeId, setMessages);
  }, [activeId, profile?.uid]);

  useEffect(() => {
    if (!activeId || !profile?.uid) return;
    const conv = conversations.find((c) => c.id === activeId);
    if ((conv?.unreadCounts?.[profile.uid] ?? 0) > 0) {
      void markConversationRead(activeId, profile.uid).catch(() => null);
    }
  }, [activeId, conversations, profile?.uid]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !activeId || (!text.trim() && !file)) return;
    try {
      await sendChatMessage({
        conversationId: activeId,
        sender: profile,
        text: text.trim(),
        file,
      });
      setText('');
      setFile(null);
    } catch (err) {
      toast.error(getFriendlyErrorMessage(err));
    }
  };

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !groupTitle.trim()) return;
    const ids = participantUids
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    try {
      const id = await createConversation({
        type: 'group',
        participantIds: ids,
        createdBy: profile.uid,
        title: groupTitle.trim(),
      });
      setGroupOpen(false);
      setGroupTitle('');
      setParticipantUids('');
      setActiveId(id);
      toast.success('Group conversation created.');
    } catch (err) {
      toast.error(getFriendlyErrorMessage(err));
    }
  };

  const activeConv = conversations.find((c) => c.id === activeId);

  return (
    <AppLayout>
      <div className="grid h-[calc(100vh-9rem)] gap-4 lg:grid-cols-3">
        {/* Conversation List */}
        <div className="flex flex-col rounded-xl border border-border bg-card overflow-hidden">
          <div className="flex items-center justify-between border-b border-border p-4">
            <h1 className="font-semibold">Messages</h1>
            <Dialog open={groupOpen} onOpenChange={setGroupOpen}>
              <DialogTrigger asChild>
                <Button size="sm" variant="outline">
                  <Plus className="h-3.5 w-3.5" />
                  Group
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>New Group Conversation</DialogTitle>
                </DialogHeader>
                <form onSubmit={handleCreateGroup} className="space-y-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="gTitle">Group Name</Label>
                    <Input id="gTitle" value={groupTitle} onChange={(e) => setGroupTitle(e.target.value)} required />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="gIds">Participant UIDs (comma-separated, optional)</Label>
                    <Input
                      id="gIds"
                      value={participantUids}
                      onChange={(e) => setParticipantUids(e.target.value)}
                      placeholder="uid1, uid2"
                    />
                  </div>
                  <Button type="submit" className="w-full">
                    Create Group Chat
                  </Button>
                </form>
              </DialogContent>
            </Dialog>
          </div>
          <div className="flex-1 overflow-y-auto divide-y divide-border">
            {conversations.length === 0 ? (
              <div className="p-6 text-center text-xs text-muted-foreground">
                No conversations yet. Find a classmate in Explore to start chatting.
              </div>
            ) : (
              conversations.map((c) => {
                const unread = profile?.uid ? c.unreadCounts?.[profile.uid] ?? 0 : 0;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setActiveId(c.id)}
                    className={`w-full text-left p-3.5 transition-colors hover:bg-secondary/60 ${
                      activeId === c.id ? 'bg-primary/10' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 font-medium text-sm truncate">
                        {c.type === 'group' && <Users className="h-3.5 w-3.5 text-primary shrink-0" />}
                        {c.title || 'Direct Conversation'}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {unread > 0 && (
                          <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-[11px] font-semibold text-primary-foreground">
                            {unread > 99 ? '99+' : unread}
                          </span>
                        )}
                        <span className="text-[11px] text-muted-foreground">
                          {formatRelativeTime(c.lastMessageAt)}
                        </span>
                      </div>
                    </div>
                    <p className="mt-1 truncate text-xs text-muted-foreground">{c.lastMessage || 'No messages yet'}</p>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Message Thread */}
        <div className="lg:col-span-2 flex flex-col rounded-xl border border-border bg-card overflow-hidden">
          {!activeConv ? (
            <div className="flex flex-1 items-center justify-center p-6">
              <EmptyState
                icon={MessageSquare}
                title="Select a conversation"
                description="Choose a chat from the sidebar or start a new group conversation."
              />
            </div>
          ) : (
            <>
              <div className="border-b border-border px-4 py-3 flex items-center justify-between">
                <div>
                  <h2 className="font-semibold text-sm">{activeConv.title || 'Conversation'}</h2>
                  <p className="text-xs text-muted-foreground">{activeConv.participantIds.length} participants</p>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-3">
                {messages.map((m) => {
                  const isMine = m.senderId === profile?.uid;
                  return (
                    <div key={m.id} className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}>
                      <div
                        className={`max-w-[78%] rounded-xl px-3.5 py-2 text-sm ${
                          isMine ? 'bg-primary text-primary-foreground' : 'bg-secondary text-secondary-foreground'
                        }`}
                      >
                        {!isMine && <p className="text-[11px] font-semibold opacity-75 mb-0.5">{m.senderName}</p>}
                        <p className="whitespace-pre-wrap">{m.text}</p>
                        {m.attachments?.map((a) => (
                          <a
                            key={a.url}
                            href={a.url}
                            target="_blank"
                            rel="noreferrer"
                            className="mt-1.5 block text-xs underline"
                          >
                            {a.name}
                          </a>
                        ))}
                      </div>
                      <div className="mt-1 flex items-center gap-2 text-[10px] text-muted-foreground">
                        <span>{formatRelativeTime(m.createdAt)}</span>
                        {isMine && !m.deletedAt && (
                          <button
                            type="button"
                            aria-label="Delete message"
                            onClick={() => void softDeleteChatMessage(activeConv.id, m.id)}
                            className="hover:text-destructive"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="relative border-t border-border p-3">
                {showEmojiPicker && (
                  <div className="mb-2 flex flex-wrap gap-1 rounded-xl border border-border bg-card p-2.5 shadow-lg">
                    {CHAT_EMOJIS.map((emoji) => (
                      <button
                        key={emoji}
                        type="button"
                        onClick={() => setText((prev) => `${prev}${emoji}`)}
                        className="flex h-7 w-7 items-center justify-center rounded-md text-base hover:bg-secondary transition-transform hover:scale-110"
                      >
                        {emoji}
                      </button>
                    ))}
                  </div>
                )}
                <form
                  onSubmit={(e) => {
                    setShowEmojiPicker(false);
                    void handleSend(e);
                  }}
                  className="flex items-center gap-2"
                >
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label="Insert emoji"
                    onClick={() => setShowEmojiPicker((prev) => !prev)}
                  >
                    <Smile className="h-4 w-4" />
                  </Button>
                  <label className="cursor-pointer rounded-lg p-2 text-muted-foreground hover:bg-secondary">
                    <Paperclip className="h-4 w-4" />
                    <input type="file" className="sr-only" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
                  </label>
                  <Input
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    placeholder={file ? `Attached: ${file.name}` : 'Type a message...'}
                    className="flex-1"
                  />
                  <Button type="submit" size="icon" aria-label="Send message" disabled={!text.trim() && !file}>
                    <Send className="h-4 w-4" />
                  </Button>
                </form>
              </div>
            </>
          )}
        </div>
      </div>
    </AppLayout>
  );
}
