import { z } from 'zod';
import { env } from '../config/env.js';

const passwordRule = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(72, 'Password must be at most 72 characters')
  .regex(/[A-Za-z]/, 'Password must include at least one letter')
  .regex(/\d/, 'Password must include at least one number');

export const loginSchema = z.object({
  email: z.string().trim().email('Please provide a valid email').toLowerCase(),
  password: z
    .string()
    .min(1, 'Password is required')
    .max(72, 'Password must be at most 72 characters'),
});

const notificationPreferencesSchema = z.object({
  taskAssigned: z.boolean().optional(),
  taskReviewed: z.boolean().optional(),
  deadlineReminder: z.boolean().optional(),
  comments: z.boolean().optional(),
  announcements: z.boolean().optional(),
});

export const updateMeSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, 'Name must be at least 2 characters')
      .max(80, 'Name must be at most 80 characters')
      .optional(),
    jobTitle: z
      .string()
      .trim()
      .max(80, 'Job title must be at most 80 characters')
      .optional(),
    department: z
      .string()
      .trim()
      .max(80, 'Department must be at most 80 characters')
      .optional(),
    avatarColor: z
      .string()
      .trim()
      .regex(/^#[0-9A-Fa-f]{6}$/, 'Avatar color must be a valid hex color')
      .optional(),
    notificationPreferences: notificationPreferencesSchema.optional(),
  })
  .refine(
    (data) =>
      data.name !== undefined ||
      data.jobTitle !== undefined ||
      data.department !== undefined ||
      data.avatarColor !== undefined ||
      data.notificationPreferences !== undefined,
    { message: 'At least one field must be provided' }
  );

export const changePasswordSchema = z.object({
  currentPassword: z
    .string()
    .min(1, 'Current password is required')
    .max(72, 'Current password must be at most 72 characters'),
  newPassword: passwordRule,
});

export const bootstrapSchema = z.object({
  setupToken: z.string().trim().min(1).max(256).optional(),
  name: z
    .string()
    .trim()
    .min(2, 'Name must be at least 2 characters')
    .max(80, 'Name must be at most 80 characters'),
  email: z.string().trim().email('Please provide a valid email').toLowerCase(),
  password: passwordRule,
  workspaceName: z
    .string()
    .trim()
    .min(2, 'Workspace name must be at least 2 characters')
    .max(80, 'Workspace name must be at most 80 characters')
    .default(env.DEFAULT_WORKSPACE_NAME),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email('Please provide a valid email').toLowerCase(),
});

export const resetPasswordSchema = z.object({
  token: z
    .string()
    .trim()
    .min(16, 'Invalid password reset token')
    .max(256, 'Invalid password reset token'),
  newPassword: passwordRule,
});
