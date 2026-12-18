import { Router } from 'express';
import * as notificationController from '../controllers/notification.controller.js';
import { validate } from '../middleware/validate.middleware.js';
import { requireWorkspaceMember } from '../middleware/workspace.middleware.js';
import {
  listNotificationsQuerySchema,
  notificationIdParamsSchema,
} from '../validators/shared.validator.js';
import { workspaceIdParamsSchema } from '../validators/workspace.validator.js';

const router = Router({ mergeParams: true });

router.use(requireWorkspaceMember);

router.get(
  '/',
  validate({ params: workspaceIdParamsSchema, query: listNotificationsQuerySchema }),
  notificationController.listNotifications
);

router.post(
  '/read-all',
  validate({ params: workspaceIdParamsSchema }),
  notificationController.markAllRead
);

router.patch(
  '/:notificationId/read',
  validate({ params: notificationIdParamsSchema }),
  notificationController.markRead
);

export default router;
