# One-Time Super Admin Bootstrap Procedure

StudyHub enforces **exactly one Super Admin** established through a secure server-side Admin SDK script. No public registration form, client-side code, or Firestore write can create a Super Admin.

## Steps
1. Create the intended Super Admin user in **Firebase Console -> Authentication -> Users** (or register normally and verify their email). Copy their **UID**.
2. Download a Firebase Admin SDK service account JSON key from **Firebase Console -> Project Settings -> Service Accounts** to a secure local path (never commit it).
3. Run the one-time bootstrap script:
   ```bash
   cd functions
   npm install
   GOOGLE_APPLICATION_CREDENTIALS=/secure/path/serviceAccountKey.json \
   npx ts-node scripts/bootstrap-super-admin.ts <USER_UID>
   ```
4. The script:
   - Verifies no `super_admin` exists and `platformSettings/superAdminBootstrap.completed` is not `true`.
   - Sets `{ role: 'super_admin', accountStatus: 'approved' }` custom claims on the Auth user.
   - Updates `users/{uid}`, locks `platformSettings/superAdminBootstrap`, and writes a `BOOTSTRAP_SUPER_ADMIN` entry in `auditLogs`.
5. Sign out and sign back in on the frontend so the new ID token claims take effect.

## Assigning School Admins
Once signed in as Super Admin, open **Super Admin -> Users & Roles** to assign or revoke `School Admin` privileges for any approved user.
