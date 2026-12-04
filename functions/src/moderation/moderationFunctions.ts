import { FieldValue } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { z } from 'zod';
import { db, requireAdminForSchool, requireApprovedCaller } from '../shared/auth';
import { writeAuditLog } from '../shared/audit';

const reviewReportSchema = z.object({
  reportId: z.string().min(1),
  action: z.enum(['dismiss', 'remove_content', 'restrict_content']),
  note: z.string().max(500).optional(),
});

export const reviewReport = onCall(async (request) => {
  const { reportId, action, note } = reviewReportSchema.parse(request.data);
  const reportRef = db.collection('reports').doc(reportId);
  const reportSnap = await reportRef.get();
  if (!reportSnap.exists) {
    throw new HttpsError('not-found', 'Report not found.');
  }
  const report = reportSnap.data()!;

  const caller = report.schoolId
    ? await requireAdminForSchool(request, report.schoolId)
    : await requireApprovedCaller(request);

  if (caller.role !== 'super_admin' && caller.role !== 'school_admin') {
    throw new HttpsError('permission-denied', 'Moderator privileges required.');
  }

  if (action === 'remove_content' || action === 'restrict_content') {
    const modStatus = action === 'remove_content' ? 'removed' : 'restricted';
    if (report.targetType === 'post') {
      await db.collection('posts').doc(report.targetId).set({ moderationStatus: modStatus }, { merge: true });
    } else if (report.targetType === 'resource') {
      await db.collection('resources').doc(report.targetId).set({ moderationStatus: modStatus }, { merge: true });
    }
  }

  await reportRef.update({
    status: action === 'dismiss' ? 'dismissed' : 'resolved',
    reviewedBy: caller.uid,
    reviewedAt: FieldValue.serverTimestamp(),
    moderationNote: note ?? '',
  });

  await writeAuditLog({
    actorId: caller.uid,
    action: `REPORT_${action.toUpperCase()}`,
    targetType: report.targetType,
    targetId: report.targetId,
    scope: report.schoolId ? 'school' : 'global',
    schoolId: report.schoolId,
    metadata: { reportId, note: note ?? '' },
  });

  return { ok: true };
});
