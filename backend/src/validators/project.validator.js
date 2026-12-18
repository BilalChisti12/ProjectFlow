import { z } from 'zod';
import { PROJECT_STATUSES, TASK_PRIORITIES } from '../constants/enums.js';
import { objectIdSchema } from './common.validator.js';

const optionalNullableDate = z
  .union([z.string().trim().min(1), z.literal(''), z.null()])
  .optional()
  .transform((value, ctx) => {
    if (value === undefined) return undefined;
    if (value === null || value === '') return null;
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Invalid date format',
      });
      return z.NEVER;
    }
    return parsed;
  });

const optionalNullableId = z
  .union([objectIdSchema, z.literal(''), z.null()])
  .optional()
  .transform((v) => (v === undefined ? undefined : v || null));

export const projectIdParamsSchema = z.object({
  workspaceId: objectIdSchema,
  projectId: objectIdSchema,
});

export const listProjectsQuerySchema = z.object({
  status: z.enum(PROJECT_STATUSES).optional(),
  priority: z.enum(TASK_PRIORITIES).optional(),
  q: z.string().trim().max(80).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const createProjectSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, 'Project name must be at least 2 characters')
      .max(100, 'Project name must be at most 100 characters'),
    clientName: z
      .string()
      .trim()
      .max(120, 'Client name must be at most 120 characters')
      .optional()
      .default(''),
    key: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9]{2,6}$/, 'Project key must be 2-6 uppercase letters or digits'),
    description: z
      .string()
      .trim()
      .max(2000, 'Description must be at most 2000 characters')
      .optional()
      .default(''),
    objectives: z.array(z.string().trim().min(1).max(200)).max(20).optional().default([]),
    status: z.enum(PROJECT_STATUSES).optional().default('ACTIVE'),
    priority: z.enum(TASK_PRIORITIES).optional().default('MEDIUM'),
    managerId: optionalNullableId,
    teamIds: z.array(objectIdSchema).optional().default([]),
    teamLeadIds: z.array(objectIdSchema).optional().default([]),
    memberIds: z.array(objectIdSchema).optional().default([]),
    startDate: optionalNullableDate,
    endDate: optionalNullableDate,
    deadline: optionalNullableDate,
  })
  .refine(
    (data) => {
      const targetEnd = data.endDate ?? data.deadline;
      return !data.startDate || !targetEnd || targetEnd >= data.startDate;
    },
    {
      message: 'End date / deadline must be on or after start date',
      path: ['endDate'],
    }
  );

export const updateProjectSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, 'Project name must be at least 2 characters')
      .max(100, 'Project name must be at most 100 characters')
      .optional(),
    clientName: z
      .string()
      .trim()
      .max(120, 'Client name must be at most 120 characters')
      .optional(),
    description: z
      .string()
      .trim()
      .max(2000, 'Description must be at most 2000 characters')
      .optional(),
    objectives: z.array(z.string().trim().min(1).max(200)).max(20).optional(),
    status: z.enum(PROJECT_STATUSES).optional(),
    priority: z.enum(TASK_PRIORITIES).optional(),
    managerId: optionalNullableId,
    teamIds: z.array(objectIdSchema).optional(),
    teamLeadIds: z.array(objectIdSchema).optional(),
    memberIds: z.array(objectIdSchema).optional(),
    startDate: optionalNullableDate,
    endDate: optionalNullableDate,
    deadline: optionalNullableDate,
  })
  .refine(
    (data) =>
      data.name !== undefined ||
      data.clientName !== undefined ||
      data.description !== undefined ||
      data.objectives !== undefined ||
      data.status !== undefined ||
      data.priority !== undefined ||
      data.managerId !== undefined ||
      data.teamIds !== undefined ||
      data.teamLeadIds !== undefined ||
      data.memberIds !== undefined ||
      data.startDate !== undefined ||
      data.endDate !== undefined ||
      data.deadline !== undefined,
    { message: 'At least one field must be provided' }
  )
  .refine(
    (data) => {
      const targetEnd = data.endDate !== undefined ? data.endDate : data.deadline;
      return !data.startDate || !targetEnd || targetEnd >= data.startDate;
    },
    {
      message: 'End date / deadline must be on or after start date',
      path: ['endDate'],
    }
  );
