import { Router } from 'express';
import * as commentController from '../controllers/comment.controller.js';
import { validate } from '../middleware/validate.middleware.js';
import { requireWorkspaceMember } from '../middleware/workspace.middleware.js';
import {
  commentIdParamsSchema,
  updateCommentSchema,
} from '../validators/comment.validator.js';

const router = Router({ mergeParams: true });

router.use(requireWorkspaceMember);

router.patch(
  '/:commentId',
  validate({ params: commentIdParamsSchema, body: updateCommentSchema }),
  commentController.updateComment
);

router.delete(
  '/:commentId',
  validate({ params: commentIdParamsSchema }),
  commentController.deleteComment
);

export default router;
