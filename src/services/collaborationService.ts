import {
  addDoc,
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
import { getDownloadURL, ref } from 'firebase/storage';
import { callApi } from '@/lib/api/client';
import { requireDb, requireStorage } from '@/lib/firebase/config';
import { uploadFileToStorage } from '@/lib/storage/upload';
import { validateResourceFile } from '@/lib/validation/schemas';
import type {
  LearningResource,
  Project,
  ProjectMember,
  ProjectTask,
  StudyGroup,
  TaskPriority,
  TaskStatus,
  UserProfile,
} from '@/types';

export function calculateProjectProgress(tasks: Pick<ProjectTask, 'status' | 'dueDate'>[]): {
  total: number;
  completed: number;
  overdue: number;
  percentage: number;
} {
  const total = tasks.length;
  const completed = tasks.filter((t) => t.status === 'completed').length;
  const now = Date.now();
  const overdue = tasks.filter((t) => {
    if (t.status === 'completed' || !t.dueDate) return false;
    const d =
      t.dueDate instanceof Date
        ? t.dueDate
        : typeof t.dueDate === 'object' && 'toDate' in t.dueDate
          ? (t.dueDate as { toDate: () => Date }).toDate()
          : new Date(String(t.dueDate));
    return !Number.isNaN(d.getTime()) && d.getTime() < now;
  }).length;
  const percentage = total === 0 ? 0 : Math.round((completed / total) * 100);
  return { total, completed, overdue, percentage };
}

export async function fetchVisibleProjects(
  schoolId?: string,
  uid?: string,
  role?: string
): Promise<Project[]> {
  const db = requireDb();
  if (role === 'super_admin') {
    const allSnap = await getDocs(query(collection(db, 'projects'), orderBy('createdAt', 'desc'), limit(60)));
    return allSnap.docs.map((d) => ({ id: d.id, ...d.data() }) as Project);
  }

  const queries = [
    getDocs(query(collection(db, 'projects'), where('visibility', '==', 'global'), orderBy('createdAt', 'desc'), limit(40))),
  ];
  if (schoolId) {
    queries.push(
      getDocs(
        query(collection(db, 'projects'), where('visibility', '==', 'school'), where('schoolId', '==', schoolId), limit(40))
      )
    );
  }
  if (uid) {
    queries.push(getDocs(query(collection(db, 'projects'), where('leaderId', '==', uid), limit(30))));
  }

  const snapshots = await Promise.all(queries);
  const map = new Map<string, Project>();
  for (const snap of snapshots) {
    for (const d of snap.docs) {
      map.set(d.id, { id: d.id, ...d.data() } as Project);
    }
  }
  return Array.from(map.values());
}

export async function callCreateProject(data: {
  title: string;
  description: string;
  category: string;
  subject: string;
  visibility: 'private' | 'school' | 'global';
  schoolId?: string;
  requiredSkills?: string[];
  deadline?: string;
}): Promise<string> {
  const res = await callApi<{ projectId: string }>('/api/projects', { action: 'createProject', ...data });
  return res.projectId;
}

export async function fetchProjectById(projectId: string): Promise<Project | null> {
  const db = requireDb();
  const snap = await getDoc(doc(db, 'projects', projectId));
  return snap.exists() ? ({ id: snap.id, ...snap.data() } as Project) : null;
}

export async function fetchProjectMembers(projectId: string): Promise<ProjectMember[]> {
  const db = requireDb();
  const snap = await getDocs(collection(db, 'projects', projectId, 'members'));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }) as ProjectMember);
}

export async function fetchMyProjectMembership(projectId: string, userId: string): Promise<ProjectMember | null> {
  const db = requireDb();
  const snap = await getDoc(doc(db, 'projects', projectId, 'members', userId));
  return snap.exists() ? ({ id: snap.id, ...snap.data() } as ProjectMember) : null;
}

export async function requestJoinProject(projectId: string, user: UserProfile) {
  const db = requireDb();
  await setDoc(doc(db, 'projects', projectId, 'members', user.uid), {
    userId: user.uid,
    fullName: user.fullName,
    photoURL: user.photoURL ?? '',
    role: 'member',
    status: 'pending',
    joinedAt: serverTimestamp(),
  });
}

export async function callApproveProjectMember(projectId: string, userId: string) {
  return callApi('/api/projects', { action: 'approveProjectJoinRequest', projectId, userId });
}

export async function callRemoveProjectMember(projectId: string, userId: string) {
  return callApi('/api/projects', { action: 'removeProjectMember', projectId, userId });
}

export async function fetchProjectTasks(projectId: string): Promise<ProjectTask[]> {
  const db = requireDb();
  const snap = await getDocs(query(collection(db, 'projects', projectId, 'tasks'), orderBy('createdAt', 'desc')));
  return snap.docs.map((d) => ({ id: d.id, projectId, ...d.data() }) as ProjectTask);
}

export async function createProjectTask(params: {
  projectId: string;
  title: string;
  description?: string;
  priority: TaskPriority;
  status: TaskStatus;
  assigneeId?: string | null;
  assigneeName?: string;
  dueDate?: string;
}) {
  const db = requireDb();
  await addDoc(collection(db, 'projects', params.projectId, 'tasks'), {
    title: params.title,
    description: params.description ?? '',
    priority: params.priority,
    status: params.status,
    assigneeId: params.assigneeId || null,
    assigneeName: params.assigneeName || '',
    dueDate: params.dueDate ? new Date(params.dueDate) : null,
    attachments: [],
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
}

export async function updateProjectTaskStatus(projectId: string, taskId: string, status: TaskStatus) {
  const db = requireDb();
  await updateDoc(doc(db, 'projects', projectId, 'tasks', taskId), {
    status,
    updatedAt: serverTimestamp(),
  });
}

// Study Groups
export async function fetchStudyGroups(schoolId?: string, role?: string): Promise<StudyGroup[]> {
  const db = requireDb();
  if (role === 'super_admin') {
    const snap = await getDocs(query(collection(db, 'studyGroups'), orderBy('createdAt', 'desc'), limit(50)));
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }) as StudyGroup);
  }
  const queries = [getDocs(query(collection(db, 'studyGroups'), where('visibility', '==', 'public'), limit(50)))];
  if (role === 'school_admin' && schoolId) {
    queries.push(getDocs(query(collection(db, 'studyGroups'), where('schoolId', '==', schoolId), limit(50))));
  }
  const snapshots = await Promise.allSettled(queries);
  const map = new Map<string, StudyGroup>();
  for (const res of snapshots) {
    if (res.status !== 'fulfilled') continue;
    for (const d of res.value.docs) {
      map.set(d.id, { id: d.id, ...d.data() } as StudyGroup);
    }
  }
  return Array.from(map.values()).sort((a, b) => {
    const ta = (a.createdAt as { seconds?: number } | undefined)?.seconds ?? 0;
    const tb = (b.createdAt as { seconds?: number } | undefined)?.seconds ?? 0;
    return tb - ta;
  });
}

export async function createStudyGroup(params: {
  owner: UserProfile;
  name: string;
  description: string;
  subject: string;
  category?: string;
  visibility: 'public' | 'private';
}): Promise<string> {
  const db = requireDb();
  const refDoc = await addDoc(collection(db, 'studyGroups'), {
    name: params.name,
    description: params.description,
    subject: params.subject,
    category: params.category ?? '',
    schoolId: params.owner.schoolId,
    visibility: params.visibility,
    ownerId: params.owner.uid,
    memberCount: 1,
    createdAt: serverTimestamp(),
  });

  await setDoc(doc(db, 'studyGroups', refDoc.id, 'members', params.owner.uid), {
    userId: params.owner.uid,
    fullName: params.owner.fullName,
    role: 'owner',
    status: 'active',
    joinedAt: serverTimestamp(),
  });

  return refDoc.id;
}

export async function joinStudyGroup(group: StudyGroup, user: UserProfile) {
  const db = requireDb();
  const status = group.visibility === 'public' ? 'active' : 'pending';
  await setDoc(doc(db, 'studyGroups', group.id, 'members', user.uid), {
    userId: user.uid,
    fullName: user.fullName,
    role: 'member',
    status,
    joinedAt: serverTimestamp(),
  });
  if (status === 'active') {
    await updateDoc(doc(db, 'studyGroups', group.id), { memberCount: increment(1) });
  }
  return status;
}

export async function leaveStudyGroup(groupId: string, uid: string, wasActive = true) {
  const db = requireDb();
  await deleteDoc(doc(db, 'studyGroups', groupId, 'members', uid));
  if (wasActive) {
    await updateDoc(doc(db, 'studyGroups', groupId), { memberCount: increment(-1) });
  }
}

export async function fetchStudyGroupMembers(
  groupId: string
): Promise<Array<{ id: string; userId: string; fullName?: string; photoURL?: string; role: string; status: string }>> {
  const db = requireDb();
  const snap = await getDocs(collection(db, 'studyGroups', groupId, 'members'));
  return snap.docs.map((d) => ({
    id: d.id,
    ...(d.data() as { userId: string; fullName?: string; photoURL?: string; role: string; status: string }),
  }));
}

// Learning Resources
export async function fetchResources(schoolId?: string, role?: string): Promise<LearningResource[]> {
  const db = requireDb();
  let items: LearningResource[] = [];
  if (role === 'super_admin') {
    const allSnap = await getDocs(query(collection(db, 'resources'), orderBy('createdAt', 'desc'), limit(80)));
    items = allSnap.docs.map((d) => ({ id: d.id, ...d.data() }) as LearningResource);
  } else {
    const globalSnap = await getDocs(
      query(collection(db, 'resources'), where('visibility', '==', 'global'), orderBy('createdAt', 'desc'), limit(50))
    );
    const map = new Map<string, LearningResource>();
    for (const d of globalSnap.docs) {
      map.set(d.id, { id: d.id, ...d.data() } as LearningResource);
    }
    if (schoolId) {
      const schoolSnap = await getDocs(
        query(
          collection(db, 'resources'),
          where('visibility', '==', 'school'),
          where('schoolId', '==', schoolId),
          limit(50)
        )
      );
      for (const d of schoolSnap.docs) {
        map.set(d.id, { id: d.id, ...d.data() } as LearningResource);
      }
    }
    items = Array.from(map.values()).filter((r) => r.moderationStatus !== 'removed');
  }
  return items.sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)));
}

export async function updateResourceAdmin(
  resourceId: string,
  updates: { title?: string; description?: string; pinned?: boolean; moderationStatus?: 'active' | 'restricted' | 'removed' }
) {
  const db = requireDb();
  await updateDoc(doc(db, 'resources', resourceId), updates);
}

export async function deleteLearningResource(resourceId: string) {
  const db = requireDb();
  await deleteDoc(doc(db, 'resources', resourceId));
}

export async function uploadLearningResource(params: {
  uploader: UserProfile;
  title: string;
  description: string;
  subject: string;
  grade?: string;
  topic?: string;
  schoolId?: string;
  visibility: 'global' | 'school' | 'project' | 'study_group';
  file: File;
}) {
  const validation = validateResourceFile(params.file);
  if (!validation.valid) {
    throw new Error(validation.error);
  }

  const db = requireDb();
  const uploaded = await uploadFileToStorage(params.file, `resources/${params.uploader.uid}`);

  const ref = await addDoc(collection(db, 'resources'), {
    title: params.title,
    description: params.description,
    subject: params.subject,
    grade: params.grade ?? '',
    topic: params.topic ?? '',
    schoolId: params.schoolId ?? params.uploader.schoolId ?? null,
    fileName: params.file.name,
    storagePath: uploaded.storagePath,
    contentType: params.file.type || 'application/octet-stream',
    fileSize: params.file.size,
    uploaderId: params.uploader.uid,
    uploaderName: params.uploader.fullName,
    visibility: params.visibility,
    downloadCount: 0,
    createdAt: serverTimestamp(),
  });

  if (params.visibility === 'global' || params.visibility === 'school') {
    void callApi('/api/notify-broadcast', {
      type: 'resource',
      title: `New Resource: ${params.title}`,
      body: `${params.uploader.fullName} uploaded "${params.title}" (${params.subject}).`.slice(0, 140),
      scope: params.visibility === 'school' ? 'school' : 'global',
      schoolId: params.uploader.schoolId ?? null,
      targetType: 'resource',
      targetId: ref.id,
    }).catch(() => null);
  }
}

export async function getAuthorizedResourceUrl(resource: LearningResource): Promise<string> {
  const db = requireDb();
  const url =
    resource.storagePath.startsWith('http://') || resource.storagePath.startsWith('https://')
      ? resource.storagePath
      : await getDownloadURL(ref(requireStorage(), resource.storagePath));
  await updateDoc(doc(db, 'resources', resource.id), { downloadCount: increment(1) });
  return url;
}
