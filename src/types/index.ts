export type UserRole = 'super_admin' | 'school_admin' | 'department_admin' | 'project_leader' | 'student';

export type AccountStatus = 'pending' | 'approved' | 'rejected' | 'suspended';

export type MessagingPrivacy = 'everyone' | 'school' | 'connections' | 'nobody';

export type ProfileVisibility = 'public' | 'school' | 'private';

export type HomeLayoutPreference = 'chats_first' | 'dashboard_first' | 'hybrid';

export type VisibilityScope = 'global' | 'school' | 'project' | 'study_group';

export type ProjectVisibility = 'private' | 'school' | 'global';

export type TaskStatus = 'todo' | 'in_progress' | 'in_review' | 'completed';

export type TaskPriority = 'low' | 'medium' | 'high' | 'urgent';

export type PostType =
  | 'general'
  | 'question'
  | 'idea'
  | 'academic_discussion'
  | 'project_update'
  | 'announcement'
  | 'poll';

export type ReactionType =
  | 'like'
  | 'love'
  | 'helpful'
  | 'interesting'
  | 'celebrate'
  | 'clap'
  | 'fire'
  | 'curious';

export interface PostReaction {
  id: string;
  userId: string;
  userName?: string;
  userPhotoURL?: string;
  reactionType: ReactionType;
  createdAt: unknown;
}

export interface UserProfile {
  uid: string;
  fullName: string;
  username: string;
  email?: string;
  photoURL?: string;
  schoolId: string;
  schoolName?: string;
  grade: string;
  department?: string;
  section?: string;
  projectGroup?: string;
  bio?: string;
  interests: string[];
  skills: string[];
  location?: string;
  socialLinks?: {
    github?: string;
    linkedin?: string;
    website?: string;
  };
  role: UserRole;
  accountStatus: AccountStatus;
  emailVerified: boolean;
  messagingPrivacy: MessagingPrivacy;
  profileVisibility: ProfileVisibility;
  homeLayout?: HomeLayoutPreference;
  showSchool?: boolean;
  onlineStatusPreference: boolean;
  lastSeenVisibility?: boolean;
  readReceipts?: boolean;
  groupAddPrivacy?: MessagingPrivacy;
  notificationSounds?: boolean;
  notificationPreviews?: boolean;
  messageNotifications?: boolean;
  meetingNotifications?: boolean;
  communityNotifications?: boolean;
  showActivity?: boolean;
  allowDiscovery?: boolean;
  blockedUserIds?: string[];
  connectionIds?: string[];
  badges?: string[];
  approvedBy?: string;
  approvedByName?: string;
  approvedAt?: unknown;
  createdAt: unknown;
  updatedAt: unknown;
  lastActiveAt?: unknown;
}

export interface School {
  id: string;
  name: string;
  slug: string;
  logoURL?: string;
  description?: string;
  location?: string;
  status: 'active' | 'inactive';
  departments?: string[];
  studentCount?: number;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface RegistrationRequest {
  id: string;
  uid: string;
  fullName: string;
  email: string;
  schoolId: string;
  schoolName?: string;
  grade: string;
  department?: string;
  section?: string;
  projectGroup?: string;
  bio?: string;
  interests?: string[];
  emailVerified?: boolean;
  status: AccountStatus;
  submittedAt: unknown;
  reviewedAt?: unknown;
  reviewedBy?: string;
  reviewedByName?: string;
  reviewNote?: string;
}

export interface PostAttachment {
  name: string;
  url: string;
  contentType: string;
  size: number;
  storagePath?: string;
}

export interface Post {
  id: string;
  authorId: string;
  authorName?: string;
  authorPhotoURL?: string;
  authorSchoolId?: string;
  authorSchoolName?: string;
  type: PostType;
  title?: string;
  content: string;
  media?: PostAttachment[];
  visibility: VisibilityScope;
  schoolId?: string;
  projectId?: string;
  groupId?: string;
  hashtags: string[];
  mentions?: string[];
  reactionCounts?: Record<ReactionType, number>;
  commentCount?: number;
  pollId?: string;
  moderationStatus: 'active' | 'restricted' | 'removed';
  createdAt: unknown;
  updatedAt: unknown;
}

export interface Comment {
  id: string;
  postId: string;
  authorId: string;
  authorName?: string;
  authorPhotoURL?: string;
  content: string;
  parentCommentId?: string | null;
  reactionCounts?: Partial<Record<ReactionType, number>>;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface Project {
  id: string;
  title: string;
  description: string;
  coverURL?: string;
  category: string;
  subject: string;
  visibility: ProjectVisibility;
  schoolId?: string;
  leaderId: string;
  leaderName?: string;
  objectives?: string[];
  requiredSkills?: string[];
  status: 'active' | 'completed' | 'archived';
  startDate?: unknown;
  deadline?: unknown;
  memberCount?: number;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface ProjectMember {
  id: string;
  userId: string;
  fullName?: string;
  photoURL?: string;
  role: 'leader' | 'member';
  status: 'active' | 'pending' | 'invited';
  joinedAt: unknown;
}

export interface ProjectTask {
  id: string;
  projectId: string;
  title: string;
  description?: string;
  assigneeId?: string | null;
  assigneeName?: string;
  status: TaskStatus;
  priority: TaskPriority;
  dueDate?: unknown;
  attachments?: PostAttachment[];
  createdAt: unknown;
  updatedAt: unknown;
}

export interface StudyGroup {
  id: string;
  name: string;
  description: string;
  subject: string;
  category?: string;
  schoolId?: string;
  visibility: 'public' | 'private';
  ownerId: string;
  coverURL?: string;
  memberCount?: number;
  createdAt: unknown;
}

export interface LearningResource {
  id: string;
  title: string;
  description: string;
  subject: string;
  schoolId?: string;
  grade?: string;
  topic?: string;
  fileName: string;
  storagePath: string;
  contentType: string;
  fileSize: number;
  uploaderId: string;
  uploaderName?: string;
  visibility: 'global' | 'school' | 'project' | 'study_group';
  projectId?: string;
  groupId?: string;
  pinned?: boolean;
  moderationStatus?: 'active' | 'restricted' | 'removed';
  downloadCount: number;
  createdAt: unknown;
}

export interface Conversation {
  id: string;
  type: 'direct' | 'group';
  participantIds: string[];
  adminIds?: string[];
  createdBy: string;
  title?: string;
  photoURL?: string;
  lastMessage?: string;
  lastMessageAt?: unknown;
  unreadCounts?: Record<string, number>;
  typingUsers?: Record<string, unknown>;
  pinnedMessage?: {
    id: string;
    text: string;
    senderName?: string;
    pinnedBy: string;
  } | null;
  disappearingSeconds?: number;
  createdAt: unknown;
}

export type ChatRequestStatus = 'pending' | 'accepted' | 'declined' | 'canceled' | 'rejected';

export interface ChatRequest {
  id: string;
  fromUid: string;
  fromName: string;
  fromPhotoURL?: string;
  fromSchoolName?: string;
  fromGrade?: string;
  fromDepartment?: string;
  fromSection?: string;
  toUid: string;
  toName: string;
  toPhotoURL?: string;
  status: ChatRequestStatus;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface ChatMessageReply {
  id: string;
  senderId: string;
  senderName?: string;
  text: string;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  senderId: string;
  senderName?: string;
  text: string;
  attachments?: PostAttachment[];
  messageType: 'text' | 'image' | 'file' | 'voice' | 'video' | 'system';
  replyTo?: ChatMessageReply;
  forwardedFrom?: {
    senderId: string;
    senderName?: string;
    conversationId?: string;
  };
  reactions?: Record<string, string[]>;
  readBy?: string[];
  deletedFor?: string[];
  deletedForEveryone?: boolean;
  expiresAt?: unknown;
  createdAt: unknown;
  updatedAt?: unknown;
  editedAt?: unknown;
  deletedAt?: unknown;
}

export interface ConversationPreference {
  id: string;
  userId: string;
  conversationId: string;
  isPinned: boolean;
  isArchived: boolean;
  isMuted: boolean;
  isDeleted: boolean;
  archivedAt?: unknown;
  deletedAt?: unknown;
  updatedAt: unknown;
}

export interface AppNotification {
  id: string;
  recipientId: string;
  type: string;
  title: string;
  body: string;
  targetType?: string;
  targetId?: string;
  read: boolean;
  createdAt: unknown;
}

export interface Meeting {
  id: string;
  title: string;
  description?: string;
  hostId: string;
  hostName?: string;
  scope?: 'global' | 'school' | 'project' | 'study_group';
  projectId?: string;
  groupId?: string;
  schoolId?: string;
  invitedUserIds?: string[];
  scheduledAt: unknown;
  duration: number;
  liveKitRoomName: string;
  status: 'scheduled' | 'live' | 'ended';
  createdAt: unknown;
}

export interface Announcement {
  id: string;
  title: string;
  content: string;
  scope: VisibilityScope;
  schoolId?: string;
  department?: string;
  projectId?: string;
  groupId?: string;
  authorId: string;
  authorName?: string;
  priority: 'normal' | 'important' | 'urgent';
  expiresAt?: unknown;
  createdAt: unknown;
}

export interface PollOption {
  id: string;
  label: string;
  votesCount: number;
}

export interface Poll {
  id: string;
  title: string;
  description?: string;
  options: PollOption[];
  allowMultiple: boolean;
  scope: VisibilityScope;
  schoolId?: string;
  authorId: string;
  closesAt?: unknown;
  closed?: boolean;
  totalVotes: number;
  createdAt: unknown;
}

export interface CalendarEvent {
  id: string;
  title: string;
  description?: string;
  eventType: 'project_deadline' | 'task_deadline' | 'meeting' | 'school_event' | 'global_event' | 'personal_reminder';
  startAt: unknown;
  endAt?: unknown;
  scope: VisibilityScope | 'personal';
  schoolId?: string;
  projectId?: string;
  groupId?: string;
  createdBy: string;
}

export interface ContentReport {
  id: string;
  reporterId: string;
  targetType: 'post' | 'comment' | 'resource' | 'user';
  targetId: string;
  schoolId?: string;
  department?: string;
  reason: string;
  description?: string;
  status: 'open' | 'dismissed' | 'resolved';
  reviewedBy?: string;
  reviewedAt?: unknown;
  moderationNote?: string;
  createdAt: unknown;
}

export interface AuditLog {
  id: string;
  actorId: string;
  action: string;
  targetType: string;
  targetId: string;
  scope: 'global' | 'school';
  schoolId?: string;
  department?: string;
  metadata?: Record<string, unknown>;
  createdAt: unknown;
}

export interface PlatformSettings {
  platformName: string;
  registrationEnabled: boolean;
  maintenanceMode: boolean;
  featureFlags: {
    globalCommunity: boolean;
    liveKitMeetings: boolean;
    polls: boolean;
    studyGroups: boolean;
  };
  updatedAt?: unknown;
}
