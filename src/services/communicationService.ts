import {
  addDoc,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { callApi } from '@/lib/api/client';
import { requireDb } from '@/lib/firebase/config';
import { uploadFileToStorage } from '@/lib/storage/upload';
import type { AppNotification, ChatMessage, ChatRequest, Conversation, Meeting, PostAttachment, UserProfile } from '@/types';

export function canMessageUser(
  sender: Pick<UserProfile, 'uid' | 'schoolId' | 'blockedUserIds' | 'connectionIds'> & { role?: UserProfile['role'] },
  recipient: Pick<UserProfile, 'uid' | 'schoolId' | 'messagingPrivacy' | 'blockedUserIds' | 'connectionIds'>,
  hasSharedProjectOrGroup = false
): { allowed: boolean; reason?: string } {
  if (sender.uid === recipient.uid) {
    return { allowed: false, reason: 'Cannot start a conversation with yourself.' };
  }
  if (sender.role === 'super_admin') {
    return { allowed: true };
  }
  if (recipient.blockedUserIds?.includes(sender.uid) || sender.blockedUserIds?.includes(recipient.uid)) {
    return { allowed: false, reason: 'Messaging is unavailable due to block settings.' };
  }
  if (hasSharedProjectOrGroup) {
    return { allowed: true };
  }
  switch (recipient.messagingPrivacy) {
    case 'everyone':
      return { allowed: true };
    case 'school':
      return sender.schoolId === recipient.schoolId
        ? { allowed: true }
        : { allowed: false, reason: 'This student only accepts messages from their school.' };
    case 'connections':
      return recipient.connectionIds?.includes(sender.uid)
        ? { allowed: true }
        : { allowed: false, reason: 'This student only accepts messages from accepted connections.' };
    case 'nobody':
      return { allowed: false, reason: 'This student has disabled direct messages.' };
    default:
      return { allowed: false, reason: 'Messaging is restricted.' };
  }
}

export function subscribeToConversations(uid: string, onData: (items: Conversation[]) => void): Unsubscribe {
  const db = requireDb();
  const q = query(
    collection(db, 'conversations'),
    where('participantIds', 'array-contains', uid),
    orderBy('lastMessageAt', 'desc'),
    limit(40)
  );
  return onSnapshot(q, (snap) => {
    onData(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Conversation));
  });
}

export function subscribeToMessages(
  conversationId: string,
  onData: (items: ChatMessage[]) => void,
  pageSize = 50
): Unsubscribe {
  const db = requireDb();
  const q = query(
    collection(db, 'conversations', conversationId, 'messages'),
    orderBy('createdAt', 'asc'),
    limit(pageSize)
  );
  return onSnapshot(q, (snap) => {
    onData(snap.docs.map((d) => ({ id: d.id, conversationId, ...d.data() }) as ChatMessage));
  });
}

export async function createConversation(params: {
  type: 'direct' | 'group';
  participantIds: string[];
  createdBy: string;
  title?: string;
}): Promise<string> {
  const db = requireDb();
  const uniqueIds = Array.from(new Set([params.createdBy, ...params.participantIds]));

  if (params.type === 'direct' && uniqueIds.length === 2) {
    const existingSnap = await getDocs(
      query(collection(db, 'conversations'), where('participantIds', 'array-contains', params.createdBy), limit(50))
    );
    const otherUid = uniqueIds.find((id) => id !== params.createdBy);
    const existing = existingSnap.docs.find((d) => {
      const data = d.data() as Conversation;
      return data.type === 'direct' && otherUid && data.participantIds.includes(otherUid);
    });
    if (existing) return existing.id;

    const deterministicId = `direct_${[...uniqueIds].sort().join('_')}`;
    const deterministicRef = doc(db, 'conversations', deterministicId);
    const detSnap = await getDoc(deterministicRef);
    if (detSnap.exists()) return detSnap.id;

    await setDoc(deterministicRef, {
      type: 'direct',
      participantIds: uniqueIds,
      createdBy: params.createdBy,
      title: params.title ?? '',
      lastMessage: '',
      lastMessageAt: serverTimestamp(),
      createdAt: serverTimestamp(),
    });
    return deterministicId;
  }

  const docRef = await addDoc(collection(db, 'conversations'), {
    type: params.type,
    participantIds: uniqueIds,
    createdBy: params.createdBy,
    title: params.title ?? '',
    lastMessage: '',
    lastMessageAt: serverTimestamp(),
    createdAt: serverTimestamp(),
  });
  return docRef.id;
}

export async function sendChatMessage(params: {
  conversationId: string;
  sender: UserProfile;
  text: string;
  file?: File | null;
}) {
  const db = requireDb();
  const attachments: PostAttachment[] = [];

  if (params.file) {
    const uploaded = await uploadFileToStorage(params.file, `messages/${params.conversationId}`);
    attachments.push({
      name: params.file.name,
      url: uploaded.url,
      contentType: params.file.type || 'application/octet-stream',
      size: params.file.size,
      storagePath: uploaded.storagePath,
    });
  }

  const msgType = attachments.length > 0 ? (attachments[0].contentType.startsWith('image/') ? 'image' : 'file') : 'text';

  await addDoc(collection(db, 'conversations', params.conversationId, 'messages'), {
    senderId: params.sender.uid,
    senderName: params.sender.fullName,
    text: params.text,
    attachments,
    messageType: msgType,
    readBy: [params.sender.uid],
    createdAt: serverTimestamp(),
  });

  await updateDoc(doc(db, 'conversations', params.conversationId), {
    lastMessage: params.text || attachments[0]?.name || 'Attachment',
    lastMessageAt: serverTimestamp(),
  });

  // Trigger server-created notifications without requiring Firebase Cloud Functions
  void callApi('/api/messages-notify', {
    conversationId: params.conversationId,
    preview: (params.text || attachments[0]?.name || 'Sent an attachment').slice(0, 120),
  }).catch(() => null);
}

export async function fetchApprovedChatDirectory(): Promise<UserProfile[]> {
  const db = requireDb();
  const snap = await getDocs(query(collection(db, 'users'), where('accountStatus', '==', 'approved'), limit(200)));
  return snap.docs.map((d) => ({ ...(d.data() as UserProfile), uid: d.id, email: undefined }));
}

export function subscribeToIncomingChatRequests(uid: string, onData: (items: ChatRequest[]) => void): Unsubscribe {
  const db = requireDb();
  const q = query(collection(db, 'chatRequests'), where('toUid', '==', uid), limit(50));
  return onSnapshot(q, (snap) => {
    onData(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as ChatRequest));
  });
}

export function subscribeToOutgoingChatRequests(uid: string, onData: (items: ChatRequest[]) => void): Unsubscribe {
  const db = requireDb();
  const q = query(collection(db, 'chatRequests'), where('fromUid', '==', uid), limit(50));
  return onSnapshot(q, (snap) => {
    onData(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as ChatRequest));
  });
}

export function validateChatRequestSend(params: {
  senderUid: string;
  recipientUid: string;
  existingOutgoingStatus?: ChatRequest['status'] | null;
  existingIncomingStatus?: ChatRequest['status'] | null;
}): { allowed: boolean; reason?: string } {
  if (!params.senderUid || !params.recipientUid || params.senderUid === params.recipientUid) {
    return { allowed: false, reason: 'You cannot send a chat request to yourself.' };
  }
  if (params.existingOutgoingStatus === 'pending') {
    return { allowed: false, reason: 'A chat request is already pending for this user.' };
  }
  if (params.existingOutgoingStatus === 'accepted') {
    return { allowed: false, reason: 'This chat request has already been accepted.' };
  }
  if (params.existingIncomingStatus === 'pending') {
    return { allowed: false, reason: 'This user has already sent you a chat request. Check your incoming requests.' };
  }
  return { allowed: true };
}

export function validateChatRequestCancel(params: {
  callerUid: string;
  fromUid: string;
  currentStatus: ChatRequest['status'];
}): { allowed: boolean; reason?: string } {
  if (params.callerUid !== params.fromUid) {
    return { allowed: false, reason: 'Only the sender can cancel this chat request.' };
  }
  if (params.currentStatus !== 'pending') {
    return { allowed: false, reason: `Cannot cancel: this request was already ${params.currentStatus}.` };
  }
  return { allowed: true };
}

export function validateChatRequestResponse(params: {
  callerUid: string;
  toUid: string;
  currentStatus: ChatRequest['status'];
}): { allowed: boolean; reason?: string } {
  if (params.callerUid !== params.toUid) {
    return { allowed: false, reason: 'Only the recipient can respond to this chat request.' };
  }
  if (params.currentStatus === 'canceled') {
    return { allowed: false, reason: 'This chat request was canceled by the sender.' };
  }
  if (params.currentStatus !== 'pending') {
    return { allowed: false, reason: `This chat request was already ${params.currentStatus}.` };
  }
  return { allowed: true };
}

export async function sendChatRequest(sender: UserProfile, recipient: UserProfile) {
  const db = requireDb();
  const reqId = `${sender.uid}_${recipient.uid}`;
  const reverseReqId = `${recipient.uid}_${sender.uid}`;
  const outRef = doc(db, 'chatRequests', reqId);
  const inRef = doc(db, 'chatRequests', reverseReqId);

  await runTransaction(db, async (tx) => {
    const [outSnap, inSnap] = await Promise.all([tx.get(outRef), tx.get(inRef)]);
    const existingOutgoingStatus = outSnap.exists() ? (outSnap.data() as ChatRequest).status : null;
    const existingIncomingStatus = inSnap.exists() ? (inSnap.data() as ChatRequest).status : null;

    const check = validateChatRequestSend({
      senderUid: sender.uid,
      recipientUid: recipient.uid,
      existingOutgoingStatus,
      existingIncomingStatus,
    });
    if (!check.allowed) {
      throw new Error(check.reason ?? 'Cannot send chat request.');
    }

    const payload = {
      fromUid: sender.uid,
      fromName: sender.fullName,
      fromPhotoURL: sender.photoURL ?? '',
      fromSchoolName: sender.schoolName ?? '',
      fromGrade: sender.grade ?? '',
      fromDepartment: sender.department ?? '',
      fromSection: sender.section ?? '',
      toUid: recipient.uid,
      toName: recipient.fullName,
      toPhotoURL: recipient.photoURL ?? '',
      status: 'pending' as const,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    if (outSnap.exists()) {
      tx.update(outRef, payload);
    } else {
      tx.set(outRef, payload);
    }
  });
}

export async function cancelChatRequest(requestId: string, callerUid: string) {
  const db = requireDb();
  const reqRef = doc(db, 'chatRequests', requestId);

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(reqRef);
    if (!snap.exists()) {
      throw new Error('Chat request not found.');
    }
    const data = snap.data() as ChatRequest;
    const check = validateChatRequestCancel({
      callerUid,
      fromUid: data.fromUid,
      currentStatus: data.status,
    });
    if (!check.allowed) {
      throw new Error(check.reason ?? 'Cannot cancel chat request.');
    }
    tx.update(reqRef, {
      status: 'canceled',
      updatedAt: serverTimestamp(),
    });
  });
}

export async function respondToChatRequest(
  req: ChatRequest,
  decision: 'accepted' | 'declined',
  responder: UserProfile
): Promise<string | null> {
  const db = requireDb();
  const reqRef = doc(db, 'chatRequests', req.id);

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(reqRef);
    if (!snap.exists()) {
      throw new Error('Chat request not found.');
    }
    const data = snap.data() as ChatRequest;
    const check = validateChatRequestResponse({
      callerUid: responder.uid,
      toUid: data.toUid,
      currentStatus: data.status,
    });
    if (!check.allowed) {
      throw new Error(check.reason ?? 'Cannot respond to chat request.');
    }
    tx.update(reqRef, {
      status: decision,
      updatedAt: serverTimestamp(),
    });
  });

  if (decision !== 'accepted') return null;

  await updateDoc(doc(db, 'users', responder.uid), {
    connectionIds: arrayUnion(req.fromUid),
    updatedAt: serverTimestamp(),
  }).catch(() => null);

  // Reuse existing direct conversation if one already exists
  const existingSnap = await getDocs(
    query(collection(db, 'conversations'), where('participantIds', 'array-contains', responder.uid), limit(50))
  );
  const existing = existingSnap.docs.find((d) => {
    const data = d.data() as Conversation;
    return data.type === 'direct' && data.participantIds.includes(req.fromUid);
  });
  if (existing) return existing.id;

  return createConversation({
    type: 'direct',
    participantIds: [req.fromUid],
    createdBy: responder.uid,
    title: req.fromName,
  });
}

export async function markConversationRead(conversationId: string, uid: string) {
  const db = requireDb();
  await updateDoc(doc(db, 'conversations', conversationId), {
    [`unreadCounts.${uid}`]: 0,
  });
}

export async function markMessagesAsSeen(conversationId: string, uid: string, messageIds: string[]) {
  if (messageIds.length === 0) return;
  const db = requireDb();
  const batch = writeBatch(db);
  for (const msgId of messageIds.slice(0, 100)) {
    batch.update(doc(db, 'conversations', conversationId, 'messages', msgId), {
      readBy: arrayUnion(uid),
    });
  }
  await batch.commit();
}

export async function softDeleteChatMessage(conversationId: string, messageId: string) {
  const db = requireDb();
  await updateDoc(doc(db, 'conversations', conversationId, 'messages', messageId), {
    text: '[Message removed]',
    deletedAt: serverTimestamp(),
  });
}

// Notifications
export function subscribeToNotifications(uid: string, onData: (items: AppNotification[]) => void): Unsubscribe {
  const db = requireDb();
  const q = query(
    collection(db, 'notifications'),
    where('recipientId', '==', uid),
    orderBy('createdAt', 'desc'),
    limit(50)
  );
  return onSnapshot(q, (snap) => {
    onData(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as AppNotification));
  });
}

export async function markNotificationRead(id: string) {
  const db = requireDb();
  await updateDoc(doc(db, 'notifications', id), { read: true });
}

export async function markAllNotificationsRead(ids: string[]) {
  const db = requireDb();
  const batch = writeBatch(db);
  for (const id of ids) {
    batch.update(doc(db, 'notifications', id), { read: true });
  }
  await batch.commit();
}

export async function deleteNotification(id: string) {
  const db = requireDb();
  await deleteDoc(doc(db, 'notifications', id));
}

export async function clearAllNotifications(ids: string[]) {
  if (ids.length === 0) return;
  const db = requireDb();
  const batch = writeBatch(db);
  for (const id of ids.slice(0, 200)) {
    batch.delete(doc(db, 'notifications', id));
  }
  await batch.commit();
}

// Meetings & LiveKit
export async function fetchMeetings(uid: string, schoolId?: string, role?: string): Promise<Meeting[]> {
  const db = requireDb();
  if (role === 'super_admin') {
    const allSnap = await getDocs(query(collection(db, 'meetings'), orderBy('scheduledAt', 'desc'), limit(40)));
    return allSnap.docs.map((d) => ({ id: d.id, ...d.data() }) as Meeting);
  }

  const queries = [
    getDocs(query(collection(db, 'meetings'), where('invitedUserIds', 'array-contains', uid), orderBy('scheduledAt', 'desc'), limit(30))),
    getDocs(query(collection(db, 'meetings'), where('scope', '==', 'global'), orderBy('scheduledAt', 'desc'), limit(30))),
  ];
  if (schoolId) {
    queries.push(
      getDocs(
        query(
          collection(db, 'meetings'),
          where('scope', '==', 'school'),
          where('schoolId', '==', schoolId),
          orderBy('scheduledAt', 'desc'),
          limit(30)
        )
      )
    );
  }

  const snapshots = await Promise.allSettled(queries);
  const map = new Map<string, Meeting>();
  for (const result of snapshots) {
    if (result.status !== 'fulfilled') continue;
    for (const d of result.value.docs) {
      map.set(d.id, { id: d.id, ...d.data() } as Meeting);
    }
  }
  return Array.from(map.values());
}

export async function callCreateMeeting(data: {
  title: string;
  description?: string;
  scope?: 'global' | 'school' | 'project' | 'study_group';
  scheduledAt: string;
  duration: number;
  projectId?: string;
  groupId?: string;
}) {
  return callApi('/api/meetings', { action: 'createMeeting', ...data });
}

export async function callGenerateLiveKitToken(
  meetingId: string
): Promise<{ provider?: 'livekit' | 'vdo'; token?: string; roomName: string; isHost?: boolean }> {
  return callApi<{ provider?: 'livekit' | 'vdo'; token?: string; roomName: string; isHost?: boolean }>('/api/meetings', {
    action: 'generateLiveKitToken',
    meetingId,
  });
}

export async function callEndMeeting(meetingId: string) {
  return callApi('/api/meetings', { action: 'endMeeting', meetingId });
}

export async function callDeleteMeeting(meetingId: string) {
  return callApi('/api/meetings', { action: 'deleteMeeting', meetingId });
}
