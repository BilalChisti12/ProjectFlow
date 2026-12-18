import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const booleanString = z
  .union([z.boolean(), z.string()])
  .optional()
  .transform((val) => {
    if (typeof val === 'boolean') return val;
    if (typeof val === 'string') {
      return ['1', 'true', 'yes', 'on'].includes(val.trim().toLowerCase());
    }
    return false;
  });

const envSchema = z.object({
  // Application & HTTP Server
  APP_NAME: z.string().trim().min(1).max(60).default('ProjectFlow'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  REQUEST_BODY_LIMIT: z.string().trim().min(1).max(20).default('256kb'),
  REQUEST_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120000).default(25000),
  ATTACHMENT_REQUEST_TIMEOUT_MS: z.coerce.number().int().min(5000).max(300000).default(60000),
  KEEP_ALIVE_TIMEOUT_MS: z.coerce.number().int().min(5000).max(300000).default(65000),
  HEADERS_TIMEOUT_MS: z.coerce.number().int().min(5000).max(310000).default(66000),
  SHUTDOWN_GRACE_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60000).default(8000),

  // MongoDB Atlas / Local Database
  MONGO_URI: z.string().trim().min(1, 'MONGO_URI is required'),
  MONGO_URI_TEST: z.string().trim().optional().default(''),
  MONGO_MAX_POOL_SIZE: z.coerce.number().int().min(2).max(200).default(20),
  MONGO_MIN_POOL_SIZE: z.coerce.number().int().min(0).max(50).default(2),
  MONGO_SERVER_SELECTION_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60000).default(10000),
  MONGO_SOCKET_TIMEOUT_MS: z.coerce.number().int().min(5000).max(120000).default(45000),
  MONGO_CONNECT_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60000).default(10000),
  MONGO_HEARTBEAT_FREQUENCY_MS: z.coerce.number().int().min(2000).max(60000).default(10000),
  MONGO_RETRY_INITIAL_DELAY_MS: z.coerce.number().int().min(200).max(30000).default(1000),
  MONGO_RETRY_MAX_DELAY_MS: z.coerce.number().int().min(1000).max(120000).default(30000),

  // Authentication, JWT & Session Cookies
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters long'),
  AUTH_COOKIE_NAME: z
    .string()
    .trim()
    .regex(/^[a-zA-Z0-9_-]{2,40}$/)
    .default('pf_token'),
  AUTH_SESSION_DAYS: z.coerce.number().int().min(1).max(90).default(7),
  PASSWORD_RESET_TTL_MINUTES: z.coerce.number().int().min(5).max(1440).default(30),
  SCRYPT_N: z.coerce.number().int().min(4096).max(65536).default(16384),
  SCRYPT_R: z.coerce.number().int().min(1).max(32).default(8),
  SCRYPT_P: z.coerce.number().int().min(1).max(16).default(1),
  SCRYPT_KEYLEN: z.coerce.number().int().min(32).max(128).default(64),
  SCRYPT_MAXMEM_MB: z.coerce.number().int().min(16).max(256).default(64),

  // CORS, Proxy & CSRF
  CORS_ORIGIN: z.string().trim().optional().default(''),
  CORS_ORIGIN_PATTERNS: z.string().trim().optional().default(''),
  CROSS_ORIGIN_COOKIES: booleanString,
  TRUST_PROXY: z.coerce.number().int().min(0).max(10).optional(),
  CSRF_HEADER_VALUE: z.string().trim().min(1).max(64).default('ProjectFlow'),

  // Frontend App URL (used for password reset links & emails)
  APP_URL: z.string().trim().optional().default(''),

  // Redis, In-Memory Cache & Rate Limiting
  REDIS_URL: z.string().trim().optional().default(''),
  REDIS_PREFIX: z.string().trim().min(1).max(32).default('pf:'),
  CACHE_LOCAL_MAX_ENTRIES: z.coerce.number().int().min(100).max(50000).default(2000),
  USER_CACHE_TTL_SECONDS: z.coerce.number().int().min(1).max(3600).default(30),
  WORKSPACE_CACHE_TTL_SECONDS: z.coerce.number().int().min(1).max(3600).default(60),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1000).max(3600000).default(60000),
  RATE_LIMIT_MAX: z.coerce.number().int().min(10).max(10000).default(150),
  AUTH_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(10000).max(86400000).default(900000),
  AUTH_RATE_LIMIT_MAX: z.coerce.number().int().min(3).max(500).default(15),

  // File Uploads & Storage Drivers
  STORAGE_DRIVER: z.enum(['s3', 'gridfs', 'local', '']).optional().default(''),
  ALLOW_LOCAL_STORAGE: booleanString,
  LOCAL_UPLOAD_DIR: z.string().trim().min(1).max(200).default('uploads'),
  GRIDFS_BUCKET_NAME: z.string().trim().min(1).max(64).default('attachments'),
  MAX_WORKSPACE_STORAGE_MB: z.coerce.number().int().min(1).max(102400).default(250),
  MAX_ATTACHMENT_SIZE_MB: z.coerce.number().int().min(1).max(100).default(5),
  S3_BUCKET: z.string().trim().optional().default(''),
  S3_REGION: z.string().trim().optional().default('auto'),
  S3_ENDPOINT: z.string().trim().optional().default(''),
  S3_ACCESS_KEY_ID: z.string().trim().optional().default(''),
  S3_SECRET_ACCESS_KEY: z.string().trim().optional().default(''),
  S3_FORCE_PATH_STYLE: z
    .union([z.boolean(), z.string()])
    .optional()
    .transform((val) => {
      if (val === undefined || val === '') return true;
      if (typeof val === 'boolean') return val;
      return !['0', 'false', 'no', 'off'].includes(val.trim().toLowerCase());
    }),
  S3_PRESIGN_UPLOAD_EXPIRES_SECONDS: z.coerce.number().int().min(30).max(3600).default(120),
  S3_PRESIGN_DOWNLOAD_EXPIRES_SECONDS: z.coerce.number().int().min(15).max(3600).default(60),

  // Initial Setup, Cron & Organization Defaults
  ENABLE_INITIAL_SETUP: booleanString,
  SETUP_TOKEN: z.string().trim().optional().default(''),
  CRON_SECRET: z.string().trim().optional().default(''),
  DEFAULT_WORKSPACE_NAME: z.string().trim().min(2).max(80).default('Engineering HQ'),
  DEFAULT_DEPARTMENTS: z
    .string()
    .trim()
    .default('Engineering,Product,QA,Design'),

  // HTTPS Mail Webhook Relay (e.g., Render -> Vercel /api/send-reset-email)
  MAIL_WEBHOOK_URL: z.string().trim().optional().default(''),
  MAIL_WEBHOOK_SECRET: z.string().trim().optional().default(''),
  MAIL_WEBHOOK_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60000).default(15000),

  // SMTP Email Configuration (Optional direct fallback when not relaying via Vercel)
  SMTP_HOST: z.string().trim().optional().default(''),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
  SMTP_SECURE: booleanString,
  SMTP_USER: z.string().trim().optional().default(''),
  SMTP_PASS: z.string().trim().optional().default(''),
  SMTP_FROM: z
    .string()
    .trim()
    .optional()
    .default('ProjectFlow <no-reply@projectflow.local>'),
  SMTP_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60000).default(10000),
  SMTP_SOCKET_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60000).default(15000),

  // Background Retention & Notification Windows
  DEADLINE_LOOKAHEAD_HOURS: z.coerce.number().int().min(1).max(168).default(24),
  DEADLINE_SYNC_COOLDOWN_MINUTES: z.coerce.number().int().min(1).max(1440).default(15),
  UPCOMING_DEADLINE_WINDOW_DAYS: z.coerce.number().int().min(1).max(90).default(7),
  ACTIVITY_RETENTION_DAYS: z.coerce.number().int().min(0).max(3650).default(365),
  NOTIFICATION_RETENTION_DAYS: z.coerce.number().int().min(1).max(3650).default(90),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const formatted = parsed.error.issues
    .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
    .join('; ');
  throw new Error(`Invalid environment configuration: ${formatted}`);
}

const isProduction = parsed.data.NODE_ENV === 'production';
const isTest = parsed.data.NODE_ENV === 'test';

const resolvedCorsOriginRaw =
  parsed.data.CORS_ORIGIN || (isProduction ? '' : 'http://localhost:5173');
const resolvedAppUrl =
  parsed.data.APP_URL || (isProduction ? '' : 'http://localhost:5173');

if (isProduction && !resolvedCorsOriginRaw) {
  throw new Error(
    'Invalid environment configuration: CORS_ORIGIN is required in production'
  );
}

if (isProduction && !resolvedAppUrl) {
  throw new Error(
    'Invalid environment configuration: APP_URL is required in production'
  );
}

const hasS3Config = Boolean(
  parsed.data.S3_BUCKET &&
    parsed.data.S3_ACCESS_KEY_ID &&
    parsed.data.S3_SECRET_ACCESS_KEY
);

const resolvedStorageDriver =
  parsed.data.STORAGE_DRIVER ||
  (hasS3Config ? 's3' : isProduction ? (parsed.data.ALLOW_LOCAL_STORAGE ? 'local' : 'gridfs') : 'local');

if (resolvedStorageDriver === 's3' && !hasS3Config) {
  throw new Error(
    'Invalid environment configuration: S3_BUCKET, S3_ACCESS_KEY_ID, and S3_SECRET_ACCESS_KEY are required when STORAGE_DRIVER=s3'
  );
}

if (isProduction && resolvedStorageDriver === 'local' && !parsed.data.ALLOW_LOCAL_STORAGE) {
  throw new Error(
    'Invalid environment configuration: local disk storage is ephemeral in production; configure S3/R2, use STORAGE_DRIVER=gridfs, or set ALLOW_LOCAL_STORAGE=true if using a mounted persistent disk'
  );
}

function compileOriginPattern(pattern) {
  const escaped = pattern
    .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
    .replace(/\\\*/g, '[^/]+');
  return new RegExp(`^${escaped}$`);
}

const corsOrigins = resolvedCorsOriginRaw
  .split(',')
  .map((origin) => origin.trim().replace(/\/$/, ''))
  .filter(Boolean);

const corsOriginPatterns = parsed.data.CORS_ORIGIN_PATTERNS.split(',')
  .map((pattern) => pattern.trim().replace(/\/$/, ''))
  .filter(Boolean)
  .map(compileOriginPattern);

const trustProxy =
  parsed.data.TRUST_PROXY !== undefined ? parsed.data.TRUST_PROXY : isProduction ? 1 : 0;

const defaultDepartments = parsed.data.DEFAULT_DEPARTMENTS.split(',')
  .map((d) => d.trim())
  .filter(Boolean)
  .slice(0, 25);

export function isOriginAllowed(origin) {
  if (!origin) return true;
  const normalized = origin.trim().replace(/\/$/, '');
  if (corsOrigins.includes(normalized)) return true;
  return corsOriginPatterns.some((regex) => regex.test(normalized));
}

const resolvedMailWebhookUrl =
  parsed.data.MAIL_WEBHOOK_URL ||
  (parsed.data.MAIL_WEBHOOK_SECRET && resolvedAppUrl
    ? `${resolvedAppUrl.replace(/\/$/, '')}/api/send-reset-email`
    : '');

export const env = {
  ...parsed.data,
  CORS_ORIGIN: resolvedCorsOriginRaw,
  APP_URL: resolvedAppUrl,
  MAIL_WEBHOOK_URL: resolvedMailWebhookUrl,
  TRUST_PROXY: trustProxy,
  STORAGE_DRIVER: resolvedStorageDriver,
  hasS3Config,
  corsOrigins,
  corsOriginPatterns,
  defaultDepartments:
    defaultDepartments.length > 0 ? defaultDepartments : ['Engineering', 'Product', 'QA', 'Design'],
  JWT_EXPIRES_IN: `${parsed.data.AUTH_SESSION_DAYS}d`,
  AUTH_COOKIE_MAX_AGE_MS: parsed.data.AUTH_SESSION_DAYS * 24 * 60 * 60 * 1000,
  PASSWORD_RESET_TTL_MS: parsed.data.PASSWORD_RESET_TTL_MINUTES * 60 * 1000,
  MAX_ATTACHMENT_SIZE_BYTES: parsed.data.MAX_ATTACHMENT_SIZE_MB * 1024 * 1024,
  isProduction,
  isTest,
  activeMongoUri:
    isTest && parsed.data.MONGO_URI_TEST
      ? parsed.data.MONGO_URI_TEST
      : parsed.data.MONGO_URI,
};
