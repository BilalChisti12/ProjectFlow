import { z } from 'zod';
import {
  MILESTONE_STATUSES,
  PROJECT_STATUSES,
  ROLES,
  TASK_PRIORITIES,
  TASK_STATUSES,
} from '../constants/enums.js';

const passwordRule = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(72, 'Password must be at most 72 characters')
  .regex(/[A-Za-z]/, 'Password must include at least one letter')
  .regex(/\d/, 'Password must include at least one number');

export const loginSchema = z.object({
  email: z.string().trim().email('Enter a valid email address'),
  password: z.string().min(1, 'Password is required'),
});

export const setupSchema = z.object({
  workspaceName: z
    .string()
    .trim()
    .min(2, 'Workspace name must be at least 2 characters')
    .max(80, 'Workspace name must be at most 80 characters'),
  name: z
    .string()
    .trim()
    .min(2, 'Name must be at least 2 characters')
    .max(80, 'Name must be at most 80 characters'),
  email: z.string().trim().email('Enter a valid email address'),
  password: passwordRule,
  setupToken: z.string().trim().optional(),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email('Enter a valid email address'),
});

export const resetPasswordSchema = z
  .object({
    token: z.string().trim().min(16, 'Invalid or missing reset token'),
    newPassword: passwordRule,
    confirmPassword: z.string().min(1, 'Please confirm your new password'),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

export const createWorkspaceSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Workspace name must be at least 2 characters')
    .max(80, 'Workspace name must be at most 80 characters'),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .refine(
      (val) => val === '' || /^[a-z0-9-]{2,60}$/.test(val),
      'Slug must be 2-60 lowercase letters, numbers, or hyphens'
    )
    .optional(),
  description: z.string().trim().max(500, 'Max 500 characters').optional(),
});

export const projectSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, 'Project name must be at least 2 characters')
      .max(100, 'Project name must be at most 100 characters'),
    clientName: z.string().trim().max(120, 'Max 120 characters').optional(),
    key: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9]{2,6}$/, 'Key must be 2-6 uppercase letters or digits'),
    description: z.string().trim().max(2000, 'Max 2000 characters').optional(),
    status: z.enum(PROJECT_STATUSES).optional(),
    priority: z.enum(TASK_PRIORITIES).optional(),
    startDate: z.string().optional(),
    endDate: z.string().optional(),
    deadline: z.string().optional(),
  })
  .refine(
    (data) => {
      const targetEnd = data.endDate || data.deadline;
      return !data.startDate || !targetEnd || targetEnd >= data.startDate;
    },
    { message: 'End date must be on or after start date', path: ['endDate'] }
  );

export const taskSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(2, 'Title must be at least 2 characters')
      .max(160, 'Title must be at most 160 characters'),
    description: z.string().trim().max(5000, 'Max 5000 characters').optional(),
    status: z.enum(TASK_STATUSES),
    priority: z.enum(TASK_PRIORITIES),
    assigneeId: z.string().optional(),
    teamId: z.string().optional(),
    dueDate: z.string().optional(),
    startDate: z.string().optional(),
    progress: z.coerce.number().int().min(0).max(100).optional(),
  })
  .refine((data) => !data.startDate || !data.dueDate || data.dueDate >= data.startDate, {
    message: 'Due date must be on or after start date',
    path: ['dueDate'],
  });

export const commentSchema = z.object({
  body: z
    .string()
    .trim()
    .min(1, 'Comment cannot be empty')
    .max(2000, 'Comment must be at most 2000 characters'),
});

export const createEmployeeSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(80),
  email: z.string().trim().email('Enter a valid email address'),
  jobTitle: z.string().trim().max(80).optional(),
  department: z.string().trim().max(80).optional(),
  role: z.enum(ROLES).optional().default('EMPLOYEE'),
});

export const teamSchema = z.object({
  name: z.string().trim().min(2, 'Team name must be at least 2 characters').max(80),
  description: z.string().trim().max(500).optional(),
  department: z.string().trim().max(80).optional(),
  leadId: z.string().optional(),
});

export const milestoneSchema = z.object({
  title: z.string().trim().min(2, 'Title must be at least 2 characters').max(120),
  description: z.string().trim().max(1000).optional(),
  dueDate: z.string().min(1, 'Due date is required'),
  status: z.enum(MILESTONE_STATUSES).optional(),
});

export const announcementSchema = z.object({
  title: z.string().trim().min(2, 'Title must be at least 2 characters').max(120),
  body: z.string().trim().min(1, 'Message is required').max(3000),
});

export const resourceRequestSchema = z.object({
  title: z.string().trim().min(2, 'Title is required').max(140),
  description: z.string().trim().min(2, 'Description is required').max(1500),
});

export const profileSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Name must be at least 2 characters')
    .max(80, 'Name must be at most 80 characters'),
  jobTitle: z.string().trim().max(80, 'Max 80 characters').optional(),
  department: z.string().trim().max(80, 'Max 80 characters').optional(),
  avatarColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/, 'Choose a valid color'),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: passwordRule,
});

export function zodErrorsToFieldMap(zodError) {
  const map = {};
  for (const issue of zodError.issues || []) {
    const key = issue.path?.[0];
    if (key && !map[key]) {
      map[key] = issue.message;
    }
  }
  return map;
}
