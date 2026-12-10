import {
  addDoc,
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { requireDb } from '@/lib/firebase/config';
import { uploadFileToStorage } from '@/lib/storage/upload';
import type {
  Comment,
  Post,
  PostAttachment,
  PostReaction,
  PostType,
  ReactionType,
  UserProfile,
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
  const db = requireDb();
  const reactionId = `${user.uid}_${reactionType}`;
  const reactionRef = doc(db, 'posts', postId, 'reactions', reactionId);
  const postRef = doc(db, 'posts', postId);

  const existing = await getDoc(reactionRef);
  if (existing.exists()) {
    await deleteDoc(reactionRef);
    await updateDoc(postRef, { [`reactionCounts.${reactionType}`]: increment(-1) });
    return false;
  } else {
    await setDoc(reactionRef, {
      userId: user.uid,
      userName: user.fullName,
      userPhotoURL: user.photoURL ?? '',
      reactionType,
      createdAt: serverTimestamp(),
    });
    await updateDoc(postRef, { [`reactionCounts.${reactionType}`]: increment(1) });
    return true;
  }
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
  const db = requireDb();
  const reactionId = `${user.uid}_${reactionType}`;
  const reactionRef = doc(db, 'posts', postId, 'comments', commentId, 'reactions', reactionId);
  const commentRef = doc(db, 'posts', postId, 'comments', commentId);

  const existing = await getDoc(reactionRef);
  if (existing.exists()) {
    await deleteDoc(reactionRef);
    await updateDoc(commentRef, { [`reactionCounts.${reactionType}`]: increment(-1) });
    return false;
  } else {
    await setDoc(reactionRef, {
      userId: user.uid,
      userName: user.fullName,
      userPhotoURL: user.photoURL ?? '',
      reactionType,
      createdAt: serverTimestamp(),
    });
    await updateDoc(commentRef, { [`reactionCounts.${reactionType}`]: increment(1) });
    return true;
  }
}

export async function submitReport(params: {
  reporterId: string;
  targetType: 'post' | 'comment' | 'resource' | 'user';
  targetId: string;
  reason: string;
  description?: string;
  schoolId?: string;
}) {
  const db = requireDb();
  await addDoc(collection(db, 'reports'), {
    reporterId: params.reporterId,
    targetType: params.targetType,
    targetId: params.targetId,
    reason: params.reason,
    description: params.description ?? '',
    schoolId: params.schoolId ?? null,
    status: 'open',
    createdAt: serverTimestamp(),
  });
}

export async function fetchApprovedStudents(schoolIdFilter?: string): Promise<UserProfile[]> {
  const db = requireDb();
  const constraints = [where('accountStatus', '==', 'approved')];
  if (schoolIdFilter) {
    constraints.push(where('schoolId', '==', schoolIdFilter));
  }
  const q = query(collection(db, 'users'), ...constraints, limit(150));
  const snap = await getDocs(q);
  return snap.docs
    .map((d) => {
      const data = d.data() as UserProfile;
      return { ...data, uid: d.id, email: undefined };
    })
    .filter((u) => u.allowDiscovery !== false);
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
