/**
 * One-time secure Super Admin bootstrap script.
 *
 * Run from a trusted administrative environment with GOOGLE_APPLICATION_CREDENTIALS
 * pointing to a Firebase Admin service account key:
 *
 *   cd functions
 *   GOOGLE_APPLICATION_CREDENTIALS=/path/to/serviceAccountKey.json \
 *   npx ts-node scripts/bootstrap-super-admin.ts <USER_UID>
 */
import * as admin from 'firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';

async function main() {
  const targetUid = process.argv[2];
  if (!targetUid) {
    console.error('Usage: npx ts-node scripts/bootstrap-super-admin.ts <USER_UID>');
    process.exit(1);
  }

  admin.initializeApp({
    credential: admin.credential.applicationDefault(),
  });

  const db = admin.firestore();
  const auth = admin.auth();

  // 1. Verify no Super Admin already exists
  const existing = await db.collection('users').where('role', '==', 'super_admin').limit(1).get();
  if (!existing.empty) {
    console.error('ABORT: A Super Admin already exists:', existing.docs[0].id);
    process.exit(1);
  }

  const bootstrapLock = await db.collection('platformSettings').doc('superAdminBootstrap').get();
  if (bootstrapLock.exists && bootstrapLock.data()?.completed === true) {
    console.error('ABORT: Super Admin bootstrap has already been completed.');
    process.exit(1);
  }

  // 2. Verify intended Firebase Auth user exists
  const userRecord = await auth.getUser(targetUid);
  console.log(`Bootstrapping Super Admin for ${userRecord.email ?? targetUid} (${targetUid})...`);

  // 3. Set custom claims
  await auth.setCustomUserClaims(targetUid, {
    role: 'super_admin',
    accountStatus: 'approved',
  });

  // 4. Create/update authoritative user record & bootstrap lock in a transaction
  await db.runTransaction(async (tx) => {
    const lockRef = db.collection('platformSettings').doc('superAdminBootstrap');
    const lockSnap = await tx.get(lockRef);
    if (lockSnap.exists && lockSnap.data()?.completed === true) {
      throw new Error('Bootstrap already completed.');
    }

    const userRef = db.collection('users').doc(targetUid);
    tx.set(
      userRef,
      {
        uid: targetUid,
        email: userRecord.email ?? '',
        fullName: userRecord.displayName || 'Super Admin',
        username: 'superadmin',
        role: 'super_admin',
        accountStatus: 'approved',
        emailVerified: userRecord.emailVerified,
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );

    tx.set(lockRef, {
      completed: true,
      superAdminUid: targetUid,
      completedAt: FieldValue.serverTimestamp(),
    });

    const auditRef = db.collection('auditLogs').doc();
    tx.set(auditRef, {
      actorId: targetUid,
      action: 'BOOTSTRAP_SUPER_ADMIN',
      targetType: 'user',
      targetId: targetUid,
      scope: 'global',
      metadata: { method: 'admin_sdk_cli' },
      createdAt: FieldValue.serverTimestamp(),
    });
  });

  console.log('SUCCESS: Super Admin established and locked against repeat execution.');
  process.exit(0);
}

main().catch((err) => {
  console.error('Bootstrap failed:', err);
  process.exit(1);
});
