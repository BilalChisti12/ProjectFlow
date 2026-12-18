import { z } from 'zod';
import { env } from '../config/env.js';
import {
  ANNOUNCEMENT_SCOPES,
  RESOURCE_REQUEST_STATUSES,
  RESOURCE_REQUEST_TYPES,
} from '../constants/enums.js';
import { objectIdSchema } from './common.validator.js';

export const attachmentQuerySchema = z.object({
  projectId: objectIdSchema.optional(),
  taskId: objectIdSchema.optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const attachmentIdParamsSchema = z.object({
  workspaceId: objectIdSchema,
  attachmentId: objectIdSchema,
});

export const uploadAttachmentBodySchema = z.object({
  projectId: z
    .union([objectIdSchema, z.literal(''), z.null()])
    .optional()
    .transform((v) => v || null),
  taskId: z
    .union([objectIdSchema, z.literal(''), z.null()])
    .optional()
    .transform((v) => v || null),
});

export const presignAttachmentUploadSchema = z.object({
  projectId: z
    .union([objectIdSchema, z.literal(''), z.null()])
    .optional()
    .transform((v) => v || null),
  taskId: z
    .union([objectIdSchema, z.literal(''), z.null()])
    .optional()
    .transform((v) => v || null),
  originalName: z.string().trim().min(1).max(255),
  mimeType: z.string().trim().min(1).max(120),
  size: z.coerce.number().int().min(1).max(env.MAX_ATTACHMENT_SIZE_BYTES),
});

export const confirmAttachmentUploadSchema = presignAttachmentUploadSchema.extend({
  storageKey: z.string().trim().min(1).max(512),
  storedName: z.string().trim().min(1).max(255).optional(),
});

export const notificationIdParamsSchema = z.object({
  workspaceId: objectIdSchema,
  notificationId: objectIdSchema,
});

export const listNotificationsQuerySchema = z.object({
  unreadOnly: z.enum(['true', 'false']).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(40),
  page: z.coerce.number().int().min(1).default(1),
});

export const announcementQuerySchema = z.object({
  projectId: objectIdSchema.optional(),
  scope: z.enum(ANNOUNCEMENT_SCOPES).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const announcementIdParamsSchema = z.object({
  workspaceId: objectIdSchema,
  announcementId: objectIdSchema,
});

export const createAnnouncementSchema = z.object({
  scope: z.enum(ANNOUNCEMENT_SCOPES).default('WORKSPACE'),
  projectId: z
    .union([objectIdSchema, z.literal(''), z.null()])
    .optional()
    .transform((v) => v || null),
  teamId: z
    .union([objectIdSchema, z.literal(''), z.null()])
    .optional()
    .transform((v) => v || null),
  title: z
    .string()
    .trim()
    .min(2, 'Title must be at least 2 characters')
    .max(120, 'Title must be at most 120 characters'),
  body: z
    .string()
    .trim()
    .min(1, 'Announcement body is required')
    .max(3000, 'Announcement body must be at most 3000 characters'),
});

export const resourceRequestIdParamsSchema = z.object({
  workspaceId: objectIdSchema,
  requestId: objectIdSchema,
});

export const resourceRequestQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const createResourceRequestSchema = z.object({
  projectId: z
    .union([objectIdSchema, z.literal(''), z.null()])
    .optional()
    .transform((v) => v || null),
  teamId: z
    .union([objectIdSchema, z.literal(''), z.null()])
    .optional()
    .transform((v) => v || null),
  type: z.enum(RESOURCE_REQUEST_TYPES).default('ADDITIONAL_RESOURCE'),
  title: z.string().trim().min(2).max(140),
  description: z.string().trim().min(2).max(1500),
});

export const resolveResourceRequestSchema = z.object({
  status: z.enum(RESOURCE_REQUEST_STATUSES.filter((s) => s !== 'PENDING')),
  resolutionNote: z.string().trim().max(500).optional().default(''),
});
