import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { doc, getDoc } from 'firebase/firestore';
import {
  Check,
  CheckCheck,
  GraduationCap,
  GripVertical,
  Loader2,
  Maximize2,
  MessageSquare,
  Minimize2,
  PanelBottom,
  PanelLeft,
  PanelRight,
  PanelTop,
  Paperclip,
  Plus,
  Search,
  Send,
  Smile,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { AppLayout } from '@/components/layout/AppLayout';
import { useAuth } from '@/app/providers/AuthProvider';
import { requireDb } from '@/lib/firebase/config';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import {
  cancelChatRequest,
  canMessageUser,
  createConversation,
  fetchApprovedChatDirectory,
  markConversationRead,
  markMessagesAsSeen,
  respondToChatRequest,
  sendChatMessage,
  sendChatRequest,
  softDeleteChatMessage,
  subscribeToConversations,
  subscribeToIncomingChatRequests,
  subscribeToMessages,
  subscribeToOutgoingChatRequests,
} from '@/services/communicationService';
import { formatRelativeTime } from '@/lib/utils/dates';
import { getFriendlyErrorMessage } from '@/lib/utils/errors';
import type { ChatMessage, ChatRequest, Conversation, UserProfile } from '@/types';

type DockPosition = 'left' | 'top' | 'right' | 'bottom';
type ChatFilterTab = 'all' | 'direct' | 'group' | 'requests' | 'people';

const CHAT_EMOJIS = [
  '😀', '😄', '😂', '🥰', '😍', '🤩', '😎', '😌', '🤗', '🤝',
  '👍', '👏', '🙌', '🔥', '🌟', '💡', '🎉', '💯', '✅', '❤️',
  '😠', '😤', '😒', '🤨', '😱', '😰', '😢', '😭', '😴', '🙏',
];

export function MessagesPage() {
  const { profile } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [conversationsLoaded, setConversationsLoaded] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [incomingReqs, setIncomingReqs] = useState<ChatRequest[]>([]);
  const [outgoingReqs, setOutgoingReqs] = useState<ChatRequest[]>([]);

  const [text, setText] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);

  const [chatTab, setChatTab] = useState<ChatFilterTab>(() => {
    const tabParam = searchParams.get('tab');
    return tabParam === 'requests' || tabParam === 'people' || tabParam === 'direct' || tabParam === 'group' ? tabParam : 'all';
  });
  const [requestBusyId, setRequestBusyId] = useState<string | null>(null);
  const [cancelTargetReq, setCancelTargetReq] = useState<ChatRequest | null>(null);
  const [chatSearch, setChatSearch] = useState('');
  const [dock, setDock] = useState<DockPosition>(() => {
    const saved = localStorage.getItem('studyhub_msg_dock');
    return saved === 'top' || saved === 'right' || saved === 'bottom' || saved === 'left' ? saved : 'left';
  });
  const [minimized, setMinimized] = useState<boolean>(() => localStorage.getItem('studyhub_msg_min_v2') !== '0');
  const [hoverExpanded, setHoverExpanded] = useState(false);
  const [draggingSidebar, setDraggingSidebar] = useState(false);
  const [hasNewBelow, setHasNewBelow] = useState(false);
  const messagesContainerRef = useRef<HTMLDivElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const isAtBottomRef = useRef(true);
  const initialScrollDoneRef = useRef(false);
  const hoverCloseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [groupOpen, setGroupOpen] = useState(false);
  const [groupTitle, setGroupTitle] = useState('');
  const [groupMemberSearch, setGroupMemberSearch] = useState('');
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>([]);

  const directoryQuery = useQuery({
    queryKey: ['chat-directory'],
    queryFn: fetchApprovedChatDirectory,
    enabled: Boolean(profile?.uid),
  });

  const usersMap = useMemo(() => {
    const map: Record<string, UserProfile> = {};
    for (const u of directoryQuery.data ?? []) {
      map[u.uid] = u;
    }
    return map;
  }, [directoryQuery.data]);

  const updateDock = (next: DockPosition) => {
    setDock(next);
    localStorage.setItem('studyhub_msg_dock', next);
  };

  const toggleMinimized = () => {
    setMinimized((prev) => {
      const next = !prev;
      localStorage.setItem('studyhub_msg_min_v2', next ? '1' : '0');
      return next;
    });
  };

  useEffect(() => {
    if (!profile?.uid) return;
    return subscribeToConversations(profile.uid, (items) => {
      setConversations(items);
      setConversationsLoaded(true);
      if (!activeId && items.length > 0) {
        setActiveId(items[0].id);
      }
    });
  }, [profile?.uid, activeId]);

  useEffect(() => {
    if (!profile?.uid) return;
    const u1 = subscribeToIncomingChatRequests(profile.uid, setIncomingReqs);
    const u2 = subscribeToOutgoingChatRequests(profile.uid, setOutgoingReqs);
    return () => {
      u1();
      u2();
    };
  }, [profile?.uid]);

  useEffect(() => {
    const tabParam = searchParams.get('tab');
    if (tabParam === 'requests' || tabParam === 'people' || tabParam === 'direct' || tabParam === 'group' || tabParam === 'all') {
      setChatTab(tabParam);
      if (tabParam === 'requests' && minimized) {
        setMinimized(false);
      }
    }
  }, [searchParams, minimized]);

  // Handle ?with=<uid> deep link from Profiles / Directory
  useEffect(() => {
    const targetUid = searchParams.get('with');
    if (!targetUid || !profile || targetUid === profile.uid || !conversationsLoaded) return;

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
        const accepted =
          incomingReqs.some((r) => r.fromUid === targetUid && r.status === 'accepted') ||
          outgoingReqs.some((r) => r.toUid === targetUid && r.status === 'accepted');
        const check = canMessageUser(profile, recipient, accepted);
        if (!check.allowed) {
          toast.info(check.reason ?? 'Send a chat request to start messaging this user.');
          setChatTab('people');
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
  }, [searchParams, profile, conversations, conversationsLoaded, incomingReqs, outgoingReqs]);

  useEffect(() => {
    isAtBottomRef.current = true;
    initialScrollDoneRef.current = false;
    setHasNewBelow(false);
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

  useEffect(() => {
    if (!activeId || !profile?.uid || messages.length === 0) return;
    const unseenIds = messages
      .filter((m) => m.senderId !== profile.uid && !(m.readBy ?? []).includes(profile.uid))
      .map((m) => m.id);
    if (unseenIds.length > 0) {
      void markMessagesAsSeen(activeId, profile.uid, unseenIds).catch(() => null);
    }
  }, [activeId, messages, profile?.uid]);

  useEffect(() => {
    if (messages.length === 0) return;
    if (!initialScrollDoneRef.current) {
      initialScrollDoneRef.current = true;
      messagesEndRef.current?.scrollIntoView({ behavior: 'auto' });
      setHasNewBelow(false);
      return;
    }
    const lastMsg = messages[messages.length - 1];
    if (isAtBottomRef.current || lastMsg?.senderId === profile?.uid) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
      setHasNewBelow(false);
    } else {
      setHasNewBelow(true);
    }
  }, [messages, profile?.uid]);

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
    try {
      const id = await createConversation({
        type: 'group',
        participantIds: selectedMemberIds,
        createdBy: profile.uid,
        title: groupTitle.trim(),
      });
      setGroupOpen(false);
      setGroupTitle('');
      setGroupMemberSearch('');
      setSelectedMemberIds([]);
      setActiveId(id);
      setChatTab('all');
      toast.success('Message group created.');
    } catch (err) {
      toast.error(getFriendlyErrorMessage(err));
    }
  };

  const resolveConversationMeta = (c: Conversation) => {
    if (c.type === 'group') {
      return {
        displayName: c.title || 'Group Chat',
        photoURL: c.photoURL,
        otherUid: undefined,
        online: false,
      };
    }
    const otherUid = c.participantIds.find((id) => id !== profile?.uid);
    const contact = otherUid ? usersMap[otherUid] : undefined;
    return {
      displayName: contact?.fullName || c.title || 'Direct Conversation',
      photoURL: contact?.photoURL,
      otherUid,
      online: contact?.onlineStatusPreference,
    };
  };

  const pendingIncoming = incomingReqs.filter((r) => r.status === 'pending');

  const deduplicatedConversations = useMemo(() => {
    const seenDirectContacts = new Set<string>();
    const result: Conversation[] = [];
    for (const c of conversations) {
      if (c.type === 'direct') {
        const otherUid = c.participantIds.find((id) => id !== profile?.uid);
        if (otherUid) {
          if (seenDirectContacts.has(otherUid)) continue;
          seenDirectContacts.add(otherUid);
        }
      }
      result.push(c);
    }
    return result;
  }, [conversations, profile?.uid]);

  const filteredConversations = useMemo(() => {
    const q = chatSearch.trim().toLowerCase();
    return deduplicatedConversations.filter((c) => {
      if (chatTab === 'direct' && c.type !== 'direct') return false;
      if (chatTab === 'group' && c.type !== 'group') return false;
      if (!q) return true;
      const meta = resolveConversationMeta(c);
      return (
        meta.displayName.toLowerCase().includes(q) ||
        (c.lastMessage ?? '').toLowerCase().includes(q)
      );
    });
  }, [deduplicatedConversations, chatTab, chatSearch, usersMap, profile?.uid]);

  const otherPeople = useMemo(() => {
    const q = chatSearch.trim().toLowerCase();
    return (directoryQuery.data ?? []).filter((u) => {
      if (u.uid === profile?.uid) return false;
      if (!q) return true;
      return (
        (u.fullName ?? '').toLowerCase().includes(q) ||
        (u.username ?? '').toLowerCase().includes(q) ||
        (u.schoolName ?? '').toLowerCase().includes(q) ||
        (u.department ?? '').toLowerCase().includes(q)
      );
    });
  }, [directoryQuery.data, profile?.uid, chatSearch]);

  const activeConv = conversations.find((c) => c.id === activeId);
  const activeMeta = activeConv ? resolveConversationMeta(activeConv) : null;

  const isHorizontalDock = dock === 'top' || dock === 'bottom';

  const effectiveMinimized = minimized && !hoverExpanded;

  const startSidebarDrag = (e: React.PointerEvent) => {
    if (isHorizontalDock) return;
    e.preventDefault();
    setDraggingSidebar(true);
    const onPointerUp = (upEvent: PointerEvent) => {
      setDraggingSidebar(false);
      const mid = window.innerWidth / 2;
      updateDock(upEvent.clientX > mid ? 'right' : 'left');
      window.removeEventListener('pointerup', onPointerUp);
    };
    window.addEventListener('pointerup', onPointerUp);
  };

  const contactListPanel = (
    <div
      onMouseEnter={() => {
        if (hoverCloseTimerRef.current) {
          clearTimeout(hoverCloseTimerRef.current);
          hoverCloseTimerRef.current = null;
        }
        if (minimized) setHoverExpanded(true);
      }}
      onMouseLeave={() => {
        if (!minimized) return;
        hoverCloseTimerRef.current = setTimeout(() => {
          setHoverExpanded(false);
        }, 140);
      }}
      className={`flex flex-col rounded-xl border border-border bg-card overflow-hidden transition-all duration-200 ease-out ${
        draggingSidebar ? 'ring-2 ring-primary opacity-90 select-none' : ''
      } ${
        effectiveMinimized
          ? isHorizontalDock
            ? 'h-auto'
            : 'w-16 sm:w-20 shrink-0'
          : isHorizontalDock
            ? 'h-64 shrink-0'
            : 'w-64 sm:w-72 lg:w-80 xl:w-96 shrink-0'
      }`}
    >
      {/* Top Bar: Search + Group + Dock + Minimize */}
      <div className="border-b border-border p-2.5 space-y-2">
        <div className="flex items-center justify-between gap-1.5">
          {!isHorizontalDock && (
            <button
              type="button"
              onPointerDown={startSidebarDrag}
              title="Drag to left or right edge to dock"
              className="cursor-grab active:cursor-grabbing text-muted-foreground hover:text-foreground p-0.5 select-none"
            >
              <GripVertical className="h-4 w-4" />
            </button>
          )}
          {!effectiveMinimized && <h1 className="font-semibold text-sm px-1">Messages</h1>}
          <div className="flex items-center gap-1 ml-auto">
            {!effectiveMinimized && (
              <>
                <Button
                  type="button"
                  size="icon"
                  variant={dock === 'left' ? 'secondary' : 'ghost'}
                  className="h-7 w-7"
                  title="Dock left"
                  onClick={() => updateDock('left')}
                >
                  <PanelLeft className="h-3.5 w-3.5" />
                </Button>
                <Button
                  type="button"
                  size="icon"
                  variant={dock === 'top' ? 'secondary' : 'ghost'}
                  className="h-7 w-7"
                  title="Dock top"
                  onClick={() => updateDock('top')}
                >
                  <PanelTop className="h-3.5 w-3.5" />
                </Button>
                <Button
                  type="button"
                  size="icon"
                  variant={dock === 'right' ? 'secondary' : 'ghost'}
                  className="h-7 w-7"
                  title="Dock right"
                  onClick={() => updateDock('right')}
                >
                  <PanelRight className="h-3.5 w-3.5" />
                </Button>
                <Button
                  type="button"
                  size="icon"
                  variant={dock === 'bottom' ? 'secondary' : 'ghost'}
                  className="h-7 w-7"
                  title="Dock bottom"
                  onClick={() => updateDock('bottom')}
                >
                  <PanelBottom className="h-3.5 w-3.5" />
                </Button>
              </>
            )}
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="h-7 w-7"
              title={minimized ? 'Expand contacts' : 'Minimize contacts'}
              onClick={toggleMinimized}
            >
              {minimized ? <Maximize2 className="h-3.5 w-3.5" /> : <Minimize2 className="h-3.5 w-3.5" />}
            </Button>
            {!effectiveMinimized && (
              <Dialog open={groupOpen} onOpenChange={setGroupOpen}>
                <DialogTrigger asChild>
                  <Button size="sm" variant="outline" className="h-7 px-2 text-xs">
                    <Plus className="h-3.5 w-3.5" />
                    Group
                  </Button>
                </DialogTrigger>
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle>New Message Group</DialogTitle>
                  </DialogHeader>
                  <form onSubmit={handleCreateGroup} className="space-y-4">
                    <div className="space-y-1.5">
                      <Label htmlFor="gTitle">Group Name</Label>
                      <Input
                        id="gTitle"
                        placeholder="e.g. Software Eng Study Group"
                        value={groupTitle}
                        onChange={(e) => setGroupTitle(e.target.value)}
                        required
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="gMemberSearch">Add Members (optional)</Label>
                      <Input
                        id="gMemberSearch"
                        placeholder="Search students or admins by name..."
                        value={groupMemberSearch}
                        onChange={(e) => setGroupMemberSearch(e.target.value)}
                      />
                      <div className="max-h-48 overflow-y-auto rounded-lg border border-border divide-y divide-border">
                        {(directoryQuery.data ?? [])
                          .filter(
                            (u) =>
                              u.uid !== profile?.uid &&
                              (!groupMemberSearch.trim() ||
                                (u.fullName ?? '').toLowerCase().includes(groupMemberSearch.trim().toLowerCase()) ||
                                (u.username ?? '').toLowerCase().includes(groupMemberSearch.trim().toLowerCase()))
                          )
                          .map((u) => {
                            const checked = selectedMemberIds.includes(u.uid);
                            return (
                              <label
                                key={u.uid}
                                className="flex items-center gap-2.5 p-2 text-sm cursor-pointer hover:bg-secondary/50"
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() =>
                                    setSelectedMemberIds((prev) =>
                                      checked ? prev.filter((id) => id !== u.uid) : [...prev, u.uid]
                                    )
                                  }
                                />
                                <Avatar src={u.photoURL} name={u.fullName} size="sm" />
                                <div className="min-w-0 flex-1">
                                  <p className="truncate font-medium text-xs">{u.fullName}</p>
                                  <p className="truncate text-[10px] text-muted-foreground">
                                    {u.schoolName || u.department || u.role}
                                  </p>
                                </div>
                              </label>
                            );
                          })}
                      </div>
                      {selectedMemberIds.length > 0 && (
                        <p className="text-xs text-muted-foreground">{selectedMemberIds.length} member(s) selected</p>
                      )}
                    </div>
                    <Button type="submit" className="w-full">
                      Create Group Chat
                    </Button>
                  </form>
                </DialogContent>
              </Dialog>
            )}
          </div>
        </div>

        {!effectiveMinimized && (
          <>
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={chatSearch}
                onChange={(e) => setChatSearch(e.target.value)}
                placeholder="Search contacts, groups, or people..."
                className="h-8 pl-8 text-xs"
              />
            </div>

            <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'direct', label: 'Contacts' },
                  { id: 'group', label: 'Groups' },
                  { id: 'requests', label: 'Requests', badge: pendingIncoming.length },
                  { id: 'people', label: 'People' },
                ] as Array<{ id: ChatFilterTab; label: string; badge?: number }>
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setChatTab(tab.id)}
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium whitespace-nowrap transition-colors ${
                    chatTab === tab.id
                      ? 'bg-primary text-primary-foreground'
                      : 'bg-secondary/60 text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {tab.label}
                  {tab.badge ? (
                    <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] text-destructive-foreground">
                      {tab.badge}
                    </span>
                  ) : null}
                </button>
              ))}
            </div>
          </>
        )}
      </div>

      {/* Contact List / Minimized Strip / Requests / People */}
      <div
        className={`flex-1 overflow-auto ${
          effectiveMinimized && isHorizontalDock ? 'flex flex-row items-center gap-2 p-2' : 'divide-y divide-border'
        }`}
      >
        {effectiveMinimized ? (
          deduplicatedConversations.map((c) => {
            const meta = resolveConversationMeta(c);
            const unread = profile?.uid ? c.unreadCounts?.[profile.uid] ?? 0 : 0;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => setActiveId(c.id)}
                title={meta.displayName}
                className={`relative flex items-center justify-center p-2.5 transition-colors hover:bg-secondary/60 ${
                  effectiveMinimized && !isHorizontalDock ? 'w-full' : 'rounded-lg'
                } ${activeId === c.id ? 'bg-primary/15' : ''}`}
              >
                <Avatar src={meta.photoURL} name={meta.displayName} size="sm" online={meta.online} />
                {unread > 0 && (
                  <span className="absolute right-1.5 top-1.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[9px] font-bold text-primary-foreground">
                    {unread > 99 ? '99+' : unread}
                  </span>
                )}
              </button>
            );
          })
        ) : chatTab === 'requests' ? (
          <div className="p-3 space-y-4">
            {pendingIncoming.length === 0 &&
            outgoingReqs.filter((r) => r.status !== 'accepted').length === 0 ? (
              <p className="text-center text-xs text-muted-foreground py-6">
                No chat requests yet. Browse People to connect with classmates!
              </p>
            ) : (
              <>
                {pendingIncoming.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Incoming ({pendingIncoming.length})
                    </p>
                    {pendingIncoming.map((req) => {
                      const sender = usersMap[req.fromUid];
                      const academic = [
                        req.fromSchoolName || sender?.schoolName,
                        req.fromGrade || sender?.grade,
                        req.fromDepartment || sender?.department,
                      ]
                        .filter(Boolean)
                        .join(' · ');
                      const isBusy = requestBusyId === req.id;

                      return (
                        <div key={req.id} className="rounded-lg border border-border p-2.5 space-y-2">
                          <div className="flex items-start gap-2.5">
                            <Link to={`/app/users/${req.fromUid}`} className="shrink-0">
                              <Avatar src={req.fromPhotoURL || sender?.photoURL} name={req.fromName} size="sm" />
                            </Link>
                            <div className="min-w-0 flex-1">
                              <Link
                                to={`/app/users/${req.fromUid}`}
                                className="text-xs font-semibold hover:underline truncate block"
                              >
                                {req.fromName}
                              </Link>
                              {academic ? (
                                <p className="flex items-center gap-1 text-[11px] text-muted-foreground truncate">
                                  <GraduationCap className="h-3 w-3 shrink-0" />
                                  <span className="truncate">{academic}</span>
                                </p>
                              ) : (
                                <p className="text-[11px] text-muted-foreground">Wants to chat with you</p>
                              )}
                              <p className="text-[10px] text-muted-foreground">
                                {formatRelativeTime(req.createdAt)}
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            <Button
                              size="sm"
                              className="h-7 flex-1 text-xs"
                              disabled={isBusy}
                              onClick={() => {
                                if (!profile) return;
                                setRequestBusyId(req.id);
                                void respondToChatRequest(req, 'accepted', profile)
                                  .then((convId) => {
                                    toast.success(`Accepted chat with ${req.fromName}.`);
                                    if (convId) {
                                      setActiveId(convId);
                                      setChatTab('all');
                                    }
                                  })
                                  .catch((e) => toast.error(getFriendlyErrorMessage(e)))
                                  .finally(() => setRequestBusyId(null));
                              }}
                            >
                              {isBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                              Accept
                            </Button>
                            <Button
                              size="sm"
                              variant="destructive"
                              className="h-7 flex-1 text-xs"
                              disabled={isBusy}
                              onClick={() => {
                                if (!profile) return;
                                setRequestBusyId(req.id);
                                void respondToChatRequest(req, 'declined', profile)
                                  .then(() => toast.info('Chat request declined.'))
                                  .catch((e) => toast.error(getFriendlyErrorMessage(e)))
                                  .finally(() => setRequestBusyId(null));
                              }}
                            >
                              {isBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <X className="h-3.5 w-3.5" />}
                              Decline
                            </Button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {outgoingReqs.filter((r) => r.status !== 'accepted').length > 0 && (
                  <div className="space-y-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Outgoing ({outgoingReqs.filter((r) => r.status !== 'accepted').length})
                    </p>
                    {outgoingReqs
                      .filter((r) => r.status !== 'accepted')
                      .map((req) => {
                        const recipient = usersMap[req.toUid];
                        const isBusy = requestBusyId === req.id;
                        const isPending = req.status === 'pending';
                        const isDeclined = req.status === 'declined' || req.status === 'rejected';
                        const statusLabel = isPending
                          ? 'Pending'
                          : isDeclined
                            ? 'Declined'
                            : 'Canceled';

                        return (
                          <div
                            key={req.id}
                            className="flex items-center justify-between gap-2 rounded-lg border border-border p-2.5"
                          >
                            <Link to={`/app/users/${req.toUid}`} className="flex items-center gap-2 min-w-0 flex-1">
                              <Avatar src={req.toPhotoURL || recipient?.photoURL} name={req.toName} size="sm" />
                              <div className="min-w-0">
                                <span className="text-xs font-medium truncate hover:underline block">
                                  {req.toName}
                                </span>
                                <span className="text-[10px] text-muted-foreground block">
                                  {formatRelativeTime(req.updatedAt || req.createdAt)}
                                </span>
                              </div>
                            </Link>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <Badge
                                variant={isPending ? 'warning' : 'outline'}
                                className="text-[10px]"
                              >
                                {statusLabel}
                              </Badge>
                              {isPending ? (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-7 px-2 text-[11px]"
                                  disabled={isBusy}
                                  onClick={() => setCancelTargetReq(req)}
                                >
                                  {isBusy ? <Loader2 className="h-3 w-3 animate-spin" /> : 'Cancel'}
                                </Button>
                              ) : recipient && profile ? (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="h-7 px-2 text-[11px]"
                                  disabled={isBusy}
                                  onClick={() => {
                                    setRequestBusyId(req.id);
                                    void sendChatRequest(profile, recipient)
                                      .then(() => toast.success(`Chat request sent to ${recipient.fullName}.`))
                                      .catch((e) => toast.error(getFriendlyErrorMessage(e)))
                                      .finally(() => setRequestBusyId(null));
                                  }}
                                >
                                  Resend
                                </Button>
                              ) : null}
                            </div>
                          </div>
                        );
                      })}
                  </div>
                )}
              </>
            )}
          </div>
        ) : chatTab === 'people' ? (
          <div className="divide-y divide-border">
            {directoryQuery.isLoading ? (
              <p className="p-6 text-center text-xs text-muted-foreground">Loading students...</p>
            ) : directoryQuery.isError ? (
              <p className="p-6 text-center text-xs text-destructive">
                {getFriendlyErrorMessage(directoryQuery.error)}
              </p>
            ) : otherPeople.length === 0 ? (
              <p className="p-6 text-center text-xs text-muted-foreground">No users found.</p>
            ) : (
              otherPeople.map((person) => {
                const existingDirect = conversations.find(
                  (c) => c.type === 'direct' && c.participantIds.includes(person.uid)
                );
                const incoming = incomingReqs.find((r) => r.fromUid === person.uid);
                const outgoing = outgoingReqs.find((r) => r.toUid === person.uid);
                const accepted = incoming?.status === 'accepted' || outgoing?.status === 'accepted';
                const canDirect = profile ? canMessageUser(profile, person, accepted).allowed : false;

                return (
                  <div key={person.uid} className="flex items-center justify-between gap-2 p-3 hover:bg-secondary/40">
                    <Link to={`/app/users/${person.uid}`} className="flex items-center gap-2.5 min-w-0 flex-1">
                      <Avatar
                        src={person.photoURL}
                        name={person.fullName}
                        size="sm"
                        online={person.onlineStatusPreference}
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold truncate hover:underline">{person.fullName}</p>
                        <p className="text-[11px] text-muted-foreground truncate">
                          {person.schoolName || person.department || 'Student'}
                        </p>
                      </div>
                    </Link>
                    {existingDirect ? (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs"
                        onClick={() => {
                          setActiveId(existingDirect.id);
                          setChatTab('all');
                        }}
                      >
                        Chat
                      </Button>
                    ) : incoming?.status === 'pending' ? (
                      <Button
                        size="sm"
                        className="h-7 text-xs"
                        onClick={() => {
                          if (!profile) return;
                          void respondToChatRequest(incoming, 'accepted', profile)
                            .then((convId) => {
                              toast.success(`Accepted chat with ${person.fullName}.`);
                              if (convId) {
                                setActiveId(convId);
                                setChatTab('all');
                              }
                            })
                            .catch((e) => toast.error(getFriendlyErrorMessage(e)));
                        }}
                      >
                        Accept
                      </Button>
                    ) : canDirect ? (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs"
                        onClick={() => navigate(`/app/messages?with=${person.uid}`)}
                      >
                        Message
                      </Button>
                    ) : outgoing?.status === 'pending' ? (
                      <div className="flex items-center gap-1.5">
                        <Badge variant="warning" className="text-[10px]">
                          Pending
                        </Badge>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 px-2 text-[11px]"
                          onClick={() => setCancelTargetReq(outgoing)}
                        >
                          Cancel
                        </Button>
                      </div>
                    ) : (
                      <Button
                        size="sm"
                        className="h-7 text-xs"
                        disabled={requestBusyId === `${profile?.uid}_${person.uid}`}
                        onClick={() => {
                          if (!profile) return;
                          const busyKey = `${profile.uid}_${person.uid}`;
                          setRequestBusyId(busyKey);
                          void sendChatRequest(profile, person)
                            .then(() => toast.success(`Chat request sent to ${person.fullName}.`))
                            .catch((e) => toast.error(getFriendlyErrorMessage(e)))
                            .finally(() => setRequestBusyId(null));
                        }}
                      >
                        <UserPlus className="h-3 w-3" />
                        Request
                      </Button>
                    )}
                  </div>
                );
              })
            )}
          </div>
        ) : filteredConversations.length === 0 && !(chatSearch.trim() && (chatTab === 'all' || chatTab === 'direct') && otherPeople.length > 0) ? (
          <div className="p-6 text-center text-xs text-muted-foreground">
            No conversations yet. Switch to <strong>People</strong> to send a chat request or create a <strong>Group</strong>.
          </div>
        ) : (
          <>
            {filteredConversations.map((c) => {
            const meta = resolveConversationMeta(c);
            const unread = profile?.uid ? c.unreadCounts?.[profile.uid] ?? 0 : 0;
            return (
              <div
                key={c.id}
                role="button"
                tabIndex={0}
                onClick={() => setActiveId(c.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') setActiveId(c.id);
                }}
                className={`flex items-center gap-3 p-3 cursor-pointer transition-colors hover:bg-secondary/60 ${
                  activeId === c.id ? 'bg-primary/15' : ''
                }`}
              >
                {meta.otherUid ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      navigate(`/app/users/${meta.otherUid}`);
                    }}
                    title={`View ${meta.displayName}'s profile`}
                    className="shrink-0"
                  >
                    <Avatar src={meta.photoURL} name={meta.displayName} size="md" online={meta.online} />
                  </button>
                ) : (
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary">
                    <Users className="h-4 w-4" />
                  </span>
                )}

                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    {meta.otherUid ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          navigate(`/app/users/${meta.otherUid}`);
                        }}
                        className="truncate font-semibold text-sm text-left hover:underline"
                      >
                        {meta.displayName}
                      </button>
                    ) : (
                      <span className="truncate font-semibold text-sm">{meta.displayName}</span>
                    )}
                    <span className="text-[11px] text-muted-foreground shrink-0">
                      {formatRelativeTime(c.lastMessageAt)}
                    </span>
                  </div>
                  <div className="mt-0.5 flex items-center justify-between gap-2">
                    <p className="truncate text-xs text-muted-foreground">{c.lastMessage || 'No messages yet'}</p>
                    {unread > 0 && (
                      <span className="inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-primary px-1.5 text-[11px] font-semibold text-primary-foreground">
                        {unread > 99 ? '99+' : unread}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
          {chatSearch.trim() && (chatTab === 'all' || chatTab === 'direct') && otherPeople.length > 0 && (
            <div className="divide-y divide-border">
              <div className="bg-secondary/40 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                People
              </div>
              {otherPeople.slice(0, 15).map((person) => {
                const existingDirect = conversations.find(
                  (c) => c.type === 'direct' && c.participantIds.includes(person.uid)
                );
                const incoming = incomingReqs.find((r) => r.fromUid === person.uid);
                const outgoing = outgoingReqs.find((r) => r.toUid === person.uid);
                const accepted = incoming?.status === 'accepted' || outgoing?.status === 'accepted';
                const canDirect = profile ? canMessageUser(profile, person, accepted).allowed : false;

                return (
                  <div key={`search-person-${person.uid}`} className="flex items-center justify-between gap-2 p-3 hover:bg-secondary/40">
                    <Link to={`/app/users/${person.uid}`} className="flex items-center gap-2.5 min-w-0 flex-1">
                      <Avatar
                        src={person.photoURL}
                        name={person.fullName}
                        size="sm"
                        online={person.onlineStatusPreference}
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold truncate hover:underline">{person.fullName}</p>
                        <p className="text-[11px] text-muted-foreground truncate">
                          {person.schoolName || person.department || 'Student'}
                        </p>
                      </div>
                    </Link>
                    {existingDirect ? (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs"
                        onClick={() => setActiveId(existingDirect.id)}
                      >
                        Chat
                      </Button>
                    ) : canDirect ? (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs"
                        onClick={() => navigate(`/app/messages?with=${person.uid}`)}
                      >
                        Message
                      </Button>
                    ) : outgoing?.status === 'pending' ? (
                      <div className="flex items-center gap-1.5">
                        <Badge variant="warning" className="text-[10px]">
                          Pending
                        </Badge>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 px-2 text-[11px]"
                          onClick={() => setCancelTargetReq(outgoing)}
                        >
                          Cancel
                        </Button>
                      </div>
                    ) : (
                      <Button
                        size="sm"
                        className="h-7 text-xs"
                        disabled={requestBusyId === `${profile?.uid}_${person.uid}`}
                        onClick={() => {
                          if (!profile) return;
                          const busyKey = `${profile.uid}_${person.uid}`;
                          setRequestBusyId(busyKey);
                          void sendChatRequest(profile, person)
                            .then(() => toast.success(`Chat request sent to ${person.fullName}.`))
                            .catch((e) => toast.error(getFriendlyErrorMessage(e)))
                            .finally(() => setRequestBusyId(null));
                        }}
                      >
                        <UserPlus className="h-3 w-3" />
                        Request
                      </Button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
          </>
        )}
      </div>
    </div>
  );

  const threadPanel = (
    <div className="flex flex-1 min-w-0 min-h-0 flex-col rounded-xl border border-border bg-card overflow-hidden">
      {!activeConv || !activeMeta ? (
        <div className="flex flex-1 items-center justify-center p-6">
          <EmptyState
            icon={MessageSquare}
            title="Select a conversation"
            description="Choose a contact from the list, browse People to send a chat request, or create a Group."
          />
        </div>
      ) : (
        <>
          <div className="border-b border-border px-4 py-2.5 flex items-center justify-between gap-3">
            {activeMeta.otherUid ? (
              <Link to={`/app/users/${activeMeta.otherUid}`} className="flex items-center gap-3 min-w-0 group">
                <Avatar src={activeMeta.photoURL} name={activeMeta.displayName} size="sm" online={activeMeta.online} />
                <div className="min-w-0">
                  <h2 className="font-semibold text-sm truncate group-hover:underline">{activeMeta.displayName}</h2>
                  <p className="text-[11px] text-muted-foreground">
                    {activeMeta.online ? 'Online · Click to view profile' : 'Click to view profile'}
                  </p>
                </div>
              </Link>
            ) : (
              <div className="flex items-center gap-3 min-w-0">
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/15 text-primary">
                  <Users className="h-4 w-4" />
                </span>
                <div>
                  <h2 className="font-semibold text-sm truncate">{activeMeta.displayName}</h2>
                  <p className="text-[11px] text-muted-foreground">{activeConv.participantIds.length} members</p>
                </div>
              </div>
            )}
          </div>

          <div
            ref={messagesContainerRef}
            onScroll={() => {
              const el = messagesContainerRef.current;
              if (!el) return;
              const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 100;
              isAtBottomRef.current = atBottom;
              if (atBottom) setHasNewBelow(false);
            }}
            className="relative flex-1 overflow-y-auto p-4 space-y-2.5 bg-secondary/10"
          >
            {messages.map((m) => {
              const isMine = m.senderId === profile?.uid;
              return (
                <div key={m.id} className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}>
                  <div
                    className={`max-w-[78%] rounded-2xl px-3.5 py-2 text-sm shadow-sm ${
                      isMine
                        ? 'bg-primary text-primary-foreground rounded-br-sm'
                        : 'bg-card border border-border text-foreground rounded-bl-sm'
                    }`}
                  >
                    {!isMine && activeConv.type === 'group' && (
                      <Link
                        to={`/app/users/${m.senderId}`}
                        className="text-[11px] font-semibold text-primary hover:underline mb-0.5 block"
                      >
                        {m.senderName}
                      </Link>
                    )}
                    <p className="whitespace-pre-wrap break-words">{m.text}</p>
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
                  <div className="mt-1 flex items-center gap-1.5 text-[10px] text-muted-foreground">
                    <span>{formatRelativeTime(m.createdAt)}</span>
                    {isMine &&
                      ((m.readBy ?? []).some((id) => id !== profile?.uid) ? (
                        <span title="Seen">
                          <CheckCheck className="h-3.5 w-3.5 text-primary" />
                        </span>
                      ) : (
                        <span title="Delivered">
                          <Check className="h-3.5 w-3.5 text-muted-foreground" />
                        </span>
                      ))}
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
            <div ref={messagesEndRef} />
          </div>
          {hasNewBelow && (
            <div className="flex justify-center py-1 bg-secondary/20 border-t border-border">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                className="h-7 text-xs rounded-full"
                onClick={() => {
                  messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
                  setHasNewBelow(false);
                }}
              >
                New Messages ↓
              </Button>
            </div>
          )}

          <div className="relative border-t border-border p-3 bg-card">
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
                placeholder={file ? `Attached: ${file.name}` : 'Write a message...'}
              />
              <Button type="submit" size="icon" aria-label="Send message">
                <Send className="h-4 w-4" />
              </Button>
            </form>
          </div>
        </>
      )}
    </div>
  );

  return (
    <AppLayout>
      <div
        className={`flex h-[calc(100dvh-9.5rem)] sm:h-[calc(100vh-9rem)] gap-2 sm:gap-3 ${
          dock === 'top'
            ? 'flex-col'
            : dock === 'bottom'
              ? 'flex-col-reverse'
              : dock === 'right'
                ? 'flex-row-reverse'
                : 'flex-row'
        }`}
      >
        {contactListPanel}
        {threadPanel}
      </div>

      <Dialog open={Boolean(cancelTargetReq)} onOpenChange={(open) => !open && setCancelTargetReq(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Cancel Chat Request?</DialogTitle>
            <DialogDescription>
              Are you sure you want to cancel your pending chat request to{' '}
              <strong>{cancelTargetReq?.toName}</strong>?
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setCancelTargetReq(null)}
              disabled={Boolean(cancelTargetReq && requestBusyId === cancelTargetReq.id)}
            >
              Keep Request
            </Button>
            <Button
              variant="destructive"
              disabled={Boolean(cancelTargetReq && requestBusyId === cancelTargetReq.id)}
              onClick={() => {
                if (!cancelTargetReq || !profile) return;
                setRequestBusyId(cancelTargetReq.id);
                void cancelChatRequest(cancelTargetReq.id, profile.uid)
                  .then(() => {
                    toast.success('Chat request canceled.');
                    setCancelTargetReq(null);
                  })
                  .catch((e) => toast.error(getFriendlyErrorMessage(e)))
                  .finally(() => setRequestBusyId(null));
              }}
            >
              {cancelTargetReq && requestBusyId === cancelTargetReq.id && (
                <Loader2 className="h-4 w-4 animate-spin" />
              )}
              Cancel Request
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}
