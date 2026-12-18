import crypto from 'node:crypto';
import nodemailer from 'nodemailer';

/**
 * Safely parse the JSON request byte ceiling from environment variables.
 */
export function resolveMaxBodyBytes(envObj) {
  const parsed = Number(envObj?.MAIL_MAX_BODY_BYTES);
  return Number.isFinite(parsed) && parsed >= 1024 ? parsed : 32 * 1024;
}

/**
 * Read a request header case-insensitively and normalize arrays to strings.
 */
export function getHeader(req, name) {
  const val = req?.headers?.[name.toLowerCase()];
  if (Array.isArray(val)) return val.join(', ');
  return typeof val === 'string' ? val : '';
}

/**
 * Write JSON responses consistently across Vercel Serverless and Node HTTP mocks.
 */
export function sendJson(res, status, data, extraHeaders = {}) {
  for (const [key, value] of Object.entries(extraHeaders)) {
    res.setHeader(key, value);
  }
  if (typeof res.status === 'function' && typeof res.json === 'function') {
    return res.status(status).json(data);
  }
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(data));
  return undefined;
}

/**
 * Read and parse JSON request body while enforcing a strict maximum byte limit.
 */
export async function readJsonBody(req, maxBytes = 32 * 1024) {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'string') {
      return req.body.trim() ? JSON.parse(req.body) : {};
    }
    if (typeof req.body === 'object') {
      return req.body;
    }
  }

  const chunks = [];
  let totalBytes = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    totalBytes += buf.length;
    if (totalBytes > maxBytes) {
      const err = new Error('Payload too large');
      err.status = 413;
      throw err;
    }
    chunks.push(buf);
  }

  const raw = Buffer.concat(chunks).toString('utf8').trim();
  return raw ? JSON.parse(raw) : {};
}

/**
 * Escape HTML special characters for safe email body interpolation.
 */
export function escapeHtml(value = '') {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Resolve the public frontend origin for links inside transactional emails.
 */
export function resolveAppOrigin(req, envObj) {
  const configured = (envObj?.APP_URL || '').trim();
  if (configured) {
    return configured.replace(/\/$/, '');
  }
  const origin = getHeader(req, 'origin').trim();
  if (origin) {
    return origin.replace(/\/$/, '');
  }
  const host = (getHeader(req, 'x-forwarded-host') || getHeader(req, 'host')).trim();
  if (host) {
    const proto = (getHeader(req, 'x-forwarded-proto') || 'https').split(',')[0].trim();
    return `${proto}://${host}`;
  }
  const devPort = Number(envObj?.VITE_DEV_PORT) || 5173;
  return `http://localhost:${devPort}`;
}

/**
 * Resolve the SMTP sender identity string.
 */
export function resolveSmtpFrom(envObj, appName = 'ProjectFlow') {
  return (envObj?.SMTP_FROM || '').trim() || `${appName} <no-reply@projectflow.local>`;
}

/**
 * Build a Nodemailer transporter from environment configuration (falling back to JSON transport).
 */
export function defaultCreateTransport(envObj) {
  const smtpHost = (envObj?.SMTP_HOST || '').trim();
  if (!smtpHost) {
    return {
      smtpConfigured: false,
      transporter: nodemailer.createTransport({ jsonTransport: true }),
    };
  }

  const parsedPort = Number(envObj.SMTP_PORT || 587);
  const port = Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : 587;
  const connTimeout = Number(envObj.SMTP_CONNECTION_TIMEOUT_MS) || 5000;
  const greetTimeout = Number(envObj.SMTP_GREETING_TIMEOUT_MS) || 5000;
  const sockTimeout = Number(envObj.SMTP_SOCKET_TIMEOUT_MS) || 7000;
  const config = {
    host: smtpHost,
    port,
    secure: String(envObj.SMTP_SECURE || 'false').toLowerCase() === 'true' || port === 465,
    connectionTimeout: connTimeout,
    greetingTimeout: greetTimeout,
    socketTimeout: sockTimeout,
  };

  if (envObj.SMTP_USER && envObj.SMTP_PASS) {
    config.auth = {
      user: envObj.SMTP_USER,
      pass: envObj.SMTP_PASS,
    };
  }

  return {
    smtpConfigured: true,
    transporter: nodemailer.createTransport(config),
  };
}

/**
 * Extract a bearer token from an Authorization header if present.
 */
export function extractBearerToken(req) {
  const authHeader = getHeader(req, 'authorization').trim();
  return authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
}

/**
 * Constant-time comparison using SHA-256 digests to eliminate length side channels.
 */
export function verifyTimingSafeSecret(expectedSecret, providedSecret) {
  if (!expectedSecret || !providedSecret) return false;
  const expectedDigest = crypto.createHash('sha256').update(expectedSecret, 'utf8').digest();
  const providedDigest = crypto.createHash('sha256').update(providedSecret, 'utf8').digest();
  return crypto.timingSafeEqual(expectedDigest, providedDigest);
}
