import * as attachmentService from '../services/attachment.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { sanitizeFilename } from '../utils/fileSignature.js';

export const listAttachments = asyncHandler(async (req, res) => {
  const attachments = await attachmentService.listAttachments(
    req.membership.workspaceId,
    req.membership,
    req.query
  );
  res.status(200).json({ attachments });
});

export const presignUpload = asyncHandler(async (req, res) => {
  const presigned = await attachmentService.presignAttachmentUpload(
    req.membership.workspaceId,
    req.membership,
    req.body
  );
  res.status(200).json(presigned);
});

export const confirmUpload = asyncHandler(async (req, res) => {
  const attachment = await attachmentService.confirmPresignedAttachment(
    req.membership.workspaceId,
    req.membership,
    req.user,
    req.body
  );
  res.status(201).json({ attachment });
});

export const uploadAttachment = asyncHandler(async (req, res) => {
  const attachment = await attachmentService.createAttachment(
    req.membership.workspaceId,
    req.membership,
    req.user,
    {
      projectId: req.body?.projectId || null,
      taskId: req.body?.taskId || null,
      file: req.file,
    }
  );
  res.status(201).json({ attachment });
});

export const downloadAttachment = asyncHandler(async (req, res) => {
  const { attachment, stream } = await attachmentService.getAttachmentForDownload(
    req.membership.workspaceId,
    req.membership,
    req.params.attachmentId
  );

  const safeName = sanitizeFilename(attachment.originalName);
  res.setHeader('Content-Type', attachment.mimeType || 'application/octet-stream');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="${safeName.replace(/"/g, '')}"; filename*=UTF-8''${encodeURIComponent(safeName)}`
  );
  if (attachment.size) {
    res.setHeader('Content-Length', String(attachment.size));
  }

  stream.on('error', (err) => {
    if (!res.headersSent) {
      res.status(500).json({
        error: { code: 'STREAM_ERROR', message: 'Failed streaming attachment', details: null },
      });
    } else {
      res.destroy(err);
    }
  });

  stream.pipe(res);
});

export const presignDownload = asyncHandler(async (req, res) => {
  const result = await attachmentService.getAttachmentPresignedDownload(
    req.membership.workspaceId,
    req.membership,
    req.params.attachmentId
  );
  res.status(200).json(result);
});

export const deleteAttachment = asyncHandler(async (req, res) => {
  const result = await attachmentService.deleteAttachment(
    req.membership.workspaceId,
    req.membership,
    req.params.attachmentId
  );
  res.status(200).json(result);
});
