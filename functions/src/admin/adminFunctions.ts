import { FieldValue } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { z } from 'zod';
import { db, requireSuperAdmin } from '../shared/auth';
import { writeAuditLog } from '../shared/audit';

const schoolInputSchema = z.object({
  name: z.string().trim().min(3).max(120),
  slug: z.string().trim().min(2).max(60).regex(/^[a-z0-9-]+$/),
  location: z.string().trim().max(100).optional(),
  description: z.string().trim().max(500).optional(),
  logoURL: z.string().url().optional().or(z.literal('')),
});

const updateSchoolSchema = schoolInputSchema.partial().extend({
  schoolId: z.string().min(1),
  status: z.enum(['active', 'inactive']).optional(),
});

const settingsSchema = z.object({
  platformName: z.string().trim().min(2).max(60),
  registrationEnabled: z.boolean(),
  maintenanceMode: z.boolean(),
  featureFlags: z.object({
    globalCommunity: z.boolean(),
    liveKitMeetings: z.boolean(),
    polls: z.boolean(),
    studyGroups: z.boolean(),
  }),
});

export const createSchool = onCall(async (request) => {
  const caller = await requireSuperAdmin(request);
  const data = schoolInputSchema.parse(request.data);

  const existing = await db.collection('schools').where('slug', '==', data.slug).limit(1).get();
  if (!existing.empty) {
    throw new HttpsError('already-exists', 'A school with this slug already exists.');
  }

  const ref = await db.collection('schools').add({
    ...data,
    status: 'active',
    studentCount: 0,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });

  await writeAuditLog({
    actorId: caller.uid,
    action: 'CREATE_SCHOOL',
    targetType: 'school',
    targetId: ref.id,
    scope: 'global',
    metadata: { name: data.name, slug: data.slug },
  });

  return { schoolId: ref.id };
});

export const updateSchool = onCall(async (request) => {
  const caller = await requireSuperAdmin(request);
  const { schoolId, ...updates } = updateSchoolSchema.parse(request.data);

  const ref = db.collection('schools').doc(schoolId);
  const snap = await ref.get();
  if (!snap.exists) {
    throw new HttpsError('not-found', 'School not found.');
  }

  await ref.update({
    ...updates,
    updatedAt: FieldValue.serverTimestamp(),
  });

  await writeAuditLog({
    actorId: caller.uid,
    action: 'UPDATE_SCHOOL',
    targetType: 'school',
    targetId: schoolId,
    scope: 'global',
    metadata: updates,
  });

  return { ok: true };
});

export const updatePlatformSettings = onCall(async (request) => {
  const caller = await requireSuperAdmin(request);
  const settings = settingsSchema.parse(request.data);

  await db.collection('platformSettings').doc('global').set(
    {
      ...settings,
      updatedAt: FieldValue.serverTimestamp(),
    },
    { merge: true }
  );

  await writeAuditLog({
    actorId: caller.uid,
    action: 'UPDATE_PLATFORM_SETTINGS',
    targetType: 'platformSettings',
    targetId: 'global',
    scope: 'global',
    metadata: settings,
  });

  return { ok: true };
});
