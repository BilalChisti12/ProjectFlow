import { Router } from 'express';
import { z } from 'zod';
import * as dashboardController from '../controllers/dashboard.controller.js';
import { validate } from '../middleware/validate.middleware.js';
import { requireWorkspaceMember } from '../middleware/workspace.middleware.js';
import { workspaceIdParamsSchema } from '../validators/workspace.validator.js';

const dashboardQuerySchema = z.object({
  tzOffsetMinutes: z.coerce.number().int().min(-840).max(840).optional().default(0),
});

const router = Router({ mergeParams: true });

router.use(requireWorkspaceMember);

router.get(
  '/',
  validate({ params: workspaceIdParamsSchema, query: dashboardQuerySchema }),
  dashboardController.getDashboard
);

export default router;
