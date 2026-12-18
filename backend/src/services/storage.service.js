import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import {
  DeleteObjectCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { AppError } from '../utils/AppError.js';
import { sanitizeFilename } from '../utils/fileSignature.js';

export const UPLOAD_DIR = path.resolve(process.cwd(), env.LOCAL_UPLOAD_DIR);

let cachedS3Client = null;
let cachedGridFsBucket = null;

function getS3Client() {
  if (!env.hasS3Config) return null;
  if (!cachedS3Client) {
    cachedS3Client = new S3Client({
      region: env.S3_REGION || 'auto',
      endpoint: env.S3_ENDPOINT || undefined,
      forcePathStyle: env.S3_FORCE_PATH_STYLE,
      credentials: {
        accessKeyId: env.S3_ACCESS_KEY_ID,
        secretAccessKey: env.S3_SECRET_ACCESS_KEY,
      },
    });
  }
  return cachedS3Client;
}

function getGridFsBucket() {
  if (!mongoose.connection?.db) {
    throw new AppError('Database storage not ready', 503, 'STORAGE_UNAVAILABLE');
  }
  if (!cachedGridFsBucket) {
    cachedGridFsBucket = new mongoose.mongo.GridFSBucket(mongoose.connection.db, {
      bucketName: env.GRIDFS_BUCKET_NAME,
    });
  }
  return cachedGridFsBucket;
}

async function ensureUploadDir() {
  await fsp.mkdir(UPLOAD_DIR, { recursive: true });
}

export async function putAttachmentObject({
  workspaceId,
  buffer,
  storedName,
  mimeType,
  originalName,
}) {
  const driver = env.STORAGE_DRIVER;

  if (driver === 's3') {
    const client = getS3Client();
    const storageKey = `workspaces/${workspaceId}/${storedName}`;
    await client.send(
      new PutObjectCommand({
        Bucket: env.S3_BUCKET,
        Key: storageKey,
        Body: buffer,
        ContentType: mimeType,
        ContentLength: buffer.length,
        Metadata: {
          workspaceId: String(workspaceId),
          originalName: sanitizeFilename(originalName),
        },
      })
    );
    return { storageDriver: 's3', storageKey };
  }

  if (driver === 'gridfs') {
    const bucket = getGridFsBucket();
    const uploadStream = bucket.openUploadStream(storedName, {
      contentType: mimeType,
      metadata: {
        workspaceId: String(workspaceId),
        originalName: sanitizeFilename(originalName),
      },
    });

    await new Promise((resolve, reject) => {
      Readable.from(buffer)
        .pipe(uploadStream)
        .on('error', reject)
        .on('finish', resolve);
    });

    return {
      storageDriver: 'gridfs',
      storageKey: uploadStream.id.toString(),
    };
  }

  await ensureUploadDir();
  const fullPath = path.join(UPLOAD_DIR, storedName);
  await fsp.writeFile(fullPath, buffer);
  return { storageDriver: 'local', storageKey: storedName };
}

export async function createPresignedUploadUrl({
  workspaceId,
  storedName,
  mimeType,
  size,
}) {
  if (env.STORAGE_DRIVER !== 's3') {
    throw new AppError(
      'Direct presigned uploads are only available when S3/R2 object storage is active',
      400,
      'PRESIGN_UNSUPPORTED'
    );
  }
  const client = getS3Client();
  const storageKey = `workspaces/${workspaceId}/${storedName}`;
  const command = new PutObjectCommand({
    Bucket: env.S3_BUCKET,
    Key: storageKey,
    ContentType: mimeType,
    ContentLength: size,
  });
  const uploadUrl = await getSignedUrl(client, command, {
    expiresIn: env.S3_PRESIGN_UPLOAD_EXPIRES_SECONDS,
  });
  return {
    uploadUrl,
    storageKey,
    expiresIn: env.S3_PRESIGN_UPLOAD_EXPIRES_SECONDS,
  };
}

export async function verifyS3ObjectExists(storageKey) {
  const client = getS3Client();
  try {
    const head = await client.send(
      new HeadObjectCommand({
        Bucket: env.S3_BUCKET,
        Key: storageKey,
      })
    );
    return {
      exists: true,
      size: Number(head.ContentLength || 0),
      mimeType: head.ContentType || 'application/octet-stream',
    };
  } catch {
    return { exists: false, size: 0, mimeType: '' };
  }
}

export async function createPresignedDownloadUrl(attachment) {
  if (attachment.storageDriver !== 's3' || !attachment.storageKey) {
    return null;
  }
  const client = getS3Client();
  const safeName = sanitizeFilename(attachment.originalName);
  const command = new GetObjectCommand({
    Bucket: env.S3_BUCKET,
    Key: attachment.storageKey,
    ResponseContentDisposition: `attachment; filename="${safeName.replace(/"/g, '')}"`,
    ResponseContentType: attachment.mimeType || 'application/octet-stream',
  });
  const url = await getSignedUrl(client, command, {
    expiresIn: env.S3_PRESIGN_DOWNLOAD_EXPIRES_SECONDS,
  });
  return { url, expiresIn: env.S3_PRESIGN_DOWNLOAD_EXPIRES_SECONDS };
}

export async function openAttachmentDownloadStream(attachment) {
  const driver = attachment.storageDriver || 'local';

  if (driver === 's3') {
    const client = getS3Client();
    if (!client) {
      throw new AppError('Object storage is not configured', 503, 'STORAGE_UNAVAILABLE');
    }
    const key = attachment.storageKey || `workspaces/${attachment.workspaceId}/${attachment.storedName}`;
    try {
      const response = await client.send(
        new GetObjectCommand({
          Bucket: env.S3_BUCKET,
          Key: key,
        })
      );
      return response.Body;
    } catch {
      throw new AppError('Attachment file missing in object storage', 404, 'FILE_NOT_FOUND');
    }
  }

  if (driver === 'gridfs') {
    const bucket = getGridFsBucket();
    if (!attachment.storageKey || !mongoose.Types.ObjectId.isValid(attachment.storageKey)) {
      throw new AppError('Attachment file missing in database storage', 404, 'FILE_NOT_FOUND');
    }
    const fileObjectId = new mongoose.Types.ObjectId(attachment.storageKey);
    const files = await bucket.find({ _id: fileObjectId }).limit(1).toArray();
    if (files.length === 0) {
      throw new AppError('Attachment file missing in database storage', 404, 'FILE_NOT_FOUND');
    }
    return bucket.openDownloadStream(fileObjectId);
  }

  const safeStoredName = path.basename(attachment.storedName || '');
  const filePath = path.join(UPLOAD_DIR, safeStoredName);
  try {
    await fsp.access(filePath, fs.constants.R_OK);
  } catch {
    throw new AppError('Attachment file missing on server', 404, 'FILE_NOT_FOUND');
  }
  return fs.createReadStream(filePath);
}

export async function deleteAttachmentObject(attachment) {
  if (!attachment) return;
  const driver = attachment.storageDriver || 'local';

  try {
    if (driver === 's3') {
      const client = getS3Client();
      if (!client) return;
      const key =
        attachment.storageKey || `workspaces/${attachment.workspaceId}/${attachment.storedName}`;
      await client.send(
        new DeleteObjectCommand({
          Bucket: env.S3_BUCKET,
          Key: key,
        })
      );
      return;
    }

    if (driver === 'gridfs') {
      if (!attachment.storageKey || !mongoose.Types.ObjectId.isValid(attachment.storageKey)) {
        return;
      }
      const bucket = getGridFsBucket();
      await bucket.delete(new mongoose.Types.ObjectId(attachment.storageKey));
      return;
    }

    const safeStoredName = path.basename(attachment.storedName || '');
    if (safeStoredName) {
      await fsp.unlink(path.join(UPLOAD_DIR, safeStoredName)).catch(() => {});
    }
  } catch (err) {
    logger.warn('Failed deleting attachment object from storage', {
      attachmentId: String(attachment._id || ''),
      driver,
      message: err?.message,
    });
  }
}

export async function deleteManyAttachmentObjects(attachments = []) {
  if (!Array.isArray(attachments) || attachments.length === 0) return;

  const s3Keys = [];
  const otherDeletes = [];

  for (const att of attachments) {
    const driver = att.storageDriver || 'local';
    if (driver === 's3' && env.hasS3Config) {
      const key = att.storageKey || `workspaces/${att.workspaceId}/${att.storedName}`;
      if (key) s3Keys.push({ Key: key });
    } else {
      otherDeletes.push(deleteAttachmentObject(att));
    }
  }

  if (s3Keys.length > 0) {
    const client = getS3Client();
    for (let i = 0; i < s3Keys.length; i += 1000) {
      const batch = s3Keys.slice(i, i + 1000);
      await client
        .send(
          new DeleteObjectsCommand({
            Bucket: env.S3_BUCKET,
            Delete: { Objects: batch, Quiet: true },
          })
        )
        .catch((err) => {
          logger.warn('Batch S3 delete error', { message: err?.message });
        });
    }
  }

  if (otherDeletes.length > 0) {
    await Promise.allSettled(otherDeletes);
  }
}
