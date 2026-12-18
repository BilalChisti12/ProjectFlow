import crypto from 'node:crypto';
import path from 'node:path';
import multer from 'multer';
import { env } from '../config/env.js';
import { UPLOAD_DIR } from '../services/storage.service.js';
import { AppError } from '../utils/AppError.js';
import { sanitizeFilename, verifyFileSignature } from '../utils/fileSignature.js';

export { UPLOAD_DIR };
export const MAX_ATTACHMENT_SIZE = env.MAX_ATTACHMENT_SIZE_BYTES;

export const ALLOWED_EXTENSIONS = new Set([
  '.pdf',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.txt',
  '.md',
  '.csv',
  '.json',
  '.doc',
  '.docx',
  '.xls',
  '.xlsx',
]);

export const ALLOWED_MIMES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
  'text/plain',
  'text/markdown',
  'text/csv',
  'application/csv',
  'application/vnd.ms-excel',
  'application/json',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_ATTACHMENT_SIZE,
    files: 1,
  },
  fileFilter(_req, file, cb) {
    const cleanName = sanitizeFilename(file.originalname || '');
    const ext = path.extname(cleanName).toLowerCase();
    const mime = String(file.mimetype || '').toLowerCase().split(';')[0].trim();

    if (!ALLOWED_EXTENSIONS.has(ext) || !ALLOWED_MIMES.has(mime)) {
      return cb(
        new AppError(
          'Unsupported file type. Allowed: pdf, png, jpg, webp, txt, md, csv, json, doc/docx, xls/xlsx',
          400,
          'INVALID_FILE_TYPE'
        )
      );
    }
    return cb(null, true);
  },
});

export function uploadSingleAttachment(req, res, next) {
  upload.single('file')(req, res, (err) => {
    if (err) {
      if (err instanceof AppError) return next(err);
      if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          return next(
            new AppError(
              `Attachment exceeds the ${env.MAX_ATTACHMENT_SIZE_MB} MB size limit`,
              400,
              'FILE_TOO_LARGE'
            )
          );
        }
        return next(new AppError(err.message, 400, 'UPLOAD_ERROR'));
      }
      return next(new AppError(err.message || 'Malformed file upload', 400, 'UPLOAD_ERROR'));
    }

    if (req.file) {
      const safeName = sanitizeFilename(req.file.originalname);
      const ext = path.extname(safeName).toLowerCase();
      if (!verifyFileSignature(ext, req.file.buffer)) {
        return next(
          new AppError(
            'File content does not match its declared file extension',
            400,
            'INVALID_FILE_SIGNATURE'
          )
        );
      }
      req.file.originalname = safeName;
      req.file.filename = `${crypto.randomUUID()}${ext}`;
    }

    return next();
  });
}
