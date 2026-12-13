import type { VercelRequest, VercelResponse } from '@vercel/node';
import { FieldValue } from 'firebase-admin/firestore';
import { z } from 'zod';
import {
  ApiError,
  createSystemNotification,
  getAdminServices,
  handleApiError,
  requireApprovedCaller,
  writeAuditLog,
} from './_lib/firebaseAdmin';

const createProjectSchema = z.object({
  title: z.string().trim().min(3).max(100),
  description: z.string().trim().min(10).max(2000),
  category: z.string().trim().min(2).max(50),
  subject: z.string().trim().min(2).max(50),
  visibility: z.enum(['private', 'school', 'global']),
  schoolId: z.string().optional(),
  requiredSkills: z.array(z.string()).optional(),
  deadline: z.string().optional(),
});

const memberActionSchema = z.object({
  projectId: z.string().min(1),
  userId: z.string().min(1),
});

async function requireProjectLeader(projectId: string, uid: string, isSuperAdmin: boolean) {
  const { db } = getAdminServices();
  const projectRef = db.collection('projects').doc(projectId);
  const snap = await projectRef.get();
  if (!snap.exists) throw new ApiError(404, 'Project not found.');
  if (!isSuperAdmin && snap.data()?.leaderId !== uid) {
    throw new ApiError(403, 'Only the project leader can manage this project.');
  }
  return { projectRef, project: snap.data()! };
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const caller = await requireApprovedCaller(req);
    const { action, ...payload } = req.body ?? {};
    const { db } = getAdminServices();

    if (action === 'createProject') {
      if (caller.role !== 'project_leader' && caller.role !== 'super_admin') {
        throw new ApiError(403, 'Project Leader privileges are required to create projects.');
      }
      const data = createProjectSchema.parse(payload);
      const userSnap = await db.collection('users').doc(caller.uid).get();
      const leaderName = userSnap.data()?.fullName ?? 'Project Leader';

      const projectRef = db.collection('projects').doc();
      const batch = db.batch();

      batch.set(projectRef, {
        title: data.title,
        description: data.description,
        category: data.category,
        subject: data.subject,
        visibility: data.visibility,
        schoolId: caller.role === 'super_admin' && data.schoolId ? data.schoolId : (caller.schoolId ?? null),
        leaderId: caller.uid,
        leaderName,
        requiredSkills: data.requiredSkills ?? [],
        deadline: data.deadline ? new Date(data.deadline) : null,
        status: 'active',
        memberCount: 1,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      batch.set(projectRef.collection('members').doc(caller.uid), {
        userId: caller.uid,
        fullName: leaderName,
        role: 'leader',
        status: 'active',
        joinedAt: FieldValue.serverTimestamp(),
      });
      await batch.commit();
      return res.json({ projectId: projectRef.id });
    }

    if (action === 'inviteProjectMember') {
      const { projectId, userId } = memberActionSchema.parse(payload);
      const { projectRef, project } = await requireProjectLeader(projectId, caller.uid, caller.role === 'super_admin');
      const targetUser = await db.collection('users').doc(userId).get();
      if (!targetUser.exists || targetUser.data()?.accountStatus !== 'approved') {
        throw new ApiError(400, 'Target user is not an approved student.');
      }
      await projectRef.collection('members').doc(userId).set({
        userId,
        fullName: targetUser.data()?.fullName ?? 'Student',
        photoURL: targetUser.data()?.photoURL ?? '',
        role: 'member',
        status: 'invited',
        joinedAt: FieldValue.serverTimestamp(),
      });
      await createSystemNotification({
        recipientId: userId,
        type: 'project_invitation',
        title: 'Project Invitation',
        body: `You were invited to join "${project.title}".`,
        targetType: 'project',
        targetId: projectId,
      });
      return res.json({ ok: true });
    }

    if (action === 'approveProjectJoinRequest') {
      const { projectId, userId } = memberActionSchema.parse(payload);
      const { projectRef, project } = await requireProjectLeader(projectId, caller.uid, caller.role === 'super_admin');
      await projectRef.collection('members').doc(userId).set(
        { status: 'active', joinedAt: FieldValue.serverTimestamp() },
        { merge: true }
      );
      await projectRef.update({ memberCount: FieldValue.increment(1), updatedAt: FieldValue.serverTimestamp() });
      await createSystemNotification({
        recipientId: userId,
        type: 'project_membership_approved',
        title: 'Project Request Approved',
        body: `You are now a member of "${project.title}".`,
        targetType: 'project',
        targetId: projectId,
      });
      return res.json({ ok: true });
    }

    if (action === 'removeProjectMember') {
      const { projectId, userId } = memberActionSchema.parse(payload);
      const { projectRef, project } = await requireProjectLeader(projectId, caller.uid, caller.role === 'super_admin');
      if (userId === project.leaderId) throw new ApiError(400, 'Cannot remove the project leader.');
      await projectRef.collection('members').doc(userId).delete();
      await projectRef.update({ memberCount: FieldValue.increment(-1), updatedAt: FieldValue.serverTimestamp() });
      await writeAuditLog({
        actorId: caller.uid,
        action: 'REMOVE_PROJECT_MEMBER',
        targetType: 'project',
        targetId: projectId,
        scope: 'global',
        metadata: { removedUserId: userId },
      });
      return res.json({ ok: true });
    }

    throw new ApiError(400, 'Unknown action.');
  } catch (err) {
    return handleApiError(res, err);
  }
}
