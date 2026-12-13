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
  runTransaction,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { callApi } from '@/lib/api/client';
import { requireDb } from '@/lib/firebase/config';
import { isStudentDiscoverableToViewer, type DiscoveryViewer } from '@/services/communityService';
import type {
  Announcement,
  CalendarEvent,
  LearningResource,
  Poll,
  PollOption,
  Post,
  Project,
  School,
  StudyGroup,
  UserProfile,
  VisibilityScope,
} from '@/types';

// Calendar & Events
export async function fetchCalendarEvents(schoolId?: string, uid?: string): Promise<CalendarEvent[]> {
  const db = requireDb();
  const queries = [
    getDocs(query(collection(db, 'events'), where('scope', '==', 'global'), orderBy('startAt', 'asc'), limit(50))),
  ];
  if (schoolId) {
    queries.push(
      getDocs(
        query(
          collection(db, 'events'),
          where('scope', '==', 'school'),
          where('schoolId', '==', schoolId),
          orderBy('startAt', 'asc'),
          limit(50)
        )
      )
    );
  }
  if (uid) {
    queries.push(
      getDocs(
        query(
          collection(db, 'events'),
          where('scope', '==', 'personal'),
          where('createdBy', '==', uid),
          orderBy('startAt', 'asc'),
          limit(50)
        )
      )
    );
  }
  const snapshots = await Promise.allSettled(queries);
  const map = new Map<string, CalendarEvent>();
  for (const result of snapshots) {
    if (result.status !== 'fulfilled') continue;
    for (const d of result.value.docs) {
      map.set(d.id, { id: d.id, ...d.data() } as CalendarEvent);
    }
  }
  return Array.from(map.values());
}

export async function createCalendarEvent(params: {
  title: string;
  description?: string;
  eventType: CalendarEvent['eventType'];
  startAt: string;
  endAt?: string;
  scope: CalendarEvent['scope'];
  schoolId?: string;
  createdBy: string;
}) {
  const db = requireDb();
  const ref = await addDoc(collection(db, 'events'), {
    title: params.title,
    description: params.description ?? '',
    eventType: params.eventType,
    startAt: new Date(params.startAt),
    endAt: params.endAt ? new Date(params.endAt) : null,
    scope: params.scope,
    schoolId: params.schoolId ?? null,
    createdBy: params.createdBy,
    createdAt: serverTimestamp(),
  });
  if (params.scope === 'global' || params.scope === 'school') {
    void callApi('/api/notify-broadcast', {
      type: 'event',
      title: `New Event: ${params.title}`,
      body: `Scheduled for ${new Date(params.startAt).toLocaleString()}.`.slice(0, 140),
      scope: params.scope,
      schoolId: params.schoolId ?? null,
      targetType: 'event',
      targetId: ref.id,
    }).catch(() => null);
  }
}

export async function updateCalendarEvent(
  eventId: string,
  updates: { title: string; eventType: CalendarEvent['eventType']; startAt: string; description?: string }
) {
  const db = requireDb();
  await updateDoc(doc(db, 'events', eventId), {
    title: updates.title,
    eventType: updates.eventType,
    startAt: new Date(updates.startAt),
    ...(updates.description !== undefined ? { description: updates.description } : {}),
  });
}

export async function deleteCalendarEvent(eventId: string) {
  const db = requireDb();
  await deleteDoc(doc(db, 'events', eventId));
}

// Announcements
export async function fetchAnnouncements(schoolId?: string): Promise<Announcement[]> {
  const db = requireDb();
  const globalSnap = await getDocs(
    query(collection(db, 'announcements'), where('scope', '==', 'global'), orderBy('createdAt', 'desc'), limit(20))
  );
  const items = globalSnap.docs.map((d) => ({ id: d.id, ...d.data() }) as Announcement);
  if (schoolId) {
    const schoolSnap = await getDocs(
      query(
        collection(db, 'announcements'),
        where('scope', '==', 'school'),
        where('schoolId', '==', schoolId),
        orderBy('createdAt', 'desc'),
        limit(20)
      )
    );
    items.push(...schoolSnap.docs.map((d) => ({ id: d.id, ...d.data() }) as Announcement));
  }
  return items;
}

export async function createAnnouncement(params: {
  title: string;
  content: string;
  scope: VisibilityScope;
  schoolId?: string | null;
  department?: string | null;
  authorId: string;
  authorName: string;
  priority: 'normal' | 'important' | 'urgent';
}) {
  const db = requireDb();
  const ref = await addDoc(collection(db, 'announcements'), {
    ...params,
    schoolId: params.schoolId ?? null,
    ...(params.department ? { department: params.department } : {}),
    createdAt: serverTimestamp(),
  });
  void callApi('/api/notify-broadcast', {
    type: 'announcement',
    title: `Announcement: ${params.title}`,
    body: params.content.slice(0, 140),
    scope: params.scope === 'school' ? 'school' : 'global',
    schoolId: params.schoolId ?? null,
    targetType: 'announcement',
    targetId: ref.id,
  }).catch(() => null);
}

export async function updateAnnouncement(
  id: string,
  updates: {
    title: string;
    content: string;
    priority: 'normal' | 'important' | 'urgent';
    scope?: VisibilityScope;
    schoolId?: string | null;
    department?: string | null;
  }
) {
  const db = requireDb();
  await updateDoc(doc(db, 'announcements', id), updates);
}

export async function deleteAnnouncement(id: string) {
  const db = requireDb();
  await deleteDoc(doc(db, 'announcements', id));
}

// Polls
export async function fetchPolls(schoolId?: string): Promise<Poll[]> {
  const db = requireDb();
  const globalSnap = await getDocs(
    query(collection(db, 'polls'), where('scope', '==', 'global'), orderBy('createdAt', 'desc'), limit(30))
  );
  const items = globalSnap.docs.map((d) => ({ id: d.id, ...d.data() }) as Poll);
  if (schoolId) {
    const schoolSnap = await getDocs(
      query(
        collection(db, 'polls'),
        where('scope', '==', 'school'),
        where('schoolId', '==', schoolId),
        orderBy('createdAt', 'desc'),
        limit(20)
      )
    );
    items.push(...schoolSnap.docs.map((d) => ({ id: d.id, ...d.data() }) as Poll));
  }
  return items;
}

export async function createPoll(params: {
  title: string;
  description?: string;
  optionLabels: string[];
  allowMultiple: boolean;
  scope: VisibilityScope;
  schoolId?: string;
  authorId: string;
  closesAt?: string;
}) {
  const db = requireDb();
  const ref = await addDoc(collection(db, 'polls'), {
    title: params.title,
    description: params.description ?? '',
    options: params.optionLabels.map((label, idx) => ({ id: `opt_${idx}`, label, votesCount: 0 })),
    allowMultiple: params.allowMultiple,
    scope: params.scope,
    schoolId: params.schoolId ?? null,
    authorId: params.authorId,
    closesAt: params.closesAt ? new Date(params.closesAt) : null,
    closed: false,
    totalVotes: 0,
    createdAt: serverTimestamp(),
  });
  void callApi('/api/notify-broadcast', {
    type: 'poll',
    title: 'New Community Poll',
    body: params.title.slice(0, 140),
    scope: params.scope === 'school' ? 'school' : 'global',
    schoolId: params.schoolId ?? null,
    targetType: 'poll',
    targetId: ref.id,
  }).catch(() => null);
}

export async function voteInPoll(pollId: string, userId: string, selectedOptionIds: string[]) {
  const db = requireDb();
  const pollRef = doc(db, 'polls', pollId);
  const voteRef = doc(db, 'polls', pollId, 'votes', userId);

  await runTransaction(db, async (tx) => {
    const existingVote = await tx.get(voteRef);
    if (existingVote.exists()) {
      throw new Error('You have already voted in this poll.');
    }
    const pollSnap = await tx.get(pollRef);
    if (!pollSnap.exists()) {
      throw new Error('Poll not found.');
    }
    const poll = pollSnap.data() as Poll;
    if (poll.closed) {
      throw new Error('This poll is closed.');
    }

    const updatedOptions = poll.options.map((opt) =>
      selectedOptionIds.includes(opt.id) ? { ...opt, votesCount: (opt.votesCount ?? 0) + 1 } : opt
    );

    tx.set(voteRef, {
      userId,
      selectedOptions: selectedOptionIds,
      createdAt: serverTimestamp(),
    });
    tx.update(pollRef, {
      options: updatedOptions,
      totalVotes: increment(1),
    });
  });
}

export async function hasVotedInPoll(pollId: string, userId: string): Promise<boolean> {
  const db = requireDb();
  const snap = await getDoc(doc(db, 'polls', pollId, 'votes', userId));
  return snap.exists();
}

export async function fetchMyPollVotes(
  pollIds: string[],
  userId: string,
): Promise<Record<string, string[]>> {
  const db = requireDb();
  const entries = await Promise.all(
    pollIds.map(async (pollId) => {
      try {
        const snap = await getDoc(doc(db, 'polls', pollId, 'votes', userId));
        if (!snap.exists()) return [pollId, [] as string[]] as const;
        const data = snap.data() as { selectedOptionIds?: unknown };
        const selected = Array.isArray(data.selectedOptionIds)
          ? data.selectedOptionIds.filter((x): x is string => typeof x === 'string')
          : [];
        return [pollId, selected] as const;
      } catch {
        return [pollId, [] as string[]] as const;
      }
    }),
  );
  return Object.fromEntries(entries);
}

export async function updatePoll(
  id: string,
  updates: { title: string; description?: string; closed?: boolean; options?: PollOption[] }
) {
  const db = requireDb();
  await updateDoc(doc(db, 'polls', id), updates);
}

export async function deletePoll(id: string) {
  const db = requireDb();
  await deleteDoc(doc(db, 'polls', id));
}

// Search Abstraction (swappable for Algolia/Typesense later)
export interface SearchResults {
  students: UserProfile[];
  schools: School[];
  projects: Project[];
  groups: StudyGroup[];
  posts: Post[];
  resources: LearningResource[];
}

export interface SearchProvider {
  searchAll(queryText: string, schoolId?: string, role?: string, viewer?: DiscoveryViewer | null): Promise<SearchResults>;
}

export const firestoreSearchProvider: SearchProvider = {
  async searchAll(queryText: string, _schoolId?: string, role?: string, viewer?: DiscoveryViewer | null): Promise<SearchResults> {
    const schoolId = viewer?.schoolId ?? _schoolId;
    const qLower = queryText.trim().toLowerCase();
    if (!qLower) {
      return { students: [], schools: [], projects: [], groups: [], posts: [], resources: [] };
    }
    const db = requireDb();

    const [studentsRes, schoolsRes, projectsRes, groupsRes, postsRes, resourcesRes] = await Promise.allSettled([
      getDocs(query(collection(db, 'users'), where('accountStatus', '==', 'approved'), limit(200))),
      getDocs(
        role === 'super_admin'
          ? query(collection(db, 'schools'), limit(100))
          : query(collection(db, 'schools'), where('status', '==', 'active'), limit(100))
      ),
      getDocs(
        role === 'super_admin'
          ? query(collection(db, 'projects'), limit(80))
          : query(collection(db, 'projects'), where('visibility', '==', 'global'), limit(80))
      ),
      getDocs(
        role === 'super_admin'
          ? query(collection(db, 'studyGroups'), limit(80))
          : query(collection(db, 'studyGroups'), where('visibility', '==', 'public'), limit(80))
      ),
      getDocs(query(collection(db, 'posts'), where('visibility', '==', 'global'), where('moderationStatus', '==', 'active'), limit(80))),
      getDocs(
        role === 'super_admin'
          ? query(collection(db, 'resources'), limit(80))
          : query(collection(db, 'resources'), where('visibility', '==', 'global'), limit(80))
      ),
    ]);

    return {
      students:
        studentsRes.status === 'fulfilled'
          ? studentsRes.value.docs
              .map((d) => ({ ...(d.data() as UserProfile), uid: d.id, email: undefined }))
              .filter(
                (u) =>
                  isStudentDiscoverableToViewer(u, viewer ?? null, role) &&
                  ((u.fullName ?? '').toLowerCase().includes(qLower) ||
                    (u.username ?? '').toLowerCase().includes(qLower) ||
                    (u.schoolName ?? '').toLowerCase().includes(qLower) ||
                    (u.department ?? '').toLowerCase().includes(qLower))
              )
          : [],
      schools:
        schoolsRes.status === 'fulfilled'
          ? schoolsRes.value.docs
              .map((d) => ({ id: d.id, ...d.data() }) as School)
              .filter((s) => (s.name ?? '').toLowerCase().includes(qLower))
          : [],
      projects:
        projectsRes.status === 'fulfilled'
          ? projectsRes.value.docs
              .map((d) => ({ id: d.id, ...d.data() }) as Project)
              .filter(
                (p) =>
                  (role === 'super_admin' || p.visibility === 'global' || (schoolId && p.schoolId === schoolId)) &&
                  ((p.title ?? '').toLowerCase().includes(qLower) ||
                    (p.subject ?? '').toLowerCase().includes(qLower) ||
                    (p.category ?? '').toLowerCase().includes(qLower))
              )
          : [],
      groups:
        groupsRes.status === 'fulfilled'
          ? groupsRes.value.docs
              .map((d) => ({ id: d.id, ...d.data() }) as StudyGroup)
              .filter((g) => (g.name ?? '').toLowerCase().includes(qLower) || (g.subject ?? '').toLowerCase().includes(qLower))
          : [],
      posts:
        postsRes.status === 'fulfilled'
          ? postsRes.value.docs
              .map((d) => ({ id: d.id, ...d.data() }) as Post)
              .filter((p) => (p.content ?? '').toLowerCase().includes(qLower))
          : [],
      resources:
        resourcesRes.status === 'fulfilled'
          ? resourcesRes.value.docs
              .map((d) => ({ id: d.id, ...d.data() }) as LearningResource)
              .filter(
                (r) => (r.title ?? '').toLowerCase().includes(qLower) || (r.subject ?? '').toLowerCase().includes(qLower)
              )
          : [],
    };
  },
};
