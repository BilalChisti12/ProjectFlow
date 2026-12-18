import { Router } from 'express';
import { z } from 'zod';
import { ACTIVITY_ACTIONS } from '../constants/enums.js';
import * as reportController from '../controllers/report.controller.js';
import { validate } from '../middleware/validate.middleware.js';
import { requireWorkspaceMember } from '../middleware/workspace.middleware.js';
import { objectIdSchema } from '../validators/common.validator.js';
import { workspaceIdParamsSchema } from '../validators/workspace.validator.js';

const activityQuerySchema = z.object({
  action: z.enum(ACTIVITY_ACTIONS).optional(),
  projectId: objectIdSchema.optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(40),
});

const router = Router({ mergeParams: true });

router.get(
  '/reports',
  requireWorkspaceMember,
  validate({ params: workspaceIdParamsSchema }),
  reportController.getReports
);

router.get(
  '/activity',
  requireWorkspaceMember,
  validate({ params: workspaceIdParamsSchema, query: activityQuerySchema }),
  reportController.listActivity
);

export default router;
