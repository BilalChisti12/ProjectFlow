import { Router } from 'express';
import * as milestoneController from '../controllers/milestone.controller.js';
import { validate } from '../middleware/validate.middleware.js';
import { requireWorkspaceMember } from '../middleware/workspace.middleware.js';
import {
  milestoneParamsSchema,
  updateMilestoneSchema,
} from '../validators/milestone.validator.js';
import { workspaceIdParamsSchema } from '../validators/workspace.validator.js';

const router = Router({ mergeParams: true });

router.use(requireWorkspaceMember);

router.get(
  '/',
  validate({ params: workspaceIdParamsSchema }),
  milestoneController.listWorkspaceMilestones
);

router.patch(
  '/:milestoneId',
  validate({ params: milestoneParamsSchema, body: updateMilestoneSchema }),
  milestoneController.updateMilestone
);

router.delete(
  '/:milestoneId',
  validate({ params: milestoneParamsSchema }),
  milestoneController.deleteMilestone
);

export default router;
