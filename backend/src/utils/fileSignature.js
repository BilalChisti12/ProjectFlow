import path from 'node:path';

function startsWithBytes(buf, bytes) {
  if (!buf || buf.length < bytes.length) return false;
  for (let i = 0; i < bytes.length; i += 1) {
    if (buf[i] !== bytes[i]) return false;
  }
  return true;
}

function isStrictUtf8Text(buf) {
  if (!buf) return false;
  for (let i = 0; i < buf.length; i += 1) {
    if (buf[i] === 0x00) return false;
  }
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(buf);
    return true;
  } catch {
    return false;
  }
}

export function sanitizeFilename(rawName = 'file') {
  const cleaned = [...path.basename(String(rawName || 'file'))]
    .filter((ch) => {
      const code = ch.charCodeAt(0);
      return code >= 0x20 && code !== 0x7f;
    })
    .join('')
    .trim();
  return (cleaned || 'file').slice(0, 255);
}

/**
 * Validate binary magic bytes or UTF-8 text integrity against the file extension.
 * Prevents uploading disguised binaries (e.g. an .exe renamed to .pdf or .png).
 */
export function verifyFileSignature(ext, buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    return false;
  }

  switch (ext) {
    case '.pdf':
      return startsWithBytes(buffer, [0x25, 0x50, 0x44, 0x46, 0x2d]); // %PDF-
    case '.png':
      return startsWithBytes(buffer, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    case '.jpg':
    case '.jpeg':
      return startsWithBytes(buffer, [0xff, 0xd8, 0xff]);
    case '.webp':
      return (
        buffer.length >= 12 &&
        startsWithBytes(buffer, [0x52, 0x49, 0x46, 0x46]) &&
        buffer.subarray(8, 12).toString('ascii') === 'WEBP'
      );
    case '.docx':
    case '.xlsx':
      return (
        startsWithBytes(buffer, [0x50, 0x4b, 0x03, 0x04]) ||
        startsWithBytes(buffer, [0x50, 0x4b, 0x05, 0x06])
      );
    case '.doc':
    case '.xls':
      return (
        startsWithBytes(buffer, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]) ||
        (ext === '.doc' && startsWithBytes(buffer, [0x7b, 0x5c, 0x72, 0x74, 0x66])) // {\rtf
      );
    case '.json': {
      if (!isStrictUtf8Text(buffer)) return false;
      try {
        JSON.parse(buffer.toString('utf8'));
        return true;
      } catch {
        return false;
      }
    }
    case '.txt':
    case '.md':
    case '.csv':
      return isStrictUtf8Text(buffer);
    default:
      return false;
  }
}
