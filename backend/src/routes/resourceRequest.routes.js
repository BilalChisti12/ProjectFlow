import { Router } from 'express';
import * as resourceRequestController from '../controllers/resourceRequest.controller.js';
import { validate } from '../middleware/validate.middleware.js';
import { requireWorkspaceMember } from '../middleware/workspace.middleware.js';
import {
  createResourceRequestSchema,
  resolveResourceRequestSchema,
  resourceRequestIdParamsSchema,
} from '../validators/shared.validator.js';
import { workspaceIdParamsSchema } from '../validators/workspace.validator.js';

const router = Router({ mergeParams: true });

router.use(requireWorkspaceMember);

router.get(
  '/',
  validate({ params: workspaceIdParamsSchema }),
  resourceRequestController.listRequests
);

router.post(
  '/',
  validate({ params: workspaceIdParamsSchema, body: createResourceRequestSchema }),
  resourceRequestController.createRequest
);

router.patch(
  '/:requestId',
  validate({ params: resourceRequestIdParamsSchema, body: resolveResourceRequestSchema }),
  resourceRequestController.resolveRequest
);

export default router;
