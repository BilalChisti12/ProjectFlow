import { Router } from 'express';
import * as commentController from '../controllers/comment.controller.js';
import * as taskController from '../controllers/task.controller.js';
import { validate } from '../middleware/validate.middleware.js';
import { requireWorkspaceMember } from '../middleware/workspace.middleware.js';
import {
  createCommentSchema,
  taskCommentsParamsSchema,
} from '../validators/comment.validator.js';
import {
  decideExtensionSchema,
  escalateTaskSchema,
  listTasksQuerySchema,
  moveTaskSchema,
  requestExtensionSchema,
  reviewTaskSchema,
  taskIdParamsSchema,
  updateTaskSchema,
} from '../validators/task.validator.js';
import { workspaceIdParamsSchema } from '../validators/workspace.validator.js';

const router = Router({ mergeParams: true });

router.use(requireWorkspaceMember);

router.get(
  '/',
  validate({ params: workspaceIdParamsSchema, query: listTasksQuerySchema }),
  taskController.listWorkspaceTasks
);

router.get(
  '/:taskId',
  validate({ params: taskIdParamsSchema }),
  taskController.getTask
);

router.patch(
  '/:taskId',
  validate({ params: taskIdParamsSchema, body: updateTaskSchema }),
  taskController.updateTask
);

router.patch(
  '/:taskId/move',
  validate({ params: taskIdParamsSchema, body: moveTaskSchema }),
  taskController.moveTask
);

router.post(
  '/:taskId/review',
  validate({ params: taskIdParamsSchema, body: reviewTaskSchema }),
  taskController.reviewTask
);

router.post(
  '/:taskId/deadline-extension',
  validate({ params: taskIdParamsSchema, body: requestExtensionSchema }),
  taskController.requestDeadlineExtension
);

router.post(
  '/:taskId/deadline-extension/decision',
  validate({ params: taskIdParamsSchema, body: decideExtensionSchema }),
  taskController.decideDeadlineExtension
);

router.post(
  '/:taskId/escalate',
  validate({ params: taskIdParamsSchema, body: escalateTaskSchema }),
  taskController.escalateTask
);

router.delete(
  '/:taskId',
  validate({ params: taskIdParamsSchema }),
  taskController.deleteTask
);

router.post(
  '/:taskId/comments',
  validate({ params: taskCommentsParamsSchema, body: createCommentSchema }),
  commentController.createComment
);

export default router;
