import type { VercelRequest, VercelResponse } from '@vercel/node';
import { FieldValue } from 'firebase-admin/firestore';
import { z } from 'zod';
import {
  ApiError,
  getAdminServices,
  handleApiError,
  requireAdminForDepartment,
  requireAdminForSchool,
  requireApprovedCaller,
  requireSuperAdmin,
  writeAuditLog,
} from './_lib/firebaseAdmin';

const schoolInputSchema = z.object({
  name: z.string().trim().min(3).max(120),
  slug: z.string().trim().min(2).max(60).regex(/^[a-z0-9-]+$/),
  location: z.string().trim().max(100).optional(),
  description: z.string().trim().max(500).optional(),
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

const reviewReportSchema = z.object({
  reportId: z.string().min(1),
  action: z.enum(['dismiss', 'remove_content', 'restrict_content']),
  note: z.string().max(500).optional(),
});

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const { action, ...payload } = req.body ?? {};
    const { db } = getAdminServices();

    if (action === 'createSchool') {
      const caller = await requireSuperAdmin(req);
      const data = schoolInputSchema.parse(payload);
      const existing = await db.collection('schools').where('slug', '==', data.slug).limit(1).get();
      if (!existing.empty) throw new ApiError(409, 'A school with this slug already exists.');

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
      return res.json({ schoolId: ref.id });
    }

    if (action === 'updateSchool') {
      const caller = await requireSuperAdmin(req);
      const { schoolId, ...updates } = updateSchoolSchema.parse(payload);
      const ref = db.collection('schools').doc(schoolId);
      const snap = await ref.get();
      if (!snap.exists) throw new ApiError(404, 'School not found.');

      await ref.update({ ...updates, updatedAt: FieldValue.serverTimestamp() });
      await writeAuditLog({
        actorId: caller.uid,
        action: 'UPDATE_SCHOOL',
        targetType: 'school',
        targetId: schoolId,
        scope: 'global',
        metadata: updates,
      });
      return res.json({ ok: true });
    }

    if (action === 'updatePlatformSettings') {
      const caller = await requireSuperAdmin(req);
      const settings = settingsSchema.parse(payload);
      await db
        .collection('platformSettings')
        .doc('global')
        .set({ ...settings, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
      await writeAuditLog({
        actorId: caller.uid,
        action: 'UPDATE_PLATFORM_SETTINGS',
        targetType: 'platformSettings',
        targetId: 'global',
        scope: 'global',
        metadata: settings,
      });
      return res.json({ ok: true });
    }

    if (action === 'reviewReport') {
      const { reportId, reportAction, note } = z
        .object({
          reportId: z.string().min(1),
          reportAction: reviewReportSchema.shape.action,
          note: z.string().max(500).optional(),
        })
        .parse(payload);

      const reportRef = db.collection('reports').doc(reportId);
      const reportSnap = await reportRef.get();
      if (!reportSnap.exists) throw new ApiError(404, 'Report not found.');
      const report = reportSnap.data()!;

      const caller = report.schoolId
        ? report.department
          ? await requireAdminForDepartment(req, String(report.schoolId), String(report.department))
          : await requireAdminForSchool(req, String(report.schoolId))
        : await requireApprovedCaller(req);
      if (caller.role !== 'super_admin' && caller.role !== 'school_admin' && caller.role !== 'department_admin') {
        throw new ApiError(403, 'Moderator privileges required.');
      }

      if (reportAction === 'remove_content' || reportAction === 'restrict_content') {
        const modStatus = reportAction === 'remove_content' ? 'removed' : 'restricted';
        if (report.targetType === 'post') {
          await db.collection('posts').doc(report.targetId).set({ moderationStatus: modStatus }, { merge: true });
        } else if (report.targetType === 'resource') {
          await db.collection('resources').doc(report.targetId).set({ moderationStatus: modStatus }, { merge: true });
        }
      }

      await reportRef.update({
        status: reportAction === 'dismiss' ? 'dismissed' : 'resolved',
        reviewedBy: caller.uid,
        reviewedAt: FieldValue.serverTimestamp(),
        moderationNote: note ?? '',
      });
      await writeAuditLog({
        actorId: caller.uid,
        action: `REPORT_${reportAction.toUpperCase()}`,
        targetType: report.targetType,
        targetId: report.targetId,
        scope: report.schoolId ? 'school' : 'global',
        schoolId: report.schoolId,
        metadata: { reportId, note: note ?? '' },
      });
      return res.json({ ok: true });
    }

    if (action === 'updateSchoolDepartments') {
      const parsed = z
        .object({
          schoolId: z.string().optional(),
          departments: z.array(z.string().trim().min(1).max(80)).min(1).max(100),
        })
        .parse(payload);
      const caller = await requireApprovedCaller(req);
      if (caller.role !== 'super_admin' && caller.role !== 'school_admin') {
        throw new ApiError(403, 'Only Super Admins or University Admins can manage departments.');
      }
      const targetSchoolId = caller.role === 'school_admin' ? caller.schoolId : parsed.schoolId;
      if (!targetSchoolId) {
        throw new ApiError(400, 'University ID is required.');
      }
      const cleanDepartments = Array.from(new Set(parsed.departments.map((d) => d.trim()).filter(Boolean)));
      await db.collection('schools').doc(targetSchoolId).update({
        departments: cleanDepartments,
        updatedAt: FieldValue.serverTimestamp(),
      });
      await writeAuditLog({
        actorId: caller.uid,
        action: 'UPDATE_SCHOOL_DEPARTMENTS',
        targetType: 'school',
        targetId: targetSchoolId,
        scope: caller.role === 'super_admin' ? 'global' : 'school',
        schoolId: targetSchoolId,
        metadata: { count: cleanDepartments.length },
      });
      return res.json({ departments: cleanDepartments });
    }

    throw new ApiError(400, 'Unknown action.');
  } catch (err) {
    return handleApiError(res, err);
  }
}
