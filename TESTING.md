# Testing Guide

## 1. Unit & UI Tests (Vitest + Testing Library)
Run all unit and component tests:
```bash
npm test
```

Covered areas:
- `tests/unit/validation.test.ts`: Zod registration, login, post, project, and file upload validation schemas.
- `tests/unit/permissions.test.ts`: Role checks, school-scoped moderation, and student messaging privacy/blocking logic.
- `tests/unit/productivity.test.ts`: Project progress calculation and deadline overdue detection.
- `tests/unit/ui.test.tsx`: Theme toggle, EmptyState rendering, and Login form validation.

## 2. Firebase Emulator Security & Integration Tests
To run Firestore/Storage rules tests locally, install Java 17+ and start the Firebase Emulators:
```bash
npx firebase-tools emulators:start --only auth,firestore,storage,functions
```

Verify the following required security scenarios against the emulator:
1. Unauthenticated read/write rejection across all protected collections.
2. Pending/rejected/suspended user rejection on community posts, projects, and messaging.
3. Client-side role escalation rejection (`users/{uid}` update attempting to set `role: 'super_admin'`).
4. Cross-school School Admin rejection (`approveRegistration` or `reviewReport` for another `schoolId`).
5. Non-participant rejection on `conversations/{id}/messages`.
6. Non-leader rejection on `createProject` and unrelated project task modification.
7. Storage upload rejection for executables (`.exe`) and files > 20 MB.
