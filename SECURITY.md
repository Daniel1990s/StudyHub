# Security Architecture

## Authorization Model
- **Authoritative Roles**: Stored in Firebase Authentication Custom Claims (`role`, `schoolId`, `accountStatus`) and mirrored in `users/{uid}`.
- **No Client-Side Privilege Escalation**: Firestore rules (`firebase/firestore.rules`) block any client write to `role`, `accountStatus`, `emailVerified`, `auditLogs`, `platformSettings`, or `schools`.
- **Approval Gate**: Unauthenticated, unverified, `pending`, `rejected`, and `suspended` users are denied access to all community collections in both Route Guards and Firestore Security Rules.
- **School Scope Enforcement**: School Admins can only review registrations, manage Project Leaders, and moderate reports within their assigned `schoolId` (enforced inside Cloud Functions and Firestore rules).
- **Private Messaging**: Only `participantIds` of a conversation can read or write messages. `senderId` is validated against `request.auth.uid`.
- **Storage Security** (`firebase/storage.rules`): Enforces authentication, approval status, ownership path matching, 20 MB resource limits, and strict MIME allowlists (rejecting executables).
- **LiveKit Secrets**: `LIVEKIT_API_KEY` and `LIVEKIT_API_SECRET` are stored exclusively in Firebase Secret Manager and used only inside the `generateLiveKitToken` Cloud Function.
