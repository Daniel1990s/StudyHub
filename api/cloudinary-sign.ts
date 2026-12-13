import { createHash } from 'crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { z } from 'zod';
import { ApiError, handleApiError, requireApprovedCaller } from './_lib/firebaseAdmin';

const signSchema = z.object({
  folder: z.string().trim().min(1).max(100),
});

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    await requireApprovedCaller(req);
    const { folder } = signSchema.parse(req.body ?? {});

    const cloudName = process.env.CLOUDINARY_CLOUD_NAME || process.env.VITE_CLOUDINARY_CLOUD_NAME;
    const apiKey = process.env.CLOUDINARY_API_KEY;
    const apiSecret = process.env.CLOUDINARY_API_SECRET;

    if (!cloudName || !apiKey || !apiSecret) {
      throw new ApiError(
        503,
        'Cloudinary signed upload is not configured. Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET in Vercel, or use VITE_CLOUDINARY_UPLOAD_PRESET.'
      );
    }

    const timestamp = Math.floor(Date.now() / 1000);
    const safeFolder = `studyhub/${folder.replace(/[^a-zA-Z0-9/_-]/g, '_')}`;
    const toSign = `folder=${safeFolder}&timestamp=${timestamp}${apiSecret}`;
    const signature = createHash('sha1').update(toSign).digest('hex');

    return res.json({
      cloudName,
      apiKey,
      timestamp,
      folder: safeFolder,
      signature,
    });
  } catch (err) {
    return handleApiError(res, err);
  }
}
