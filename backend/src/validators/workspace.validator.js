import { z } from 'zod';
import { ROLES } from '../constants/enums.js';
import { objectIdSchema } from './common.validator.js';

const slugRule = z
  .string()
  .trim()
  .toLowerCase()
  .regex(
    /^[a-z0-9-]{2,60}$/,
    'Slug must be 2-60 lowercase alphanumeric characters or hyphens'
  );

export const workspaceIdParamsSchema = z.object({
  workspaceId: objectIdSchema,
});

export const workspaceSlugParamsSchema = z.object({
  slug: slugRule,
});

export const memberIdParamsSchema = z.object({
  workspaceId: objectIdSchema,
  memberId: objectIdSchema,
});

export const createWorkspaceSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Workspace name must be at least 2 characters')
    .max(80, 'Workspace name must be at most 80 characters'),
  slug: slugRule.optional(),
  description: z
    .string()
    .trim()
    .max(500, 'Description must be at most 500 characters')
    .optional()
    .default(''),
});

export const workspaceSettingsSchema = z.object({
  requireTeamLeadReview: z.boolean().optional(),
  departments: z
    .array(z.string().trim().min(1).max(60))
    .max(25)
    .optional(),
});

export const updateWorkspaceSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, 'Workspace name must be at least 2 characters')
      .max(80, 'Workspace name must be at most 80 characters')
      .optional(),
    slug: slugRule.optional(),
    description: z
      .string()
      .trim()
      .max(500, 'Description must be at most 500 characters')
      .optional(),
    settings: workspaceSettingsSchema.optional(),
  })
  .refine(
    (data) =>
      data.name !== undefined ||
      data.slug !== undefined ||
      data.description !== undefined ||
      data.settings !== undefined,
    { message: 'At least one field must be provided' }
  );

export const deleteWorkspaceSchema = z.object({
  confirmSlug: z.string().trim().min(1, 'Please type the workspace slug to confirm'),
});

export const listMembersQuerySchema = z.object({
  role: z.enum(ROLES).optional(),
  department: z.string().trim().max(80).optional(),
  active: z.enum(['true', 'false']).optional(),
  q: z.string().trim().max(80).optional(),
  page: z.coerce.number().int().min(1).max(10000).optional(),
  limit: z.coerce.number().int().min(1).max(200).optional(),
  format: z.enum(['full', 'options']).optional().default('full'),
});

export const addMemberSchema = z.object({
  email: z.string().trim().email('Please provide a valid email').toLowerCase(),
  role: z.enum(ROLES).optional().default('EMPLOYEE'),
  department: z.string().trim().max(80).optional().default(''),
});

export const createEmployeeSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Name must be at least 2 characters')
    .max(80, 'Name must be at most 80 characters'),
  email: z.string().trim().email('Please provide a valid email').toLowerCase(),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(72, 'Password must be at most 72 characters')
    .regex(/[A-Za-z]/, 'Password must include at least one letter')
    .regex(/\d/, 'Password must include at least one number')
    .optional(),
  jobTitle: z.string().trim().max(80).optional().default(''),
  department: z.string().trim().max(80).optional().default(''),
  role: z.enum(ROLES).optional().default('EMPLOYEE'),
});

export const updateMemberRoleSchema = z.object({
  role: z.enum(ROLES),
});

export const updateEmployeeSchema = z
  .object({
    name: z.string().trim().min(2).max(80).optional(),
    jobTitle: z.string().trim().max(80).optional(),
    department: z.string().trim().max(80).optional(),
    role: z.enum(ROLES).optional(),
    isActive: z.boolean().optional(),
  })
  .refine(
    (data) =>
      data.name !== undefined ||
      data.jobTitle !== undefined ||
      data.department !== undefined ||
      data.role !== undefined ||
      data.isActive !== undefined,
    { message: 'At least one field must be provided' }
  );
