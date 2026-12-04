# StudyHub — Multi-School Student Collaboration Platform

StudyHub is a full-stack student collaboration platform built with **React, TypeScript, Vite, Tailwind CSS, Firebase (Auth, Firestore, Storage, Cloud Functions, FCM), and LiveKit**, ready for Vercel frontend deployment.

## Core Capabilities
- **Authentication & Approval Workflow**: Email/password signup, email verification, school selection, pending approval gate, and role-based access (`super_admin`, `school_admin`, `project_leader`, `student`).
- **Administration**: Super Admin platform dashboard, scoped School Admin dashboard, school management, registration approvals, moderation center, and immutable audit logs.
- **Communities & Social Feed**: Dedicated school communities and a shared global community with posts, attachments, hashtags, deterministic reactions, paginated comments/replies, and reporting.
- **Collaboration**: Project Leader-gated projects, 4-column drag-and-drop Kanban boards, study groups, and Firebase Storage learning resource library with MIME/size validation.
- **Communication**: Real-time 1:1 and group messaging with student-controlled privacy settings, blocking, in-app notifications, and token-authenticated LiveKit voice/video meetings.
- **Productivity**: Monthly/Weekly/Daily/Upcoming calendar, scoped announcements, single-vote polls, and an extensible global search provider.

## Documentation
- [Setup Guide](SETUP.md)
- [Firebase Setup](FIREBASE_SETUP.md)
- [Super Admin Bootstrap](SUPER_ADMIN_SETUP.md)
- [Database Schema](DATABASE_SCHEMA.md)
- [Security Architecture](SECURITY.md)
- [LiveKit Setup](LIVEKIT_SETUP.md)
- [Vercel Deployment](DEPLOYMENT.md)
- [Testing Guide](TESTING.md)
- [Features Status](FEATURES_STATUS.md)
