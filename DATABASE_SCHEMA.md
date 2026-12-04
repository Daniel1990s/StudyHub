# StudyHub Firestore Database Schema

All timestamps use Firestore `serverTimestamp()` (`FieldValue.serverTimestamp()`).

## Top-Level Collections

- `users/{uid}`: Student/admin profiles (`uid`, `fullName`, `username`, `email`, `photoURL`, `schoolId`, `schoolName`, `grade`, `department`, `bio`, `interests`, `skills`, `role`, `accountStatus`, `emailVerified`, `messagingPrivacy`, `profileVisibility`, `showSchool`, `onlineStatusPreference`, `allowDiscovery`, `blockedUserIds`, `connectionIds`, `badges`, `createdAt`, `updatedAt`). Authoritative roles are mirrored in Firebase Auth custom claims.
- `schools/{schoolId}`: Registered schools (`name`, `slug`, `logoURL`, `description`, `location`, `status`, `studentCount`, `createdAt`, `updatedAt`).
- `registrationRequests/{uid}`: Pending/reviewed student applications (`uid`, `fullName`, `email`, `schoolId`, `grade`, `status`, `submittedAt`, `reviewedAt`, `reviewedBy`, `reviewNote`).
- `posts/{postId}`: Community posts (`authorId`, `type`, `content`, `media`, `visibility` (`global|school|project|study_group`), `schoolId`, `projectId`, `groupId`, `hashtags`, `reactionCounts`, `commentCount`, `moderationStatus`, `createdAt`, `updatedAt`).
  - `posts/{postId}/comments/{commentId}`: Paginated comments & nested replies (`parentCommentId`).
  - `posts/{postId}/reactions/{uid}_{reactionType}`: Deterministic ID preventing duplicate reactions of the same type per user.
- `projects/{projectId}`: Projects (`title`, `description`, `category`, `subject`, `visibility`, `schoolId`, `leaderId`, `status`, `deadline`, `memberCount`, `createdAt`, `updatedAt`).
  - `projects/{projectId}/members/{uid}`: Membership & role (`leader|member`, `status`: `active|pending|invited`).
  - `projects/{projectId}/tasks/{taskId}`: Kanban tasks (`title`, `description`, `assigneeId`, `status`: `todo|in_progress|in_review|completed`, `priority`: `low|medium|high|urgent`, `dueDate`).
- `studyGroups/{groupId}`: Study groups (`name`, `description`, `subject`, `schoolId`, `visibility`: `public|private`, `ownerId`, `memberCount`, `createdAt`).
  - `studyGroups/{groupId}/members/{uid}`: Group membership (`owner|moderator|member`, `status`).
- `resources/{resourceId}`: Learning resource metadata (`title`, `description`, `subject`, `schoolId`, `grade`, `fileName`, `storagePath`, `contentType`, `fileSize`, `uploaderId`, `visibility`, `downloadCount`, `createdAt`). Binary files live in Firebase Storage.
- `conversations/{conversationId}`: Direct and group chats (`type`, `participantIds`, `createdBy`, `title`, `lastMessage`, `lastMessageAt`, `createdAt`).
  - `conversations/{conversationId}/messages/{messageId}`: Paginated messages (`senderId`, `text`, `attachments`, `messageType`, `readBy`, `createdAt`, `deletedAt`).
- `notifications/{notificationId}`: Server-created user notifications (`recipientId`, `type`, `title`, `body`, `targetType`, `targetId`, `read`, `createdAt`).
- `meetings/{meetingId}`: Scheduled meetings (`title`, `hostId`, `projectId`, `groupId`, `invitedUserIds`, `scheduledAt`, `duration`, `liveKitRoomName`, `status`, `createdAt`).
- `announcements/{announcementId}`: Scoped announcements (`title`, `content`, `scope`, `schoolId`, `authorId`, `priority`, `expiresAt`, `createdAt`).
- `polls/{pollId}`: Community/official polls (`title`, `options`, `allowMultiple`, `scope`, `authorId`, `totalVotes`, `closed`, `createdAt`).
  - `polls/{pollId}/votes/{uid}`: Deterministic one-vote-per-user document.
- `events/{eventId}`: Calendar events and deadlines (`title`, `eventType`, `startAt`, `endAt`, `scope`, `schoolId`, `createdBy`).
- `reports/{reportId}`: Content/user moderation reports (`reporterId`, `targetType`, `targetId`, `schoolId`, `reason`, `status`, `reviewedBy`, `reviewedAt`, `createdAt`).
- `auditLogs/{logId}`: Immutable administrative audit trail (`actorId`, `action`, `targetType`, `targetId`, `scope`, `schoolId`, `metadata`, `createdAt`).
- `platformSettings/{docId}`: Global platform flags and bootstrap lock (`global`, `superAdminBootstrap`).
