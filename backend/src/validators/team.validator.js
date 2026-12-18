import { z } from 'zod';
import { TEAM_STATUSES } from '../constants/enums.js';
import { objectIdSchema } from './common.validator.js';

export const teamIdParamsSchema = z.object({
  workspaceId: objectIdSchema,
  teamId: objectIdSchema,
});

export const teamMemberParamsSchema = z.object({
  workspaceId: objectIdSchema,
  teamId: objectIdSchema,
  userId: objectIdSchema,
});

export const createTeamSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Team name must be at least 2 characters')
    .max(80, 'Team name must be at most 80 characters'),
  description: z.string().trim().max(500).optional().default(''),
  department: z.string().trim().max(80).optional().default(''),
  leadId: z.union([objectIdSchema, z.literal(''), z.null()]).optional().transform((v) => v || null),
  memberIds: z.array(objectIdSchema).optional().default([]),
});

export const updateTeamSchema = z
  .object({
    name: z.string().trim().min(2).max(80).optional(),
    description: z.string().trim().max(500).optional(),
    department: z.string().trim().max(80).optional(),
    leadId: z.union([objectIdSchema, z.literal(''), z.null()]).optional().transform((v) => (v === undefined ? undefined : v || null)),
    memberIds: z.array(objectIdSchema).optional(),
    status: z.enum(TEAM_STATUSES).optional(),
  })
  .refine(
    (d) =>
      d.name !== undefined ||
      d.description !== undefined ||
      d.department !== undefined ||
      d.leadId !== undefined ||
      d.memberIds !== undefined ||
      d.status !== undefined,
    { message: 'At least one field must be provided' }
  );

export const teamMemberBodySchema = z.object({
  userId: objectIdSchema,
});
