import { FieldValue } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { z } from 'zod';
import { db, requireApprovedCaller } from '../shared/auth';
import { createSystemNotification, writeAuditLog } from '../shared/audit';

const createProjectSchema = z.object({
  title: z.string().trim().min(3).max(100),
  description: z.string().trim().min(10).max(2000),
  category: z.string().trim().min(2).max(50),
  subject: z.string().trim().min(2).max(50),
  visibility: z.enum(['private', 'school', 'global']),
  requiredSkills: z.array(z.string()).optional(),
  deadline: z.string().optional(),
});

const memberActionSchema = z.object({
  projectId: z.string().min(1),
  userId: z.string().min(1),
});

export const createProject = onCall(async (request) => {
  const caller = await requireApprovedCaller(request);
  if (caller.role !== 'project_leader' && caller.role !== 'super_admin') {
    throw new HttpsError('permission-denied', 'Project Leader privileges are required to create projects.');
  }

  const data = createProjectSchema.parse(request.data);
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
    schoolId: caller.schoolId ?? null,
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
  return { projectId: projectRef.id };
});

async function requireProjectLeader(projectId: string, uid: string, isSuperAdmin: boolean) {
  const projectRef = db.collection('projects').doc(projectId);
  const snap = await projectRef.get();
  if (!snap.exists) throw new HttpsError('not-found', 'Project not found.');
  if (!isSuperAdmin && snap.data()?.leaderId !== uid) {
    throw new HttpsError('permission-denied', 'Only the project leader can manage this project.');
  }
  return { projectRef, project: snap.data()! };
}

export const inviteProjectMember = onCall(async (request) => {
  const caller = await requireApprovedCaller(request);
  const { projectId, userId } = memberActionSchema.parse(request.data);
  const { projectRef, project } = await requireProjectLeader(projectId, caller.uid, caller.role === 'super_admin');

  const targetUser = await db.collection('users').doc(userId).get();
  if (!targetUser.exists || targetUser.data()?.accountStatus !== 'approved') {
    throw new HttpsError('failed-precondition', 'Target user is not an approved student.');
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

  return { ok: true };
});

export const approveProjectJoinRequest = onCall(async (request) => {
  const caller = await requireApprovedCaller(request);
  const { projectId, userId } = memberActionSchema.parse(request.data);
  const { projectRef, project } = await requireProjectLeader(projectId, caller.uid, caller.role === 'super_admin');

  await projectRef.collection('members').doc(userId).set(
    {
      status: 'active',
      joinedAt: FieldValue.serverTimestamp(),
    },
    { merge: true }
  );

  await projectRef.update({
    memberCount: FieldValue.increment(1),
    updatedAt: FieldValue.serverTimestamp(),
  });

  await createSystemNotification({
    recipientId: userId,
    type: 'project_membership_approved',
    title: 'Project Request Approved',
    body: `You are now a member of "${project.title}".`,
    targetType: 'project',
    targetId: projectId,
  });

  return { ok: true };
});

export const removeProjectMember = onCall(async (request) => {
  const caller = await requireApprovedCaller(request);
  const { projectId, userId } = memberActionSchema.parse(request.data);
  const { projectRef, project } = await requireProjectLeader(projectId, caller.uid, caller.role === 'super_admin');

  if (userId === project.leaderId) {
    throw new HttpsError('failed-precondition', 'Cannot remove the project leader.');
  }

  await projectRef.collection('members').doc(userId).delete();
  await projectRef.update({
    memberCount: FieldValue.increment(-1),
    updatedAt: FieldValue.serverTimestamp(),
  });

  await writeAuditLog({
    actorId: caller.uid,
    action: 'REMOVE_PROJECT_MEMBER',
    targetType: 'project',
    targetId: projectId,
    scope: 'global',
    metadata: { removedUserId: userId },
  });

  return { ok: true };
});
