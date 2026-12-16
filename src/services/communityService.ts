import {
  addDoc,
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { ETHIOPIAN_DEPARTMENTS } from '@/constants/academics';
import { requireDb } from '@/lib/firebase/config';
import { uploadFileToStorage } from '@/lib/storage/upload';
import { callApi } from '@/lib/api/client';
import { useOfflineSyncStore } from '@/lib/mobile/offlineQueue';
import type {
  Comment,
  Post,
  PostAttachment,
  PostReaction,
  PostType,
  ReactionType,
  School,
  UserProfile,
  UserRole,
  VisibilityScope,
} from '@/types';

export async function fetchPostsFeed(params: {
  visibility: VisibilityScope;
  schoolId?: string;
  projectId?: string;
  groupId?: string;
  sortBy?: 'latest' | 'popular';
  pageSize?: number;
}): Promise<Post[]> {
  const db = requireDb();
  const constraints = [
    where('moderationStatus', '==', 'active'),
    where('visibility', '==', params.visibility),
  ];
  if (params.visibility === 'school' && params.schoolId) {
    constraints.push(where('schoolId', '==', params.schoolId));
  }
  if (params.visibility === 'project' && params.projectId) {
    constraints.push(where('projectId', '==', params.projectId));
  }
  if (params.visibility === 'study_group' && params.groupId) {
    constraints.push(where('groupId', '==', params.groupId));
  }

  const q = query(
    collection(db, 'posts'),
    ...constraints,
    orderBy('createdAt', 'desc'),
    limit(params.pageSize ?? 25)
  );
  const snap = await getDocs(q);
  const posts = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Post);

  if (params.sortBy === 'popular') {
    return posts.sort((a, b) => {
      const aScore =
        Object.values(a.reactionCounts ?? {}).reduce((s, v) => s + v, 0) + (a.commentCount ?? 0);
      const bScore =
        Object.values(b.reactionCounts ?? {}).reduce((s, v) => s + v, 0) + (b.commentCount ?? 0);
      return bScore - aScore;
    });
  }
  return posts;
}

export async function createPost(params: {
  author: UserProfile;
  type: PostType;
  title?: string;
  content: string;
  visibility: VisibilityScope;
  schoolId?: string;
  projectId?: string;
  groupId?: string;
  hashtags?: string[];
  files?: File[];
}) {
  const db = requireDb();
  const attachments: PostAttachment[] = [];

  if (params.files && params.files.length > 0) {
    for (const file of params.files.slice(0, 4)) {
      const uploaded = await uploadFileToStorage(file, `posts/${params.author.uid}`);
      attachments.push({
        name: file.name,
        url: uploaded.url,
        contentType: file.type || 'application/octet-stream',
        size: file.size,
        storagePath: uploaded.storagePath,
      });
    }
  }

  const docRef = await addDoc(collection(db, 'posts'), {
    authorId: params.author.uid,
    authorName: params.author.fullName,
    authorPhotoURL: params.author.photoURL ?? '',
    authorSchoolId: params.author.schoolId ?? null,
    authorSchoolName: params.author.schoolName ?? '',
    type: params.type,
    title: params.title ?? '',
    content: params.content,
    media: attachments,
    visibility: params.visibility,
    schoolId: params.schoolId ?? (params.visibility === 'school' ? (params.author.schoolId ?? null) : null),
    projectId: params.projectId ?? null,
    groupId: params.groupId ?? null,
    hashtags: params.hashtags ?? [],
    reactionCounts: { like: 0, love: 0, helpful: 0, interesting: 0 },
    commentCount: 0,
    moderationStatus: 'active',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  return docRef.id;
}

export async function updatePostContent(postId: string, content: string) {
  const db = requireDb();
  await updateDoc(doc(db, 'posts', postId), {
    content,
    updatedAt: serverTimestamp(),
  });
}

export async function deletePost(postId: string) {
  const db = requireDb();
  await deleteDoc(doc(db, 'posts', postId));
}

export async function toggleReaction(
  postId: string,
  user: Pick<UserProfile, 'uid' | 'fullName' | 'photoURL'>,
  reactionType: ReactionType
) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    await useOfflineSyncStore.getState().enqueue({
      uid: user.uid,
      kind: 'api_call',
      label: 'Post reaction',
      dedupeKey: `post_react:${postId}:${reactionType}`,
      payload: {
        endpoint: '/api/reactions',
        body: { action: 'togglePostReaction', postId, reactionType },
      },
    });
    return true;
  }

  const res = await callApi<{
    active: boolean;
    reactionType: ReactionType | null;
    reactionCounts: Record<string, number>;
  }>('/api/reactions', {
    action: 'togglePostReaction',
    postId,
    reactionType,
  });
  return res.active;
}

export async function fetchPostReactions(postId: string): Promise<PostReaction[]> {
  const db = requireDb();
  const q = query(
    collection(db, 'posts', postId, 'reactions'),
    orderBy('createdAt', 'desc'),
    limit(100)
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }) as PostReaction);
}

export async function fetchComments(postId: string, maxCount = 20): Promise<Comment[]> {
  const db = requireDb();
  const q = query(
    collection(db, 'posts', postId, 'comments'),
    orderBy('createdAt', 'asc'),
    limit(maxCount)
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, postId, ...d.data() }) as Comment);
}

export async function addComment(params: {
  postId: string;
  author: UserProfile;
  content: string;
  parentCommentId?: string | null;
}) {
  const db = requireDb();
  await addDoc(collection(db, 'posts', params.postId, 'comments'), {
    authorId: params.author.uid,
    authorName: params.author.fullName,
    authorPhotoURL: params.author.photoURL ?? '',
    content: params.content,
    parentCommentId: params.parentCommentId ?? null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  await updateDoc(doc(db, 'posts', params.postId), {
    commentCount: increment(1),
  });
}

export async function deleteComment(postId: string, commentId: string) {
  const db = requireDb();
  await deleteDoc(doc(db, 'posts', postId, 'comments', commentId));
  await updateDoc(doc(db, 'posts', postId), {
    commentCount: increment(-1),
  });
}

export async function toggleCommentReaction(
  postId: string,
  commentId: string,
  user: Pick<UserProfile, 'uid' | 'fullName' | 'photoURL'>,
  reactionType: ReactionType
) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    await useOfflineSyncStore.getState().enqueue({
      uid: user.uid,
      kind: 'api_call',
      label: 'Comment reaction',
      dedupeKey: `comment_react:${postId}:${commentId}:${reactionType}`,
      payload: {
        endpoint: '/api/reactions',
        body: { action: 'toggleCommentReaction', postId, commentId, reactionType },
      },
    });
    return true;
  }

  const res = await callApi<{
    active: boolean;
    reactionType: ReactionType | null;
    reactionCounts: Record<string, number>;
  }>('/api/reactions', {
    action: 'toggleCommentReaction',
    postId,
    commentId,
    reactionType,
  });
  return res.active;
}

export async function submitReport(params: {
  reporterId: string;
  targetType: 'post' | 'comment' | 'resource' | 'user';
  targetId: string;
  reason: string;
  description?: string;
  schoolId?: string;
  department?: string;
}) {
  const db = requireDb();
  await addDoc(collection(db, 'reports'), {
    reporterId: params.reporterId,
    targetType: params.targetType,
    targetId: params.targetId,
    reason: params.reason,
    description: params.description ?? '',
    schoolId: params.schoolId ?? null,
    ...(params.department ? { department: params.department } : {}),
    status: 'open',
    createdAt: serverTimestamp(),
  });
}

export type DiscoveryViewer = Pick<UserProfile, 'uid' | 'schoolId' | 'department' | 'blockedUserIds'>;

export function validateDiscoveryAcademicInfo(
  student: Pick<UserProfile, 'schoolId' | 'department'>,
  school?: (Pick<School, 'id' | 'status'> & { departments?: string[] }) | null
): { valid: boolean; reason?: string } {
  const schoolId = student.schoolId?.trim() ?? '';
  const department = student.department?.trim() ?? '';
  if (!schoolId) {
    return { valid: false, reason: 'Please select a valid university before enabling profile discovery.' };
  }
  if (school && (school.id !== schoolId || school.status !== 'active')) {
    return { valid: false, reason: 'Your selected university is not active or valid.' };
  }
  if (!department) {
    return { valid: false, reason: 'Please select a valid department before enabling profile discovery.' };
  }
  if (school?.departments && school.departments.length > 0) {
    const matchesSchoolDept = school.departments.some(
      (d) => d.trim().toLowerCase() === department.toLowerCase()
    );
    if (!matchesSchoolDept) {
      return { valid: false, reason: 'Selected department does not belong to your university.' };
    }
  } else {
    const matchesKnownDept = ETHIOPIAN_DEPARTMENTS.some(
      (d) => d.toLowerCase() === department.toLowerCase()
    );
    if (!matchesKnownDept && department.length < 2) {
      return { valid: false, reason: 'Please enter a valid department name.' };
    }
  }
  return { valid: true };
}

export function isStudentDiscoverableToViewer(
  student: Pick<
    UserProfile,
    'uid' | 'schoolId' | 'department' | 'allowDiscovery' | 'profileVisibility' | 'blockedUserIds' | 'accountStatus'
  >,
  viewer?: DiscoveryViewer | null,
  viewerRole?: UserRole | string
): boolean {
  if (student.accountStatus && student.accountStatus !== 'approved') return false;
  if (!viewer) return false;
  if (student.uid === viewer.uid) return false;

  // Admins (Super Admin, University Admin, Department Sub-Admin) can see profiles within their scope
  // even when profileVisibility is 'private' or allowDiscovery is false.
  if (viewerRole === 'super_admin') return true;

  if (viewerRole === 'school_admin') {
    const viewerSchoolId = viewer.schoolId?.trim() ?? '';
    return Boolean(viewerSchoolId && student.schoolId?.trim() === viewerSchoolId);
  }

  if (viewerRole === 'department_admin') {
    const viewerSchoolId = viewer.schoolId?.trim() ?? '';
    const viewerDepartment = viewer.department?.trim().toLowerCase() ?? '';
    return Boolean(
      viewerSchoolId &&
        viewerDepartment &&
        student.schoolId?.trim() === viewerSchoolId &&
        student.department?.trim().toLowerCase() === viewerDepartment
    );
  }

  if (student.allowDiscovery === false) return false;
  if (student.profileVisibility === 'private') return false;
  if (!student.schoolId?.trim() || !student.department?.trim()) return false;

  if (viewer.blockedUserIds?.includes(student.uid) || student.blockedUserIds?.includes(viewer.uid)) {
    return false;
  }

  const viewerSchoolId = viewer.schoolId?.trim() ?? '';
  const viewerDepartment = viewer.department?.trim().toLowerCase() ?? '';
  if (!viewerSchoolId || !viewerDepartment) return false;

  // Strictly match University + Department ONLY (Year/Batch is NOT a visibility requirement)
  return (
    student.schoolId.trim() === viewerSchoolId &&
    student.department.trim().toLowerCase() === viewerDepartment
  );
}

export async function fetchApprovedStudents(
  viewer?: DiscoveryViewer | null,
  viewerRole?: UserRole | string
): Promise<UserProfile[]> {
  const db = requireDb();
  const q = query(collection(db, 'users'), where('accountStatus', '==', 'approved'), limit(200));
  const snap = await getDocs(q);
  return snap.docs
    .map((d) => {
      const data = d.data() as UserProfile;
      return { ...data, uid: d.id, email: undefined };
    })
    .filter((u) =>
      viewer ? isStudentDiscoverableToViewer(u, viewer, viewerRole) : u.allowDiscovery !== false
    );
}

export function subscribeToDiscoverableStudents(
  viewer: DiscoveryViewer | null | undefined,
  viewerRole: UserRole | string | undefined,
  onData: (items: UserProfile[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const db = requireDb();
  const q = query(collection(db, 'users'), where('accountStatus', '==', 'approved'), limit(200));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => ({ ...(d.data() as UserProfile), uid: d.id, email: undefined }))
        .filter((u) => isStudentDiscoverableToViewer(u, viewer, viewerRole));
      onData(items);
    },
    (err) => onError?.(err)
  );
}

export async function updateMyProfile(uid: string, updates: Partial<UserProfile>) {
  const db = requireDb();
  // Never allow client to send privileged fields
  const { role: _r, accountStatus: _s, emailVerified: _v, uid: _u, ...safeUpdates } = updates;
  await updateDoc(doc(db, 'users', uid), {
    ...safeUpdates,
    updatedAt: serverTimestamp(),
  });
}

export async function updateMyPreferences(uid: string, preferences: Record<string, unknown>) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    await useOfflineSyncStore.getState().enqueue({
      uid,
      kind: 'api_call',
      label: 'Update settings',
      dedupeKey: `prefs:${Object.keys(preferences).sort().join(',')}`,
      payload: {
        endpoint: '/api/user-preferences',
        body: preferences,
      },
    });
    return { queued: true };
  }
  await callApi('/api/user-preferences', preferences);
  return { queued: false };
}

export async function blockUser(myUid: string, targetUid: string) {
  const db = requireDb();
  await updateDoc(doc(db, 'users', myUid), {
    blockedUserIds: arrayUnion(targetUid),
    updatedAt: serverTimestamp(),
  });
}

export async function unblockUser(myUid: string, targetUid: string) {
  const db = requireDb();
  await updateDoc(doc(db, 'users', myUid), {
    blockedUserIds: arrayRemove(targetUid),
    updatedAt: serverTimestamp(),
  });
}
