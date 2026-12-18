import { Router } from 'express';
import * as attachmentController from '../controllers/attachment.controller.js';
import { uploadSingleAttachment } from '../middleware/upload.middleware.js';
import { validate } from '../middleware/validate.middleware.js';
import { requireWorkspaceMember } from '../middleware/workspace.middleware.js';
import {
  attachmentIdParamsSchema,
  attachmentQuerySchema,
  confirmAttachmentUploadSchema,
  presignAttachmentUploadSchema,
  uploadAttachmentBodySchema,
} from '../validators/shared.validator.js';
import { workspaceIdParamsSchema } from '../validators/workspace.validator.js';

const router = Router({ mergeParams: true });

router.use(requireWorkspaceMember);

router.get(
  '/',
  validate({ params: workspaceIdParamsSchema, query: attachmentQuerySchema }),
  attachmentController.listAttachments
);

router.post(
  '/presign',
  validate({ params: workspaceIdParamsSchema, body: presignAttachmentUploadSchema }),
  attachmentController.presignUpload
);

router.post(
  '/confirm',
  validate({ params: workspaceIdParamsSchema, body: confirmAttachmentUploadSchema }),
  attachmentController.confirmUpload
);

router.post(
  '/',
  uploadSingleAttachment,
  validate({ params: workspaceIdParamsSchema, body: uploadAttachmentBodySchema }),
  attachmentController.uploadAttachment
);

router.get(
  '/:attachmentId/download',
  validate({ params: attachmentIdParamsSchema }),
  attachmentController.downloadAttachment
);

router.get(
  '/:attachmentId/presign-download',
  validate({ params: attachmentIdParamsSchema }),
  attachmentController.presignDownload
);

router.delete(
  '/:attachmentId',
  validate({ params: attachmentIdParamsSchema }),
  attachmentController.deleteAttachment
);

export default router;
