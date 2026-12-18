import { z } from 'zod';
import { objectIdSchema } from './common.validator.js';

export const taskCommentsParamsSchema = z.object({
  workspaceId: objectIdSchema,
  taskId: objectIdSchema,
});

export const commentIdParamsSchema = z.object({
  workspaceId: objectIdSchema,
  commentId: objectIdSchema,
});

export const createCommentSchema = z.object({
  body: z
    .string()
    .trim()
    .min(1, 'Comment cannot be empty')
    .max(2000, 'Comment must be at most 2000 characters'),
  parentCommentId: z
    .union([objectIdSchema, z.literal(''), z.null()])
    .optional()
    .transform((v) => v || null),
});

export const updateCommentSchema = z.object({
  body: z
    .string()
    .trim()
    .min(1, 'Comment cannot be empty')
    .max(2000, 'Comment must be at most 2000 characters'),
});
