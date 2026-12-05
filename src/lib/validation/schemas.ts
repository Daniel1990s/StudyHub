import { z } from 'zod';

export const loginSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address.'),
  password: z.string().min(6, 'Password must be at least 6 characters.'),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address.'),
});

export const registerSchema = z
  .object({
    fullName: z.string().trim().min(2, 'Full name must be at least 2 characters.').max(80, 'Name is too long.'),
    email: z.string().trim().email('Please enter a valid email address.'),
    password: z
      .string()
      .min(8, 'Password must be at least 8 characters.')
      .regex(/[A-Z]/, 'Include at least one uppercase letter.')
      .regex(/[a-z]/, 'Include at least one lowercase letter.')
      .regex(/[0-9]/, 'Include at least one number.'),
    confirmPassword: z.string(),
    schoolId: z.string().min(1, 'Please select your university.'),
    grade: z.string().trim().min(1, 'Please select your batch / year.').max(40),
    department: z.string().trim().min(1, 'Please select your department.').max(60),
    section: z.string().trim().max(40).optional().or(z.literal('')),
    bio: z.string().trim().max(300, 'Introduction must be 300 characters or less.').optional().or(z.literal('')),
    interests: z.string().trim().max(200).optional().or(z.literal('')),
    acceptTerms: z.boolean().refine((val) => val === true, {
      message: 'You must agree to the Terms of Service and Privacy Policy.',
    }),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match.',
    path: ['confirmPassword'],
  });

export const postSchema = z.object({
  type: z.enum([
    'general',
    'question',
    'idea',
    'academic_discussion',
    'project_update',
    'announcement',
    'poll',
  ]),
  title: z.string().trim().max(140).optional().or(z.literal('')),
  content: z.string().trim().min(1, 'Post content cannot be empty.').max(4000, 'Post is too long (max 4000 chars).'),
  visibility: z.enum(['global', 'school', 'project', 'study_group']),
  hashtags: z.string().trim().max(200).optional().or(z.literal('')),
});

export const commentSchema = z.object({
  content: z.string().trim().min(1, 'Comment cannot be empty.').max(1500, 'Comment is too long.'),
});

export const projectSchema = z.object({
  title: z.string().trim().min(3, 'Project title must be at least 3 characters.').max(100),
  description: z.string().trim().min(10, 'Please describe the project (min 10 characters).').max(2000),
  category: z.string().trim().min(2, 'Category is required.').max(50),
  subject: z.string().trim().min(2, 'Subject is required.').max(50),
  visibility: z.enum(['private', 'school', 'global']),
  requiredSkills: z.string().trim().max(200).optional().or(z.literal('')),
  deadline: z.string().optional().or(z.literal('')),
});

export const taskSchema = z.object({
  title: z.string().trim().min(2, 'Task title is required.').max(120),
  description: z.string().trim().max(1500).optional().or(z.literal('')),
  priority: z.enum(['low', 'medium', 'high', 'urgent']),
  status: z.enum(['todo', 'in_progress', 'in_review', 'completed']),
  assigneeId: z.string().optional().or(z.literal('')),
  dueDate: z.string().optional().or(z.literal('')),
});

export const studyGroupSchema = z.object({
  name: z.string().trim().min(3, 'Group name must be at least 3 characters.').max(80),
  description: z.string().trim().min(10, 'Description must be at least 10 characters.').max(1000),
  subject: z.string().trim().min(2, 'Subject is required.').max(50),
  category: z.string().trim().max(50).optional().or(z.literal('')),
  visibility: z.enum(['public', 'private']),
});

export const resourceSchema = z.object({
  title: z.string().trim().min(3, 'Title must be at least 3 characters.').max(120),
  description: z.string().trim().min(5, 'Description must be at least 5 characters.').max(1000),
  subject: z.string().trim().min(2, 'Subject is required.').max(60),
  grade: z.string().trim().max(40).optional().or(z.literal('')),
  topic: z.string().trim().max(60).optional().or(z.literal('')),
  visibility: z.enum(['global', 'school', 'project', 'study_group']),
});

export const schoolSchema = z.object({
  name: z.string().trim().min(3, 'School name must be at least 3 characters.').max(120),
  slug: z
    .string()
    .trim()
    .min(2)
    .max(60)
    .regex(/^[a-z0-9-]+$/, 'Slug may only contain lowercase letters, numbers, and hyphens.'),
  location: z.string().trim().max(100).optional().or(z.literal('')),
  description: z.string().trim().max(500).optional().or(z.literal('')),
});

export const announcementSchema = z.object({
  title: z.string().trim().min(3, 'Title is required.').max(140),
  content: z.string().trim().min(10, 'Announcement body must be at least 10 characters.').max(3000),
  scope: z.enum(['global', 'school', 'project', 'study_group']),
  priority: z.enum(['normal', 'important', 'urgent']),
  expiresAt: z.string().optional().or(z.literal('')),
});

export const meetingSchema = z.object({
  title: z.string().trim().min(3, 'Meeting title is required.').max(100),
  description: z.string().trim().max(500).optional().or(z.literal('')),
  scheduledAt: z.string().min(1, 'Please select a date and time.'),
  duration: z.coerce.number().min(10).max(240),
});

export const reportSchema = z.object({
  reason: z.string().trim().min(3, 'Please select or enter a reason.').max(100),
  description: z.string().trim().max(1000).optional().or(z.literal('')),
});

export const ALLOWED_RESOURCE_EXTENSIONS = [
  'pdf',
  'docx',
  'pptx',
  'xlsx',
  'txt',
  'png',
  'jpg',
  'jpeg',
  'webp',
] as const;

export const ALLOWED_RESOURCE_MIME_TYPES = new Set([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/plain',
  'image/png',
  'image/jpeg',
  'image/webp',
]);

export const MAX_RESOURCE_FILE_SIZE = 20 * 1024 * 1024; // 20 MB

export function validateResourceFile(file: File): { valid: boolean; error?: string } {
  if (file.size > MAX_RESOURCE_FILE_SIZE) {
    return { valid: false, error: 'File size exceeds the 20 MB limit.' };
  }
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (!ALLOWED_RESOURCE_EXTENSIONS.includes(ext as (typeof ALLOWED_RESOURCE_EXTENSIONS)[number])) {
    return {
      valid: false,
      error: `Unsupported file extension (.${ext}). Allowed: ${ALLOWED_RESOURCE_EXTENSIONS.join(', ')}`,
    };
  }
  if (file.type && !ALLOWED_RESOURCE_MIME_TYPES.has(file.type)) {
    return { valid: false, error: `Unsupported file MIME type (${file.type}).` };
  }
  return { valid: true };
}
