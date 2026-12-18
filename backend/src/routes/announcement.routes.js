import { Router } from 'express';
import * as announcementController from '../controllers/announcement.controller.js';
import { validate } from '../middleware/validate.middleware.js';
import { requireWorkspaceMember } from '../middleware/workspace.middleware.js';
import {
  announcementIdParamsSchema,
  announcementQuerySchema,
  createAnnouncementSchema,
} from '../validators/shared.validator.js';
import { workspaceIdParamsSchema } from '../validators/workspace.validator.js';

const router = Router({ mergeParams: true });

router.use(requireWorkspaceMember);

router.get(
  '/',
  validate({ params: workspaceIdParamsSchema, query: announcementQuerySchema }),
  announcementController.listAnnouncements
);

router.post(
  '/',
  validate({ params: workspaceIdParamsSchema, body: createAnnouncementSchema }),
  announcementController.createAnnouncement
);

router.delete(
  '/:announcementId',
  validate({ params: announcementIdParamsSchema }),
  announcementController.deleteAnnouncement
);

export default router;
