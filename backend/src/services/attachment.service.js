import crypto from 'node:crypto';
import path from 'node:path';
import { env } from '../config/env.js';
import { ALLOWED_EXTENSIONS, ALLOWED_MIMES, MAX_ATTACHMENT_SIZE } from '../middleware/upload.middleware.js';
import { Attachment } from '../models/Attachment.js';
import { Project } from '../models/Project.js';
import { Task } from '../models/Task.js';
import { AppError } from '../utils/AppError.js';
import { sanitizeFilename } from '../utils/fileSignature.js';
import {
  assertProjectAccess,
  assertTaskAccess,
  getProjectRoleForUser,
} from './access.service.js';
import { recordActivity } from './activity.service.js';
import {
  createPresignedDownloadUrl,
  createPresignedUploadUrl,
  deleteAttachmentObject,
  openAttachmentDownloadStream,
  putAttachmentObject,
  verifyS3ObjectExists,
} from './storage.service.js';

const USER_PUBLIC_FIELDS = '_id name email avatarColor';

async function assertWorkspaceStorageQuota(workspaceId, incomingBytes) {
  const maxBytes = env.MAX_WORKSPACE_STORAGE_MB * 1024 * 1024;
  const usageAgg = await Attachment.aggregate([
    { $match: { workspaceId } },
    { $group: { _id: null, totalBytes: { $sum: '$size' } } },
  ]);
  const usedBytes = usageAgg[0]?.totalBytes || 0;
  if (usedBytes + incomingBytes > maxBytes) {
    throw new AppError(
      `Workspace storage quota (${env.MAX_WORKSPACE_STORAGE_MB} MB) exceeded`,
      413,
      'STORAGE_QUOTA_EXCEEDED'
    );
  }
}

async function resolveAndAuthorizeScope(workspaceId, membership, { projectId, taskId }) {
  if (taskId) {
    const task = await Task.findOne({ _id: taskId, workspaceId }).lean();
    if (!task) {
      throw new AppError('Task not found', 404, 'TASK_NOT_FOUND');
    }
    await assertTaskAccess(workspaceId, membership, task);
    return { projectId: task.projectId, taskId: task._id };
  }
  if (projectId) {
    await assertProjectAccess(workspaceId, membership, projectId);
    return { projectId, taskId: null };
  }
  throw new AppError('Attachment must belong to a project or task', 400, 'MISSING_SCOPE');
}

async function authorizeExistingAttachment(workspaceId, membership, attachment) {
  if (attachment.taskId) {
    const task = await Task.findOne({ _id: attachment.taskId, workspaceId }).lean();
    if (task) {
      await assertTaskAccess(workspaceId, membership, task);
      return;
    }
    if (attachment.projectId) {
      await assertProjectAccess(workspaceId, membership, attachment.projectId);
      return;
    }
    throw new AppError('Parent task for attachment no longer exists', 404, 'TASK_NOT_FOUND');
  }
  if (attachment.projectId) {
    await assertProjectAccess(workspaceId, membership, attachment.projectId);
    return;
  }
  throw new AppError('Attachment has no valid resource scope', 403, 'FORBIDDEN');
}

export async function listAttachments(
  workspaceId,
  membership,
  { projectId, taskId, page = 1, limit = 50 }
) {
  const skip = (page - 1) * limit;
  if (taskId) {
    const task = await Task.findOne({ _id: taskId, workspaceId }).lean();
    if (!task) throw new AppError('Task not found', 404, 'TASK_NOT_FOUND');
    await assertTaskAccess(workspaceId, membership, task);
    return Attachment.find({ workspaceId, taskId })
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('uploadedBy', USER_PUBLIC_FIELDS)
      .lean();
  }

  if (projectId) {
    await assertProjectAccess(workspaceId, membership, projectId);
    return Attachment.find({ workspaceId, projectId })
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('uploadedBy', USER_PUBLIC_FIELDS)
      .lean();
  }

  throw new AppError('Provide projectId or taskId to list attachments', 400, 'MISSING_SCOPE');
}

export async function presignAttachmentUpload(
  workspaceId,
  membership,
  { projectId = null, taskId = null, originalName, mimeType, size }
) {
  const cleanName = sanitizeFilename(originalName);
  const ext = path.extname(cleanName).toLowerCase();
  const normalizedMime = String(mimeType || '').toLowerCase().split(';')[0].trim();

  if (!ALLOWED_EXTENSIONS.has(ext) || !ALLOWED_MIMES.has(normalizedMime)) {
    throw new AppError(
      'Unsupported file type. Allowed: pdf, png, jpg, webp, txt, md, csv, json, doc/docx, xls/xlsx',
      400,
      'INVALID_FILE_TYPE'
    );
  }
  if (!size || size < 1 || size > MAX_ATTACHMENT_SIZE) {
    throw new AppError('Attachment exceeds the 5 MB size limit', 400, 'FILE_TOO_LARGE');
  }

  await resolveAndAuthorizeScope(workspaceId, membership, { projectId, taskId });
  await assertWorkspaceStorageQuota(workspaceId, size);

  const storedName = `${crypto.randomUUID()}${ext}`;
  const presigned = await createPresignedUploadUrl({
    workspaceId,
    storedName,
    mimeType: normalizedMime,
    size,
  });

  return {
    ...presigned,
    storedName,
    originalName: cleanName,
    mimeType: normalizedMime,
    size,
  };
}

export async function confirmPresignedAttachment(
  workspaceId,
  membership,
  actor,
  { projectId = null, taskId = null, storageKey, storedName, originalName, mimeType, size }
) {
  const expectedPrefix = `workspaces/${workspaceId}/`;
  if (!storageKey || !storageKey.startsWith(expectedPrefix)) {
    throw new AppError('Invalid storage key for workspace', 400, 'INVALID_STORAGE_KEY');
  }

  const scope = await resolveAndAuthorizeScope(workspaceId, membership, { projectId, taskId });
  const head = await verifyS3ObjectExists(storageKey);
  if (!head.exists || head.size <= 0 || head.size > MAX_ATTACHMENT_SIZE) {
    throw new AppError('Uploaded attachment not found or invalid size in object storage', 400, 'UPLOAD_ERROR');
  }

  const cleanName = sanitizeFilename(originalName);
  const attachment = await Attachment.create({
    workspaceId,
    projectId: scope.projectId,
    taskId: scope.taskId,
    uploadedBy: actor._id,
    originalName: cleanName,
    storedName: path.basename(storedName || storageKey),
    storageDriver: 's3',
    storageKey,
    mimeType: mimeType || head.mimeType,
    size: head.size || size,
  });

  await recordActivity({
    workspaceId,
    projectId: scope.projectId,
    taskId: scope.taskId,
    actor,
    action: 'ATTACHMENT_ADDED',
    summary: `uploaded attachment "${cleanName}"`,
    metadata: { attachmentId: attachment._id, size: attachment.size },
  });

  return Attachment.findById(attachment._id)
    .populate('uploadedBy', USER_PUBLIC_FIELDS)
    .lean();
}

export async function createAttachment(
  workspaceId,
  membership,
  actor,
  { projectId = null, taskId = null, file }
) {
  if (!file) {
    throw new AppError('No file provided', 400, 'FILE_REQUIRED');
  }

  const scope = await resolveAndAuthorizeScope(workspaceId, membership, { projectId, taskId });
  await assertWorkspaceStorageQuota(workspaceId, file.size);

  const stored = await putAttachmentObject({
    workspaceId,
    buffer: file.buffer,
    storedName: file.filename,
    mimeType: file.mimetype,
    originalName: file.originalname,
  });

  let attachment;
  try {
    attachment = await Attachment.create({
      workspaceId,
      projectId: scope.projectId,
      taskId: scope.taskId,
      uploadedBy: actor._id,
      originalName: file.originalname,
      storedName: file.filename,
      storageDriver: stored.storageDriver,
      storageKey: stored.storageKey,
      mimeType: file.mimetype,
      size: file.size,
    });
  } catch (err) {
    await deleteAttachmentObject({
      workspaceId,
      storedName: file.filename,
      storageDriver: stored.storageDriver,
      storageKey: stored.storageKey,
    });
    throw err;
  }

  await recordActivity({
    workspaceId,
    projectId: scope.projectId,
    taskId: scope.taskId,
    actor,
    action: 'ATTACHMENT_ADDED',
    summary: `uploaded attachment "${file.originalname}"`,
    metadata: { attachmentId: attachment._id, size: file.size },
  });

  return Attachment.findById(attachment._id)
    .populate('uploadedBy', USER_PUBLIC_FIELDS)
    .lean();
}

export async function getAttachmentForDownload(workspaceId, membership, attachmentId) {
  const attachment = await Attachment.findOne({ _id: attachmentId, workspaceId }).lean();
  if (!attachment) {
    throw new AppError('Attachment not found', 404, 'ATTACHMENT_NOT_FOUND');
  }

  await authorizeExistingAttachment(workspaceId, membership, attachment);

  const stream = await openAttachmentDownloadStream(attachment);
  return { attachment, stream };
}

export async function getAttachmentPresignedDownload(workspaceId, membership, attachmentId) {
  const attachment = await Attachment.findOne({ _id: attachmentId, workspaceId }).lean();
  if (!attachment) {
    throw new AppError('Attachment not found', 404, 'ATTACHMENT_NOT_FOUND');
  }
  await authorizeExistingAttachment(workspaceId, membership, attachment);
  const signed = await createPresignedDownloadUrl(attachment);
  return { attachment, signed };
}

export async function deleteAttachment(workspaceId, membership, attachmentId) {
  const attachment = await Attachment.findOne({ _id: attachmentId, workspaceId }).lean();
  if (!attachment) {
    throw new AppError('Attachment not found', 404, 'ATTACHMENT_NOT_FOUND');
  }

  await authorizeExistingAttachment(workspaceId, membership, attachment);

  let isProjectManager = false;
  if (membership.role !== 'ADMIN' && attachment.projectId) {
    const projectDoc = await Project.findOne({ _id: attachment.projectId, workspaceId }).lean();
    if (projectDoc) {
      const pRole = await getProjectRoleForUser(workspaceId, membership, projectDoc);
      isProjectManager = pRole === 'PROJECT_MANAGER';
    }
  }

  const isUploader = String(attachment.uploadedBy) === String(membership.userId);
  const isPrivileged = membership.role === 'ADMIN' || isProjectManager;

  if (!isUploader && !isPrivileged) {
    throw new AppError(
      'You do not have permission to delete this attachment',
      403,
      'FORBIDDEN'
    );
  }

  await deleteAttachmentObject(attachment);
  await Attachment.deleteOne({ _id: attachment._id, workspaceId });

  return { deleted: true };
}
