import { z } from 'zod';
import { MILESTONE_STATUSES } from '../constants/enums.js';
import { objectIdSchema } from './common.validator.js';

export const milestoneParamsSchema = z.object({
  workspaceId: objectIdSchema,
  milestoneId: objectIdSchema,
});

export const createMilestoneSchema = z.object({
  title: z
    .string()
    .trim()
    .min(2, 'Milestone title must be at least 2 characters')
    .max(120, 'Milestone title must be at most 120 characters'),
  description: z.string().trim().max(1000).optional().default(''),
  dueDate: z.string().trim().min(1, 'Due date is required').transform((val, ctx) => {
    const parsed = new Date(val);
    if (Number.isNaN(parsed.getTime())) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Invalid due date' });
      return z.NEVER;
    }
    return parsed;
  }),
  status: z.enum(MILESTONE_STATUSES).optional().default('PLANNED'),
});

export const updateMilestoneSchema = z
  .object({
    title: z.string().trim().min(2).max(120).optional(),
    description: z.string().trim().max(1000).optional(),
    dueDate: z
      .string()
      .trim()
      .min(1)
      .transform((val, ctx) => {
        const parsed = new Date(val);
        if (Number.isNaN(parsed.getTime())) {
          ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Invalid due date' });
          return z.NEVER;
        }
        return parsed;
      })
      .optional(),
    status: z.enum(MILESTONE_STATUSES).optional(),
  })
  .refine(
    (d) =>
      d.title !== undefined ||
      d.description !== undefined ||
      d.dueDate !== undefined ||
      d.status !== undefined,
    { message: 'At least one field must be provided' }
  );
