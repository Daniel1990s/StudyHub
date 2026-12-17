import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Capacitor } from '@capacitor/core';
import { doc, getDoc } from 'firebase/firestore';
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Ban,
  Bell,
  BellOff,
  Check,
  CheckCheck,
  Clock,
  Copy,
  Edit2,
  FileText,
  Flag,
  Forward,
  GraduationCap,
  GripVertical,
  Loader2,
  MailWarning,
  Maximize2,
  MessageSquare,
  Mic,
  Minimize2,
  MoreVertical,
  PanelBottom,
  PanelLeft,
  PanelRight,
  PanelTop,
  Paperclip,
  Pin,
  PinOff,
  Plus,
  Reply,
  Search,
  Send,
  Smile,
  SmilePlus,
  Square,
  Trash2,
  UserMinus,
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
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { blockUser, submitReport, unblockUser } from '@/services/communityService';
import {
  canDeleteMessageForEveryone,
  cancelChatRequest,
  canMessageUser,
  createConversation,
  deleteChatMessageForSelf,
  editChatMessage,
  markConversationRead,
  markConversationUnread,
  markMessagesAsSeen,
  pinChatMessage,
  removeChatConnection,
  respondToChatRequest,
  sendChatMessage,
  sendChatRequest,
  setConversationPreference,
  setDisappearingMessages,
  setTypingStatus,
  softDeleteChatMessage,
  subscribeToApprovedChatDirectory,
  subscribeToConversationPreferences,
  subscribeToConversations,
  subscribeToIncomingChatRequests,
  subscribeToMessages,
  subscribeToOutgoingChatRequests,
  toggleMessageReaction,
} from '@/services/communicationService';
import { formatRelativeTime } from '@/lib/utils/dates';
import { getFriendlyErrorMessage } from '@/lib/utils/errors';
import { isUserOnline, toMillis, useNow } from '@/lib/utils/presence';
import type { ChatMessage, ChatRequest, Conversation, ConversationPreference, UserProfile } from '@/types';

type DockPosition = 'left' | 'top' | 'right' | 'bottom';
type ChatFilterTab = 'all' | 'unread' | 'pinned' | 'archived' | 'direct' | 'group' | 'requests' | 'people';

const QUICK_REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🙏'];
const REPORT_REASONS = [
  'Harassment or bullying',
  'Spam',
  'Inappropriate content',
  'Impersonation',
  'Other',
] as const;

const CHAT_EMOJIS = [
  '😀', '😄', '😂', '🥰', '😍', '🤩', '😎', '😌', '🤗', '🤝',
  '👍', '👏', '🙌', '🔥', '🌟', '💡', '🎉', '💯', '✅', '❤️',
  '😠', '😤', '😒', '🤨', '😱', '😰', '😢', '😭', '😴', '🙏',
];

export function MessagesPage() {
  const { profile, role, refreshAuth } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [conversationsLoaded, setConversationsLoaded] = useState(false);
  const [convPrefs, setConvPrefs] = useState<Record<string, ConversationPreference>>({});
  const isNativeAndroid = Capacitor.isNativePlatform();
  const [activeId, setActiveId] = useState<string | null>(() => {
    const initial = searchParams.get('chat');
    return initial || null;
  });
  const activeIdRef = useRef<string | null>(activeId);
  useEffect(() => {
    activeIdRef.current = activeId;
    if (isNativeAndroid && activeId) {
      document.body.dataset.chatThreadOpen = '1';
    } else {
      delete document.body.dataset.chatThreadOpen;
    }
    return () => {
      delete document.body.dataset.chatThreadOpen;
    };
  }, [activeId, isNativeAndroid]);

  useEffect(() => {
    const onCloseThread = () => setActiveId(null);
    window.addEventListener('studyhub-close-chat-thread', onCloseThread);
    return () => window.removeEventListener('studyhub-close-chat-thread', onCloseThread);
  }, []);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [incomingReqs, setIncomingReqs] = useState<ChatRequest[]>([]);
  const [outgoingReqs, setOutgoingReqs] = useState<ChatRequest[]>([]);

  const [text, setText] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [replyingTo, setReplyingTo] = useState<ChatMessage | null>(null);
  const [editingMsg, setEditingMsg] = useState<ChatMessage | null>(null);
  const [editText, setEditText] = useState('');
  const [editSaving, setEditSaving] = useState(false);
  const [reactionTargetMsgId, setReactionTargetMsgId] = useState<string | null>(null);
  const [deleteMsgTarget, setDeleteMsgTarget] = useState<ChatMessage | null>(null);
  const [deleteMsgBusy, setDeleteMsgBusy] = useState(false);
  const [threadSearchOpen, setThreadSearchOpen] = useState(false);
  const [threadSearchQuery, setThreadSearchQuery] = useState('');
  const [headerMenuOpen, setHeaderMenuOpen] = useState(false);
  const [deleteConvConfirmOpen, setDeleteConvConfirmOpen] = useState(false);
  const [blockConvConfirmOpen, setBlockConvConfirmOpen] = useState(false);
  const [removeConnConfirmOpen, setRemoveConnConfirmOpen] = useState(false);
  const [reportConvOpen, setReportConvOpen] = useState(false);
  const [reportReason, setReportReason] = useState<string>(REPORT_REASONS[0]);
  const [reportDescription, setReportDescription] = useState('');
  const [actionBusy, setActionBusy] = useState(false);
  const [forwardTargetMsg, setForwardTargetMsg] = useState<ChatMessage | null>(null);
  const [recording, setRecording] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const headerMenuRef = useRef<HTMLDivElement | null>(null);

  const [chatTab, setChatTab] = useState<ChatFilterTab>(() => {
    const tabParam = searchParams.get('tab');
    return tabParam === 'requests' ||
      tabParam === 'people' ||
      tabParam === 'direct' ||
      tabParam === 'group' ||
      tabParam === 'unread' ||
      tabParam === 'pinned' ||
      tabParam === 'archived'
      ? tabParam
      : 'all';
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

  const now = useNow(30_000);
  const [directoryUsers, setDirectoryUsers] = useState<UserProfile[]>([]);
  const [directoryLoading, setDirectoryLoading] = useState(true);
  const [directoryError, setDirectoryError] = useState<unknown>(null);

  useEffect(() => {
    if (!profile?.uid) return;
    setDirectoryLoading(true);
    return subscribeToApprovedChatDirectory(
      (items) => {
        setDirectoryUsers(items);
        setDirectoryLoading(false);
        setDirectoryError(null);
      },
      (err) => {
        setDirectoryError(err);
        setDirectoryLoading(false);
      },
    );
  }, [profile?.uid]);

  const usersMap = useMemo(() => {
    const map: Record<string, UserProfile> = {};
    for (const u of directoryUsers) {
      map[u.uid] = u;
    }
    return map;
  }, [directoryUsers]);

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
      if (!isNativeAndroid && !activeIdRef.current && items.length > 0) {
        setActiveId(items[0].id);
      }
    });
  }, [profile?.uid, isNativeAndroid]);

  useEffect(() => {
    if (!profile?.uid) return;
    const u1 = subscribeToIncomingChatRequests(profile.uid, setIncomingReqs);
    const u2 = subscribeToOutgoingChatRequests(profile.uid, setOutgoingReqs);
    const u3 = subscribeToConversationPreferences(profile.uid, setConvPrefs);
    return () => {
      u1();
      u2();
      u3();
    };
  }, [profile?.uid]);

  useEffect(() => {
    const onMouseDown = (e: MouseEvent) => {
      if (headerMenuRef.current && !headerMenuRef.current.contains(e.target as Node)) {
        setHeaderMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onMouseDown);
    return () => document.removeEventListener('mousedown', onMouseDown);
  }, []);

  useEffect(() => {
    setReplyingTo(null);
    setEditingMsg(null);
    setReactionTargetMsgId(null);
    setThreadSearchOpen(false);
    setThreadSearchQuery('');
    setHeaderMenuOpen(false);
  }, [activeId]);

  useEffect(() => {
    const tabParam = searchParams.get('tab');
    if (
      tabParam === 'requests' ||
      tabParam === 'people' ||
      tabParam === 'direct' ||
      tabParam === 'group' ||
      tabParam === 'unread' ||
      tabParam === 'pinned' ||
      tabParam === 'archived' ||
      tabParam === 'all'
    ) {
      setChatTab(tabParam);
      if (tabParam === 'requests' && minimized) {
        setMinimized(false);
      }
    }
  }, [searchParams, minimized]);

  const [filePreviewUrl, setFilePreviewUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!file || !file.type.startsWith('image/')) {
      setFilePreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setFilePreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const handleStartDirectChat = async (recipient: UserProfile) => {
    if (!profile || recipient.uid === profile.uid) return;
    const existing = conversations.find(
      (c) => c.type === 'direct' && c.participantIds.includes(recipient.uid)
    );
    if (existing) {
      setActiveId(existing.id);
      setChatTab('all');
      return;
    }
    const accepted =
      incomingReqs.some((r) => r.fromUid === recipient.uid && r.status === 'accepted') ||
      outgoingReqs.some((r) => r.toUid === recipient.uid && r.status === 'accepted');
    const check = canMessageUser(profile, recipient, accepted);
    if (!check.allowed) {
      toast.info(check.reason ?? 'Send a chat request to start messaging this user.');
      setChatTab('people');
      return;
    }
    try {
      const id = await createConversation({
        type: 'direct',
        participantIds: [recipient.uid],
        createdBy: profile.uid,
        title: recipient.fullName,
      });
      setActiveId(id);
      setChatTab('all');
    } catch (err) {
      toast.error(getFriendlyErrorMessage(err));
    }
  };

  // Sync ?chat=<id> query param with activeId
  useEffect(() => {
    const currentChat = searchParams.get('chat');
    if (activeId) {
      if (currentChat !== activeId) {
        const next = new URLSearchParams(searchParams);
        next.set('chat', activeId);
        setSearchParams(next, { replace: true });
      }
    } else if (currentChat) {
      const next = new URLSearchParams(searchParams);
      next.delete('chat');
      setSearchParams(next, { replace: true });
    }
  }, [activeId, searchParams, setSearchParams]);

  // Handle ?with=<uid> deep link from Profiles / Directory
  useEffect(() => {
    const targetUid = searchParams.get('with');
    if (!targetUid || !profile || targetUid === profile.uid || !conversationsLoaded) return;

    const clearWithParam = () => {
      const next = new URLSearchParams(searchParams);
      next.delete('with');
      setSearchParams(next, { replace: true });
    };

    const existing = conversations.find(
      (c) => c.type === 'direct' && c.participantIds.includes(targetUid)
    );
    if (existing) {
      setActiveId(existing.id);
      setChatTab('all');
      clearWithParam();
      return;
    }

    (async () => {
      try {
        const snap = await getDoc(doc(requireDb(), 'users', targetUid));
        if (!snap.exists()) {
          clearWithParam();
          return;
        }
        const recipient = { uid: snap.id, ...snap.data() } as UserProfile;
        const accepted =
          incomingReqs.some((r) => r.fromUid === targetUid && r.status === 'accepted') ||
          outgoingReqs.some((r) => r.toUid === targetUid && r.status === 'accepted');
        const check = canMessageUser(profile, recipient, accepted);
        if (!check.allowed) {
          toast.info(check.reason ?? 'Send a chat request to start messaging this user.');
          setChatTab('people');
          clearWithParam();
          return;
        }
        const id = await createConversation({
          type: 'direct',
          participantIds: [targetUid],
          createdBy: profile.uid,
          title: recipient.fullName,
        });
        setActiveId(id);
        setChatTab('all');
        clearWithParam();
      } catch (err) {
        toast.error(getFriendlyErrorMessage(err));
      }
    })();
  }, [searchParams, setSearchParams, profile, conversations, conversationsLoaded, incomingReqs, outgoingReqs]);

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
    if (profile.readReceipts === false) return;
    const unseenIds = messages
      .filter((m) => m.senderId !== profile.uid && !(m.readBy ?? []).includes(profile.uid))
      .map((m) => m.id);
    if (unseenIds.length > 0) {
      void markMessagesAsSeen(activeId, profile.uid, unseenIds).catch(() => null);
    }
  }, [activeId, messages, profile?.uid, profile?.readReceipts]);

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
    const draftText = text.trim();
    const draftFile = file;
    const draftReply = replyingTo;
    setText('');
    setFile(null);
    setReplyingTo(null);
    void setTypingStatus(activeId, profile.uid, false);
    try {
      await sendChatMessage({
        conversationId: activeId,
        sender: profile,
        text: draftText,
        file: draftFile,
        disappearingSeconds: activeConv?.disappearingSeconds,
        replyTo: draftReply
          ? {
              id: draftReply.id,
              senderId: draftReply.senderId,
              senderName: draftReply.senderName,
              text: draftReply.text,
            }
          : null,
      });
    } catch (err) {
      setText(draftText);
      setFile(draftFile);
      setReplyingTo(draftReply);
      toast.error(getFriendlyErrorMessage(err));
    }
  };

  const handleToggleRecording = async () => {
    if (!profile || !activeId) return;
    if (recording && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setRecording(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        const ext = blob.type.includes('mp4') ? 'm4a' : 'webm';
        const voiceFile = new File([blob], `voice-${Date.now()}.${ext}`, { type: blob.type || 'audio/webm' });
        void sendChatMessage({
          conversationId: activeId,
          sender: profile,
          text: '',
          file: voiceFile,
          disappearingSeconds: activeConv?.disappearingSeconds,
        })
          .then(() => toast.success('Voice message sent.'))
          .catch((err) => toast.error(getFriendlyErrorMessage(err)));
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
    } catch {
      toast.error('Microphone permission is required to record voice messages.');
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
      online: isUserOnline(contact, now, { bypassPreference: role === 'super_admin' }),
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
    const list = deduplicatedConversations.filter((c) => {
      const pref = convPrefs[c.id];
      if (pref?.isDeleted) return false;
      if (chatTab === 'archived') {
        if (!pref?.isArchived) return false;
      } else {
        if (pref?.isArchived) return false;
      }
      if (chatTab === 'unread' && !(profile?.uid && (c.unreadCounts?.[profile.uid] ?? 0) > 0)) return false;
      if (chatTab === 'pinned' && !pref?.isPinned) return false;
      if (chatTab === 'direct' && c.type !== 'direct') return false;
      if (chatTab === 'group' && c.type !== 'group') return false;
      if (!q) return true;
      const meta = resolveConversationMeta(c);
      return (
        meta.displayName.toLowerCase().includes(q) ||
        (c.lastMessage ?? '').toLowerCase().includes(q)
      );
    });
    return [...list].sort((a, b) => {
      const aPinned = convPrefs[a.id]?.isPinned ? 1 : 0;
      const bPinned = convPrefs[b.id]?.isPinned ? 1 : 0;
      return bPinned - aPinned;
    });
  }, [deduplicatedConversations, convPrefs, chatTab, chatSearch, usersMap, profile?.uid]);

  const otherPeople = useMemo(() => {
    const q = chatSearch.trim().toLowerCase();
    return directoryUsers.filter((u) => {
      if (u.uid === profile?.uid) return false;
      if (!q) return true;
      return (
        (u.fullName ?? '').toLowerCase().includes(q) ||
        (u.username ?? '').toLowerCase().includes(q) ||
        (u.schoolName ?? '').toLowerCase().includes(q) ||
        (u.department ?? '').toLowerCase().includes(q)
      );
    });
  }, [directoryUsers, profile?.uid, chatSearch]);

  const activeConv = conversations.find((c) => c.id === activeId);
  const activeMeta = activeConv ? resolveConversationMeta(activeConv) : null;

  const isHorizontalDock = !isNativeAndroid && (dock === 'top' || dock === 'bottom');

  const effectiveMinimized = isNativeAndroid ? false : minimized && !hoverExpanded;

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
        isNativeAndroid
          ? activeId
            ? 'hidden'
            : 'w-full flex-1'
          : effectiveMinimized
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
                        {directoryUsers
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
                  {
                    id: 'unread',
                    label: 'Unread',
                    badge: deduplicatedConversations.filter(
                      (c) =>
                        !convPrefs[c.id]?.isDeleted &&
                        !convPrefs[c.id]?.isArchived &&
                        Boolean(profile?.uid && (c.unreadCounts?.[profile.uid] ?? 0) > 0)
                    ).length,
                  },
                  { id: 'pinned', label: 'Pinned' },
                  { id: 'archived', label: 'Archived' },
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
            {directoryLoading ? (
              <p className="p-6 text-center text-xs text-muted-foreground">Loading students...</p>
            ) : directoryError ? (
              <p className="p-6 text-center text-xs text-destructive">
                {getFriendlyErrorMessage(directoryError)}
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
                        online={isUserOnline(person, now, { bypassPreference: role === 'super_admin' })}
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
                        onClick={() => void handleStartDirectChat(person)}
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
            const pref = convPrefs[c.id];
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
                    <div className="flex items-center gap-1 shrink-0">
                      {pref?.isPinned && (
                        <span title="Pinned">
                          <Pin className="h-3 w-3 text-primary" />
                        </span>
                      )}
                      {pref?.isMuted && (
                        <span title="Muted">
                          <BellOff className="h-3 w-3 text-muted-foreground" />
                        </span>
                      )}
                      {unread > 0 && (
                        <span className="inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-primary px-1.5 text-[11px] font-semibold text-primary-foreground">
                          {unread > 99 ? '99+' : unread}
                        </span>
                      )}
                    </div>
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
                        online={isUserOnline(person, now, { bypassPreference: role === 'super_admin' })}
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
                        onClick={() => void handleStartDirectChat(person)}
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

  const activePref = activeConv ? convPrefs[activeConv.id] : undefined;
  const activeOtherUser = activeMeta?.otherUid ? usersMap[activeMeta.otherUid] : undefined;
  const isBlockedByMe = Boolean(activeMeta?.otherUid && profile?.blockedUserIds?.includes(activeMeta.otherUid));
  const isBlockedByOther = Boolean(activeOtherUser && profile?.uid && activeOtherUser.blockedUserIds?.includes(profile.uid));
  const isBlockedEither = isBlockedByMe || isBlockedByOther;
  const isDirectConnected = Boolean(
    activeMeta?.otherUid &&
      (incomingReqs.some((r) => r.fromUid === activeMeta.otherUid && r.status === 'accepted') ||
        outgoingReqs.some((r) => r.toUid === activeMeta.otherUid && r.status === 'accepted') ||
        profile?.connectionIds?.includes(activeMeta.otherUid) ||
        activeOtherUser?.connectionIds?.includes(profile?.uid ?? ''))
  );

  const visibleMessages = useMemo(() => {
    const q = threadSearchQuery.trim().toLowerCase();
    return messages.filter((m) => {
      if (profile?.uid && m.deletedFor?.includes(profile.uid)) return false;
      const expMs = toMillis(m.expiresAt);
      if (expMs !== null && expMs <= now) return false;
      if (!q) return true;
      return (
        (m.text ?? '').toLowerCase().includes(q) ||
        (m.senderName ?? '').toLowerCase().includes(q)
      );
    });
  }, [messages, profile?.uid, threadSearchQuery, now]);

  const isOtherTyping = useMemo(() => {
    if (!activeConv?.typingUsers || !profile?.uid) return false;
    return Object.entries(activeConv.typingUsers).some(([uid, ts]) => {
      if (uid === profile.uid || !ts) return false;
      const ms = toMillis(ts);
      return ms !== null && now - ms <= 6_000;
    });
  }, [activeConv?.typingUsers, profile?.uid, now]);

  const threadPanel = (
    <div
      className={`${
        isNativeAndroid && !activeId ? 'hidden' : 'flex flex-1'
      } min-w-0 min-h-0 flex-col rounded-xl border border-border bg-card overflow-hidden`}
    >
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
          <div className="border-b border-border px-4 py-2.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              {isNativeAndroid && (
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="h-8 w-8 shrink-0 -ml-1"
                  aria-label="Back to chats"
                  onClick={() => setActiveId(null)}
                >
                  <ArrowLeft className="h-4 w-4" />
                </Button>
              )}
              {activeMeta.otherUid ? (
                <Link to={`/app/users/${activeMeta.otherUid}`} className="flex items-center gap-3 min-w-0 group">
                  <Avatar src={activeMeta.photoURL} name={activeMeta.displayName} size="sm" online={activeMeta.online} />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <h2 className="font-semibold text-sm truncate group-hover:underline">{activeMeta.displayName}</h2>
                      {activePref?.isPinned && <Pin className="h-3 w-3 text-primary shrink-0" />}
                      {activePref?.isMuted && <BellOff className="h-3 w-3 text-muted-foreground shrink-0" />}
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      {isOtherTyping
                        ? 'Typing...'
                        : activeMeta.online
                          ? 'Online'
                          : 'Offline'}{' '}
                      · Click to view profile
                    </p>
                  </div>
                </Link>
              ) : (
                <div className="flex items-center gap-3 min-w-0">
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/15 text-primary shrink-0">
                    <Users className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <h2 className="font-semibold text-sm truncate">{activeMeta.displayName}</h2>
                      {activePref?.isPinned && <Pin className="h-3 w-3 text-primary shrink-0" />}
                      {activePref?.isMuted && <BellOff className="h-3 w-3 text-muted-foreground shrink-0" />}
                    </div>
                    <p className="text-[11px] text-muted-foreground">{activeConv.participantIds.length} members</p>
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <Button
                type="button"
                size="icon"
                variant={threadSearchOpen ? 'secondary' : 'ghost'}
                aria-label="Search conversation"
                title="Search conversation"
                onClick={() => setThreadSearchOpen((prev) => !prev)}
              >
                <Search className="h-4 w-4" />
              </Button>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                aria-label={activePref?.isMuted ? 'Unmute notifications' : 'Mute notifications'}
                title={activePref?.isMuted ? 'Unmute notifications' : 'Mute notifications'}
                onClick={() => {
                  if (!profile) return;
                  const next = !activePref?.isMuted;
                  void setConversationPreference(activeConv.id, profile.uid, { isMuted: next })
                    .then(() => toast.success(next ? 'Conversation muted.' : 'Conversation unmuted.'))
                    .catch((e) => toast.error(getFriendlyErrorMessage(e)));
                }}
              >
                {activePref?.isMuted ? <BellOff className="h-4 w-4 text-primary" /> : <Bell className="h-4 w-4" />}
              </Button>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                aria-label={activePref?.isPinned ? 'Unpin conversation' : 'Pin conversation'}
                title={activePref?.isPinned ? 'Unpin conversation' : 'Pin conversation'}
                onClick={() => {
                  if (!profile) return;
                  const next = !activePref?.isPinned;
                  void setConversationPreference(activeConv.id, profile.uid, { isPinned: next })
                    .then(() => toast.success(next ? 'Conversation pinned.' : 'Conversation unpinned.'))
                    .catch((e) => toast.error(getFriendlyErrorMessage(e)));
                }}
              >
                {activePref?.isPinned ? <PinOff className="h-4 w-4 text-primary" /> : <Pin className="h-4 w-4" />}
              </Button>

              <div ref={headerMenuRef} className="relative">
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  aria-label="Conversation options"
                  title="Conversation options"
                  onClick={() => setHeaderMenuOpen((prev) => !prev)}
                >
                  <MoreVertical className="h-4 w-4" />
                </Button>
                {headerMenuOpen && (
                  <div className="absolute right-0 top-10 z-50 w-52 rounded-xl border border-border bg-popover p-1.5 text-popover-foreground shadow-xl space-y-0.5">
                    {activeMeta.otherUid && (
                      <button
                        type="button"
                        onClick={() => {
                          setHeaderMenuOpen(false);
                          navigate(`/app/users/${activeMeta.otherUid}`);
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs hover:bg-secondary transition-colors"
                      >
                        <Users className="h-3.5 w-3.5" />
                        View Profile
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setHeaderMenuOpen(false);
                        setThreadSearchOpen(true);
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs hover:bg-secondary transition-colors"
                    >
                      <Search className="h-3.5 w-3.5" />
                      Search Conversation
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (!profile) return;
                        setHeaderMenuOpen(false);
                        const next = !activePref?.isArchived;
                        void setConversationPreference(activeConv.id, profile.uid, { isArchived: next })
                          .then(() => {
                            toast.success(next ? 'Conversation archived.' : 'Conversation restored.');
                            if (next) setActiveId(null);
                          })
                          .catch((e) => toast.error(getFriendlyErrorMessage(e)));
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs hover:bg-secondary transition-colors"
                    >
                      {activePref?.isArchived ? <ArchiveRestore className="h-3.5 w-3.5" /> : <Archive className="h-3.5 w-3.5" />}
                      {activePref?.isArchived ? 'Unarchive Conversation' : 'Archive Conversation'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (!profile) return;
                        setHeaderMenuOpen(false);
                        void markConversationUnread(activeConv.id, profile.uid)
                          .then(() => {
                            toast.success('Marked conversation as unread.');
                            setActiveId(null);
                          })
                          .catch((e) => toast.error(getFriendlyErrorMessage(e)));
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs hover:bg-secondary transition-colors"
                    >
                      <MailWarning className="h-3.5 w-3.5" />
                      Mark as Unread
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setHeaderMenuOpen(false);
                        const current = activeConv.disappearingSeconds ?? 0;
                        const next = current === 0 ? 86_400 : current === 86_400 ? 604_800 : 0;
                        void setDisappearingMessages(activeConv.id, next)
                          .then(() =>
                            toast.success(
                              next === 0
                                ? 'Disappearing messages turned off.'
                                : `Disappearing messages set to ${next === 86_400 ? '24 hours' : '7 days'}.`
                            )
                          )
                          .catch((e) => toast.error(getFriendlyErrorMessage(e)));
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs hover:bg-secondary transition-colors"
                    >
                      <Clock className="h-3.5 w-3.5" />
                      Disappearing:{' '}
                      {activeConv.disappearingSeconds === 86_400
                        ? '24h'
                        : activeConv.disappearingSeconds === 604_800
                          ? '7d'
                          : 'Off'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setHeaderMenuOpen(false);
                        setDeleteConvConfirmOpen(true);
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs text-destructive hover:bg-destructive/10 transition-colors"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete Conversation
                    </button>
                    {activeMeta.otherUid && (
                      <>
                        <div className="my-1 border-t border-border" />
                        {isDirectConnected && !isBlockedEither && (
                          <button
                            type="button"
                            onClick={() => {
                              setHeaderMenuOpen(false);
                              setRemoveConnConfirmOpen(true);
                            }}
                            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs hover:bg-secondary transition-colors"
                          >
                            <UserMinus className="h-3.5 w-3.5" />
                            Remove Connection
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setHeaderMenuOpen(false);
                            setBlockConvConfirmOpen(true);
                          }}
                          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs text-destructive hover:bg-destructive/10 transition-colors"
                        >
                          <Ban className="h-3.5 w-3.5" />
                          {isBlockedByMe ? 'Unblock User' : 'Block User'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setHeaderMenuOpen(false);
                            setReportConvOpen(true);
                          }}
                          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs text-destructive hover:bg-destructive/10 transition-colors"
                        >
                          <Flag className="h-3.5 w-3.5" />
                          Report User
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>

          {threadSearchOpen && (
            <div className="flex items-center gap-2 border-b border-border bg-secondary/30 px-3 py-2">
              <Search className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
              <Input
                value={threadSearchQuery}
                onChange={(e) => setThreadSearchQuery(e.target.value)}
                placeholder="Search in conversation..."
                className="h-7 text-xs"
                autoFocus
              />
              {threadSearchQuery && (
                <span className="text-[11px] text-muted-foreground whitespace-nowrap">
                  {visibleMessages.length} match{visibleMessages.length === 1 ? '' : 'es'}
                </span>
              )}
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="h-7 w-7"
                aria-label="Close search"
                onClick={() => {
                  setThreadSearchOpen(false);
                  setThreadSearchQuery('');
                }}
              >
                <X className="h-3.5 w-3.5" />
              </Button>
            </div>
          )}

          {activeConv.pinnedMessage && (
            <div className="flex items-center justify-between gap-2 border-b border-border bg-primary/10 px-4 py-1.5 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <Pin className="h-3.5 w-3.5 text-primary shrink-0" />
                <span className="truncate">
                  <strong className="text-primary">{activeConv.pinnedMessage.senderName || 'Pinned'}:</strong>{' '}
                  {activeConv.pinnedMessage.text}
                </span>
              </div>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="h-6 w-6 shrink-0"
                aria-label="Unpin message"
                onClick={() => void pinChatMessage(activeConv.id, null).catch(() => null)}
              >
                <X className="h-3.5 w-3.5" />
              </Button>
            </div>
          )}

          <div
            ref={messagesContainerRef}
            onScroll={() => {
              const el = messagesContainerRef.current;
              if (!el) return;
              const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 100;
              isAtBottomRef.current = atBottom;
              if (atBottom) setHasNewBelow(false);
            }}
            className="relative flex-1 overflow-y-auto p-4 space-y-3 bg-secondary/10"
          >
            {visibleMessages.length === 0 ? (
              <div className="flex h-full items-center justify-center py-8 text-center">
                <p className="text-xs text-muted-foreground">
                  {threadSearchQuery.trim()
                    ? 'No messages match your search.'
                    : 'No messages yet. Say hello!'}
                </p>
              </div>
            ) : (
              visibleMessages.map((m) => {
                const isMine = m.senderId === profile?.uid;
                const isDeletedAll = Boolean(m.deletedForEveryone || m.deletedAt);
                const reactionEntries = Object.entries(m.reactions ?? {}).filter(([, uids]) => uids.length > 0);
                return (
                  <div key={m.id} className={`group flex flex-col ${isMine ? 'items-end' : 'items-start'}`}>
                    <div
                      className={`max-w-[82%] rounded-2xl px-3.5 py-2 text-sm shadow-sm ${
                        isDeletedAll
                          ? 'bg-secondary/60 border border-border text-muted-foreground italic'
                          : isMine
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
                      {m.forwardedFrom && !isDeletedAll && (
                        <div className="mb-1 flex items-center gap-1 text-[10px] opacity-80">
                          <Forward className="h-3 w-3" />
                          <span>Forwarded from {m.forwardedFrom.senderName || 'another chat'}</span>
                        </div>
                      )}
                      {m.replyTo && !isDeletedAll && (
                        <div
                          className={`mb-1.5 rounded-lg border-l-2 px-2 py-1 text-[11px] ${
                            isMine
                              ? 'border-primary-foreground/60 bg-black/15 text-primary-foreground/90'
                              : 'border-primary bg-secondary/60 text-muted-foreground'
                          }`}
                        >
                          <span className="font-semibold block truncate">
                            {m.replyTo.senderName || 'Message'}
                          </span>
                          <span className="line-clamp-2">{m.replyTo.text || 'Attachment'}</span>
                        </div>
                      )}
                      {editingMsg?.id === m.id ? (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            if (!profile) return;
                            setEditSaving(true);
                            void editChatMessage(activeConv.id, m.id, profile.uid, editText)
                              .then(() => {
                                setEditingMsg(null);
                                setEditText('');
                                toast.success('Message updated.');
                              })
                              .catch((err) => toast.error(getFriendlyErrorMessage(err)))
                              .finally(() => setEditSaving(false));
                          }}
                          className="space-y-1.5 min-w-[180px]"
                        >
                          <Input
                            value={editText}
                            onChange={(e) => setEditText(e.target.value)}
                            className="h-7 text-xs bg-background text-foreground"
                            autoFocus
                          />
                          <div className="flex items-center justify-end gap-1">
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              className="h-6 px-2 text-[11px]"
                              onClick={() => {
                                setEditingMsg(null);
                                setEditText('');
                              }}
                            >
                              Cancel
                            </Button>
                            <Button type="submit" size="sm" variant="secondary" className="h-6 px-2 text-[11px]" disabled={editSaving}>
                              {editSaving ? <Loader2 className="h-3 w-3 animate-spin" /> : 'Save'}
                            </Button>
                          </div>
                        </form>
                      ) : (
                        <p className="whitespace-pre-wrap break-words">{m.text}</p>
                      )}
                      {!isDeletedAll &&
                        m.attachments?.map((a) =>
                          a.contentType.startsWith('audio/') ? (
                            <audio key={a.url} controls src={a.url} className="mt-1.5 max-w-[240px]" />
                          ) : a.contentType.startsWith('video/') ? (
                            <video key={a.url} controls src={a.url} className="mt-1.5 max-h-56 rounded-lg" />
                          ) : a.contentType.startsWith('image/') ? (
                            <a key={a.url} href={a.url} target="_blank" rel="noreferrer" className="mt-1.5 block">
                              <img src={a.url} alt={a.name} className="max-h-56 rounded-lg object-cover" />
                            </a>
                          ) : (
                            <a
                              key={a.url}
                              href={a.url}
                              target="_blank"
                              rel="noreferrer"
                              className="mt-1.5 block text-xs underline"
                            >
                              {a.name}
                            </a>
                          )
                        )}
                    </div>

                    {reactionEntries.length > 0 && (
                      <div className="mt-1 flex flex-wrap items-center gap-1">
                        {reactionEntries.map(([emoji, uids]) => {
                          const reacted = Boolean(profile?.uid && uids.includes(profile.uid));
                          return (
                            <button
                              key={emoji}
                              type="button"
                              onClick={() => {
                                if (!profile) return;
                                void toggleMessageReaction(activeConv.id, m.id, profile.uid, emoji).catch((err) =>
                                  toast.error(getFriendlyErrorMessage(err))
                                );
                              }}
                              className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[11px] transition-colors ${
                                reacted
                                  ? 'border-primary bg-primary/15 text-primary'
                                  : 'border-border bg-card text-muted-foreground hover:bg-secondary'
                              }`}
                            >
                              <span>{emoji}</span>
                              <span>{uids.length}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {reactionTargetMsgId === m.id && !isDeletedAll && (
                      <div className="mt-1 flex items-center gap-1 rounded-full border border-border bg-popover px-2 py-1 shadow-md">
                        {QUICK_REACTIONS.map((emoji) => (
                          <button
                            key={emoji}
                            type="button"
                            onClick={() => {
                              if (!profile) return;
                              setReactionTargetMsgId(null);
                              void toggleMessageReaction(activeConv.id, m.id, profile.uid, emoji).catch((err) =>
                                toast.error(getFriendlyErrorMessage(err))
                              );
                            }}
                            className="rounded-full p-1 text-sm hover:bg-secondary transition-transform hover:scale-110"
                          >
                            {emoji}
                          </button>
                        ))}
                      </div>
                    )}

                    <div className="mt-1 flex items-center gap-1.5 text-[10px] text-muted-foreground">
                      <span>{formatRelativeTime(m.createdAt)}</span>
                      {Boolean(m.editedAt) && !isDeletedAll && <span>· edited</span>}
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

                      {!isDeletedAll && (
                        <div className="flex items-center gap-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                          <button
                            type="button"
                            aria-label="Reply to message"
                            title="Reply"
                            onClick={() => setReplyingTo(m)}
                            className="rounded p-0.5 hover:bg-secondary hover:text-foreground"
                          >
                            <Reply className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            aria-label="Forward message"
                            title="Forward"
                            onClick={() => setForwardTargetMsg(m)}
                            className="rounded p-0.5 hover:bg-secondary hover:text-foreground"
                          >
                            <Forward className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            aria-label="Pin message"
                            title="Pin"
                            onClick={() => {
                              if (!profile) return;
                              void pinChatMessage(activeConv.id, {
                                id: m.id,
                                text: m.text || m.attachments?.[0]?.name || 'Attachment',
                                senderName: m.senderName,
                                pinnedBy: profile.uid,
                              })
                                .then(() => toast.success('Message pinned.'))
                                .catch((err) => toast.error(getFriendlyErrorMessage(err)));
                            }}
                            className="rounded p-0.5 hover:bg-secondary hover:text-foreground"
                          >
                            <Pin className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            aria-label="React to message"
                            title="React"
                            onClick={() => setReactionTargetMsgId((prev) => (prev === m.id ? null : m.id))}
                            className="rounded p-0.5 hover:bg-secondary hover:text-foreground"
                          >
                            <SmilePlus className="h-3 w-3" />
                          </button>
                          {m.text && (
                            <button
                              type="button"
                              aria-label="Copy message"
                              title="Copy"
                              onClick={() => {
                                void navigator.clipboard?.writeText(m.text);
                                toast.success('Message copied.');
                              }}
                              className="rounded p-0.5 hover:bg-secondary hover:text-foreground"
                            >
                              <Copy className="h-3 w-3" />
                            </button>
                          )}
                          {isMine && (
                            <button
                              type="button"
                              aria-label="Edit message"
                              title="Edit"
                              onClick={() => {
                                setEditingMsg(m);
                                setEditText(m.text);
                              }}
                              className="rounded p-0.5 hover:bg-secondary hover:text-foreground"
                            >
                              <Edit2 className="h-3 w-3" />
                            </button>
                          )}
                          <button
                            type="button"
                            aria-label="Delete message"
                            title="Delete"
                            onClick={() => setDeleteMsgTarget(m)}
                            className="rounded p-0.5 hover:bg-secondary hover:text-destructive"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            )}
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

          {isBlockedEither ? (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-destructive/10 px-4 py-3">
              <p className="text-xs text-destructive font-medium">
                {isBlockedByMe
                  ? `You blocked ${activeMeta.displayName}. Unblock to resume messaging.`
                  : 'Messaging is unavailable because this conversation is blocked.'}
              </p>
              {isBlockedByMe && (
                <Button size="sm" variant="outline" onClick={() => setBlockConvConfirmOpen(true)}>
                  Unblock User
                </Button>
              )}
            </div>
          ) : (
            <div className="relative border-t border-border p-3 bg-card">
              {replyingTo && (
                <div className="mb-2 flex items-center justify-between gap-2 rounded-lg border border-border bg-secondary/40 px-3 py-1.5 text-xs">
                  <div className="min-w-0">
                    <span className="font-semibold text-primary block truncate">
                      Replying to {replyingTo.senderName || 'message'}
                    </span>
                    <span className="text-muted-foreground truncate block">
                      {replyingTo.text || 'Attachment'}
                    </span>
                  </div>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="h-6 w-6 shrink-0"
                    aria-label="Cancel reply"
                    onClick={() => setReplyingTo(null)}
                  >
                    <X className="h-3.5 w-3.5" />
                  </Button>
                </div>
              )}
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
              {file && (
                <div className="mb-2 flex items-center justify-between gap-2 rounded-xl border border-border bg-secondary/50 px-3 py-2 shadow-sm">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {filePreviewUrl ? (
                      <img
                        src={filePreviewUrl}
                        alt={file.name}
                        className="h-10 w-10 rounded-lg object-cover border border-border shrink-0"
                      />
                    ) : (
                      <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/15 text-primary shrink-0">
                        <FileText className="h-5 w-5" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="text-xs font-medium truncate">{file.name}</p>
                      <p className="text-[11px] text-muted-foreground">
                        {file.size >= 1024 * 1024
                          ? `${(file.size / (1024 * 1024)).toFixed(1)} MB`
                          : `${Math.max(1, Math.round(file.size / 1024))} KB`}
                      </p>
                    </div>
                  </div>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="h-7 w-7 shrink-0"
                    aria-label="Remove attachment"
                    onClick={() => setFile(null)}
                  >
                    <X className="h-3.5 w-3.5" />
                  </Button>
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
                <label className="cursor-pointer rounded-lg p-2 text-muted-foreground hover:bg-secondary" title="Attach file (max 15 MB)">
                  <Paperclip className="h-4 w-4" />
                  <input type="file" className="sr-only" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
                </label>
                <Input
                  value={text}
                  onChange={(e) => {
                    const val = e.target.value;
                    setText(val);
                    if (profile?.uid && activeId) {
                      void setTypingStatus(activeId, profile.uid, val.trim().length > 0);
                      if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
                      if (val.trim().length > 0) {
                        typingTimerRef.current = setTimeout(() => {
                          void setTypingStatus(activeId, profile.uid, false);
                        }, 4000);
                      }
                    }
                  }}
                  placeholder={recording ? 'Recording voice message...' : 'Write a message...'}
                />
                {!text.trim() && !file ? (
                  <Button
                    type="button"
                    size="icon"
                    variant={recording ? 'destructive' : 'outline'}
                    aria-label={recording ? 'Stop recording' : 'Record voice message'}
                    title={recording ? 'Stop & send voice message' : 'Record voice message'}
                    onClick={() => void handleToggleRecording()}
                  >
                    {recording ? <Square className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                  </Button>
                ) : (
                  <Button type="submit" size="icon" aria-label="Send message">
                    <Send className="h-4 w-4" />
                  </Button>
                )}
              </form>
            </div>
          )}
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

      <Dialog open={Boolean(deleteMsgTarget)} onOpenChange={(open) => !open && setDeleteMsgTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete Message?</DialogTitle>
            <DialogDescription>
              Choose whether to remove this message only from your view or delete it for everyone (within 15 minutes of sending).
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="flex-col sm:flex-row gap-2">
            <Button variant="outline" onClick={() => setDeleteMsgTarget(null)} disabled={deleteMsgBusy}>
              Cancel
            </Button>
            <Button
              variant="secondary"
              disabled={deleteMsgBusy}
              onClick={() => {
                if (!deleteMsgTarget || !activeConv || !profile) return;
                setDeleteMsgBusy(true);
                void deleteChatMessageForSelf(activeConv.id, deleteMsgTarget.id, profile.uid)
                  .then(() => {
                    toast.success('Message removed from your view.');
                    setDeleteMsgTarget(null);
                  })
                  .catch((e) => toast.error(getFriendlyErrorMessage(e)))
                  .finally(() => setDeleteMsgBusy(false));
              }}
            >
              Delete for me
            </Button>
            {deleteMsgTarget &&
              profile &&
              (() => {
                const createdAtVal = deleteMsgTarget.createdAt as { toMillis?: () => number } | undefined;
                const createdAtMs = typeof createdAtVal?.toMillis === 'function' ? createdAtVal.toMillis() : 0;
                return canDeleteMessageForEveryone({
                  senderId: deleteMsgTarget.senderId,
                  callerUid: profile.uid,
                  createdAtMs,
                }).allowed;
              })() && (
                <Button
                  variant="destructive"
                  disabled={deleteMsgBusy}
                  onClick={() => {
                    if (!deleteMsgTarget || !activeConv || !profile) return;
                    setDeleteMsgBusy(true);
                    void softDeleteChatMessage(activeConv.id, deleteMsgTarget.id, profile.uid)
                      .then(() => {
                        toast.success('Message deleted for everyone.');
                        setDeleteMsgTarget(null);
                      })
                      .catch((e) => toast.error(getFriendlyErrorMessage(e)))
                      .finally(() => setDeleteMsgBusy(false));
                  }}
                >
                  {deleteMsgBusy && <Loader2 className="h-4 w-4 animate-spin" />}
                  Delete for everyone
                </Button>
              )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={deleteConvConfirmOpen} onOpenChange={setDeleteConvConfirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete Conversation?</DialogTitle>
            <DialogDescription>
              This removes the conversation from your chat list only. The other participant&apos;s conversation history will remain intact.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteConvConfirmOpen(false)} disabled={actionBusy}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={actionBusy}
              onClick={() => {
                if (!activeConv || !profile) return;
                setActionBusy(true);
                void setConversationPreference(activeConv.id, profile.uid, { isDeleted: true })
                  .then(() => {
                    toast.success('Conversation deleted from your list.');
                    setDeleteConvConfirmOpen(false);
                    setActiveId(null);
                  })
                  .catch((e) => toast.error(getFriendlyErrorMessage(e)))
                  .finally(() => setActionBusy(false));
              }}
            >
              {actionBusy && <Loader2 className="h-4 w-4 animate-spin" />}
              Delete Conversation
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={blockConvConfirmOpen} onOpenChange={setBlockConvConfirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {isBlockedByMe ? `Unblock ${activeMeta?.displayName}?` : `Block ${activeMeta?.displayName}?`}
            </DialogTitle>
            <DialogDescription>
              {isBlockedByMe
                ? 'Unblocking restores messaging eligibility according to privacy settings. Existing deleted conversations remain unchanged.'
                : 'Blocking prevents new messages and chat requests while preserving existing conversation history.'}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setBlockConvConfirmOpen(false)} disabled={actionBusy}>
              Cancel
            </Button>
            <Button
              variant={isBlockedByMe ? 'default' : 'destructive'}
              disabled={actionBusy}
              onClick={() => {
                if (!profile || !activeMeta?.otherUid) return;
                setActionBusy(true);
                const op = isBlockedByMe
                  ? unblockUser(profile.uid, activeMeta.otherUid)
                  : blockUser(profile.uid, activeMeta.otherUid);
                void op
                  .then(() => refreshAuth())
                  .then(() => {
                    toast.success(
                      isBlockedByMe
                        ? `${activeMeta.displayName} has been unblocked.`
                        : `${activeMeta.displayName} has been blocked.`
                    );
                    setBlockConvConfirmOpen(false);
                  })
                  .catch((e) => toast.error(getFriendlyErrorMessage(e)))
                  .finally(() => setActionBusy(false));
              }}
            >
              {actionBusy && <Loader2 className="h-4 w-4 animate-spin" />}
              {isBlockedByMe ? 'Unblock User' : 'Block User'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={removeConnConfirmOpen} onOpenChange={setRemoveConnConfirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Remove Connection?</DialogTitle>
            <DialogDescription>
              Remove {activeMeta?.displayName} from your connections? Existing conversation history is preserved, and you can send a new chat request later.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRemoveConnConfirmOpen(false)} disabled={actionBusy}>
              Keep Connection
            </Button>
            <Button
              variant="destructive"
              disabled={actionBusy}
              onClick={() => {
                if (!profile || !activeMeta?.otherUid) return;
                setActionBusy(true);
                void removeChatConnection(profile.uid, activeMeta.otherUid)
                  .then(() => refreshAuth())
                  .then(() => {
                    toast.success(`Removed connection with ${activeMeta.displayName}.`);
                    setRemoveConnConfirmOpen(false);
                  })
                  .catch((e) => toast.error(getFriendlyErrorMessage(e)))
                  .finally(() => setActionBusy(false));
              }}
            >
              {actionBusy && <Loader2 className="h-4 w-4 animate-spin" />}
              Remove Connection
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={reportConvOpen} onOpenChange={setReportConvOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Report {activeMeta?.displayName}</DialogTitle>
            <DialogDescription>
              Submit a confidential report for administrator review. Your identity is not exposed to the reported user.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!profile || !activeMeta?.otherUid || !reportReason.trim()) return;
              setActionBusy(true);
              void submitReport({
                reporterId: profile.uid,
                targetType: 'user',
                targetId: activeMeta.otherUid,
                reason: reportReason,
                description: reportDescription.trim() || undefined,
                schoolId: activeOtherUser?.schoolId,
                department: activeOtherUser?.department,
              })
                .then(() => {
                  toast.success('Report submitted for administrator review.');
                  setReportConvOpen(false);
                  setReportDescription('');
                })
                .catch((err) => toast.error(getFriendlyErrorMessage(err)))
                .finally(() => setActionBusy(false));
            }}
            className="space-y-4"
          >
            <div className="space-y-2">
              <Label htmlFor="conv-report-reason">Reason</Label>
              <select
                id="conv-report-reason"
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value)}
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              >
                {REPORT_REASONS.map((reason) => (
                  <option key={reason} value={reason}>
                    {reason}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="conv-report-desc">Additional Details (Optional)</Label>
              <Textarea
                id="conv-report-desc"
                value={reportDescription}
                onChange={(e) => setReportDescription(e.target.value)}
                placeholder="Describe what happened..."
                rows={3}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setReportConvOpen(false)} disabled={actionBusy}>
                Cancel
              </Button>
              <Button type="submit" variant="destructive" disabled={actionBusy}>
                {actionBusy && <Loader2 className="h-4 w-4 animate-spin" />}
                Submit Report
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(forwardTargetMsg)} onOpenChange={(open) => !open && setForwardTargetMsg(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Forward Message</DialogTitle>
            <DialogDescription>Select a conversation to forward this message to.</DialogDescription>
          </DialogHeader>
          <div className="max-h-64 overflow-y-auto divide-y divide-border rounded-lg border border-border">
            {deduplicatedConversations.map((c) => {
              const meta = resolveConversationMeta(c);
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    if (!profile || !forwardTargetMsg) return;
                    void sendChatMessage({
                      conversationId: c.id,
                      sender: profile,
                      text: forwardTargetMsg.text || 'Forwarded message',
                      forwardedFrom: {
                        senderId: forwardTargetMsg.senderId,
                        senderName: forwardTargetMsg.senderName ?? 'User',
                        conversationId: forwardTargetMsg.conversationId,
                      },
                    })
                      .then(() => {
                        toast.success(`Forwarded to ${meta.displayName}.`);
                        setForwardTargetMsg(null);
                      })
                      .catch((err) => toast.error(getFriendlyErrorMessage(err)));
                  }}
                  className="flex w-full items-center gap-3 p-3 text-left hover:bg-secondary/60 transition-colors"
                >
                  <Avatar src={meta.photoURL} name={meta.displayName} size="sm" online={meta.online} />
                  <span className="text-sm font-medium truncate">{meta.displayName}</span>
                </button>
              );
            })}
          </div>
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}
