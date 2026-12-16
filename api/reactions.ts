import type { VercelRequest, VercelResponse } from '@vercel/node';
import { FieldValue } from 'firebase-admin/firestore';
import { z } from 'zod';
import {
  ApiError,
  getAdminServices,
  handleApiError,
  requireApprovedCaller,
} from './_lib/firebaseAdmin';

const REACTION_TYPES = [
  'like',
  'love',
  'helpful',
  'interesting',
  'celebrate',
  'clap',
  'fire',
  'curious',
] as const;

const reactionSchema = z.object({
  action: z.enum(['togglePostReaction', 'toggleCommentReaction']),
  postId: z.string().trim().min(1).max(128),
  commentId: z.string().trim().min(1).max(128).optional(),
  reactionType: z.enum(REACTION_TYPES),
});

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const caller = await requireApprovedCaller(req);
    const parsed = reactionSchema.parse(req.body ?? {});
    const { db } = getAdminServices();

    const userSnap = await db.collection('users').doc(caller.uid).get();
    const userData = userSnap.data() ?? {};
    const userName = String(userData.fullName || 'Student');
    const userPhotoURL = String(userData.photoURL || '');

    const postRef = db.collection('posts').doc(parsed.postId);

    if (parsed.action === 'togglePostReaction') {
      const result = await db.runTransaction(async (tx) => {
        const postSnap = await tx.get(postRef);
        if (!postSnap.exists) {
          throw new ApiError(404, 'Post not found.');
        }

        const postData = postSnap.data() ?? {};
        const reactionsCol = postRef.collection('reactions');
        const existingSnap = await tx.get(
          reactionsCol.where('userId', '==', caller.uid).limit(10)
        );

        const counts: Record<string, number> = {
          ...(postData.reactionCounts as Record<string, number> | undefined),
        };

        let removedSame = false;
        for (const docSnap of existingSnap.docs) {
          const prevType = String(docSnap.data()?.reactionType ?? '');
          tx.delete(docSnap.ref);
          if (prevType) {
            counts[prevType] = Math.max(0, Number(counts[prevType] ?? 0) - 1);
          }
          if (prevType === parsed.reactionType) {
            removedSame = true;
          }
        }

        let activeReaction: string | null = null;
        if (!removedSame) {
          const newRef = reactionsCol.doc(`${caller.uid}_${parsed.reactionType}`);
          tx.set(newRef, {
            userId: caller.uid,
            userName,
            userPhotoURL,
            reactionType: parsed.reactionType,
            createdAt: FieldValue.serverTimestamp(),
          });
          counts[parsed.reactionType] = Math.max(0, Number(counts[parsed.reactionType] ?? 0)) + 1;
          activeReaction = parsed.reactionType;
        }

        tx.update(postRef, {
          reactionCounts: counts,
          updatedAt: FieldValue.serverTimestamp(),
        });

        return {
          active: !removedSame,
          reactionType: activeReaction,
          reactionCounts: counts,
        };
      });

      return res.json(result);
    }

    if (!parsed.commentId) {
      throw new ApiError(400, 'commentId is required.');
    }

    const commentRef = postRef.collection('comments').doc(parsed.commentId);
    const result = await db.runTransaction(async (tx) => {
      const commentSnap = await tx.get(commentRef);
      if (!commentSnap.exists) {
        throw new ApiError(404, 'Comment not found.');
      }

      const commentData = commentSnap.data() ?? {};
      const reactionsCol = commentRef.collection('reactions');
      const existingSnap = await tx.get(
        reactionsCol.where('userId', '==', caller.uid).limit(10)
      );

      const counts: Record<string, number> = {
        ...(commentData.reactionCounts as Record<string, number> | undefined),
      };

      let removedSame = false;
      for (const docSnap of existingSnap.docs) {
        const prevType = String(docSnap.data()?.reactionType ?? '');
        tx.delete(docSnap.ref);
        if (prevType) {
          counts[prevType] = Math.max(0, Number(counts[prevType] ?? 0) - 1);
        }
        if (prevType === parsed.reactionType) {
          removedSame = true;
        }
      }

      let activeReaction: string | null = null;
      if (!removedSame) {
        const newRef = reactionsCol.doc(`${caller.uid}_${parsed.reactionType}`);
        tx.set(newRef, {
          userId: caller.uid,
          userName,
          userPhotoURL,
          reactionType: parsed.reactionType,
          createdAt: FieldValue.serverTimestamp(),
        });
        counts[parsed.reactionType] = Math.max(0, Number(counts[parsed.reactionType] ?? 0)) + 1;
        activeReaction = parsed.reactionType;
      }

      tx.update(commentRef, {
        reactionCounts: counts,
        updatedAt: FieldValue.serverTimestamp(),
      });

      return {
        active: !removedSame,
        reactionType: activeReaction,
        reactionCounts: counts,
      };
    });

    return res.json(result);
  } catch (err) {
    return handleApiError(res, err);
  }
}
