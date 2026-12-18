import { z } from 'zod';
import { TASK_PRIORITIES, TASK_STATUSES } from '../constants/enums.js';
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
  .transform((value) => {
    if (value === undefined) return undefined;
    if (value === null || value === '') return null;
    return value;
  });

export const projectTasksParamsSchema = z.object({
  workspaceId: objectIdSchema,
  projectId: objectIdSchema,
});

export const taskIdParamsSchema = z.object({
  workspaceId: objectIdSchema,
  taskId: objectIdSchema,
});

export const listTasksQuerySchema = z.object({
  projectId: objectIdSchema.optional(),
  teamId: objectIdSchema.optional(),
  parentTaskId: z.union([objectIdSchema, z.literal('root')]).optional(),
  q: z.string().trim().max(80).optional(),
  status: z.enum(TASK_STATUSES).optional(),
  excludeStatus: z.enum(TASK_STATUSES).optional(),
  priority: z.enum(TASK_PRIORITIES).optional(),
  assigneeId: z.union([objectIdSchema, z.literal('unassigned')]).optional(),
  assigneeScope: z.enum(['me']).optional(),
  reviewStatus: z.enum(['NONE', 'PENDING_REVIEW', 'APPROVED', 'CHANGES_REQUESTED']).optional(),
  pendingExtension: z.enum(['true', 'false']).optional(),
  overdue: z.enum(['true', 'false']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(100),
});

export const createTaskSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(2, 'Task title must be at least 2 characters')
      .max(160, 'Task title must be at most 160 characters'),
    description: z
      .string()
      .trim()
      .max(5000, 'Description must be at most 5000 characters')
      .optional()
      .default(''),
    status: z.enum(TASK_STATUSES).optional().default('TODO'),
    priority: z.enum(TASK_PRIORITIES).optional().default('MEDIUM'),
    teamId: optionalNullableId,
    parentTaskId: optionalNullableId,
    dependencies: z.array(objectIdSchema).max(20).optional().default([]),
    assigneeId: optionalNullableId,
    startDate: optionalNullableDate,
    dueDate: optionalNullableDate,
  })
  .refine(
    (data) => !data.startDate || !data.dueDate || data.dueDate >= data.startDate,
    {
      message: 'Due date must be on or after start date',
      path: ['dueDate'],
    }
  );

export const updateTaskSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(2, 'Task title must be at least 2 characters')
      .max(160, 'Task title must be at most 160 characters')
      .optional(),
    description: z
      .string()
      .trim()
      .max(5000, 'Description must be at most 5000 characters')
      .optional(),
    status: z.enum(TASK_STATUSES).optional(),
    priority: z.enum(TASK_PRIORITIES).optional(),
    progress: z.coerce.number().int().min(0).max(100).optional(),
    teamId: optionalNullableId,
    dependencies: z.array(objectIdSchema).max(20).optional(),
    assigneeId: optionalNullableId,
    startDate: optionalNullableDate,
    dueDate: optionalNullableDate,
    position: z.number().finite().optional(),
    blockedReason: z.string().trim().max(500).optional(),
  })
  .refine(
    (data) =>
      data.title !== undefined ||
      data.description !== undefined ||
      data.status !== undefined ||
      data.priority !== undefined ||
      data.progress !== undefined ||
      data.teamId !== undefined ||
      data.dependencies !== undefined ||
      data.assigneeId !== undefined ||
      data.startDate !== undefined ||
      data.dueDate !== undefined ||
      data.position !== undefined ||
      data.blockedReason !== undefined,
    { message: 'At least one field must be provided' }
  )
  .refine(
    (data) => !data.startDate || !data.dueDate || data.dueDate >= data.startDate,
    {
      message: 'Due date must be on or after start date',
      path: ['dueDate'],
    }
  );

export const moveTaskSchema = z.object({
  status: z.enum(TASK_STATUSES),
  position: z.number().finite().optional(),
  targetIndex: z.number().int().min(0).optional(),
  blockedReason: z.string().trim().max(500).optional(),
});

export const reviewTaskSchema = z.object({
  decision: z.enum(['APPROVE', 'REQUEST_CHANGES']),
  notes: z.string().trim().max(1000).optional().default(''),
});

export const requestExtensionSchema = z.object({
  requestedDueDate: z
    .string()
    .trim()
    .min(1, 'Requested due date is required')
    .transform((val, ctx) => {
      const parsed = new Date(val);
      if (Number.isNaN(parsed.getTime())) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Invalid date format' });
        return z.NEVER;
      }
      return parsed;
    }),
  reason: z
    .string()
    .trim()
    .min(3, 'Please explain why an extension is needed')
    .max(500),
});

export const decideExtensionSchema = z.object({
  decision: z.enum(['APPROVE', 'REJECT']),
  notes: z.string().trim().max(500).optional().default(''),
});

export const escalateTaskSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(3, 'Please provide a blocker or escalation reason')
    .max(500),
});
