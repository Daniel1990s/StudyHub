import { callApi } from '@/lib/api/client';

export interface UploadedFileResult {
  url: string;
  storagePath: string;
}

interface CloudinaryUploadResponse {
  secure_url?: string;
  public_id?: string;
  error?: { message?: string };
}

export async function uploadFileToStorage(file: File, folder: string): Promise<UploadedFileResult> {
  const cloudName = import.meta.env.VITE_CLOUDINARY_CLOUD_NAME as string | undefined;
  const uploadPreset = import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET as string | undefined;

  if (!cloudName || cloudName.startsWith('your_')) {
    throw new Error(
      'File uploads are not configured yet. Add VITE_CLOUDINARY_CLOUD_NAME and VITE_CLOUDINARY_UPLOAD_PRESET in Vercel.'
    );
  }

  const formData = new FormData();
  formData.append('file', file);

  if (uploadPreset && !uploadPreset.startsWith('your_')) {
    formData.append('upload_preset', uploadPreset);
    formData.append('folder', `studyhub/${folder}`);
  } else {
    const signed = await callApi<{
      apiKey: string;
      timestamp: number;
      folder: string;
      signature: string;
    }>('/api/cloudinary-sign', { folder });
    formData.append('api_key', signed.apiKey);
    formData.append('timestamp', String(signed.timestamp));
    formData.append('folder', signed.folder);
    formData.append('signature', signed.signature);
  }

  const response = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/auto/upload`, {
    method: 'POST',
    body: formData,
  });

  const data = (await response.json().catch(() => ({}))) as CloudinaryUploadResponse;
  if (!response.ok || !data.secure_url) {
    throw new Error(data.error?.message || 'File upload failed. Please try again.');
  }

  return {
    url: data.secure_url,
    storagePath: data.secure_url,
  };
}
