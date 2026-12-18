import { env } from '../config/env.js';
import { logger } from '../config/logger.js';

let cachedTransporter = null;

export function isMailWebhookConfigured(config = env) {
  return Boolean(config.MAIL_WEBHOOK_SECRET && config.MAIL_WEBHOOK_URL);
}

export function isSmtpConfigured(config = env) {
  return Boolean(config.SMTP_HOST && config.SMTP_USER && config.SMTP_PASS);
}

function escapeHtml(value = '') {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

async function getTransporter(config = env) {
  if (cachedTransporter) return cachedTransporter;
  const { default: nodemailer } = await import('nodemailer');
  cachedTransporter = nodemailer.createTransport({
    host: config.SMTP_HOST,
    port: config.SMTP_PORT,
    secure: config.SMTP_SECURE || config.SMTP_PORT === 465,
    auth: {
      user: config.SMTP_USER,
      pass: config.SMTP_PASS,
    },
    connectionTimeout: config.SMTP_TIMEOUT_MS,
    greetingTimeout: config.SMTP_TIMEOUT_MS,
    socketTimeout: config.SMTP_SOCKET_TIMEOUT_MS,
  });
  return cachedTransporter;
}

async function dispatchViaWebhook({ email, name, resetUrl }, { fetchFn, config }) {
  if (config.isTest && !fetchFn) {
    return { delivered: false, mode: 'test-skipped' };
  }

  const requester = fetchFn || globalThis.fetch;
  const fetchOptions = {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Mail-Secret': config.MAIL_WEBHOOK_SECRET,
    },
    body: JSON.stringify({
      to: email,
      name: name || '',
      resetUrl,
      ttlMinutes: config.PASSWORD_RESET_TTL_MINUTES,
    }),
  };

  if (typeof AbortSignal?.timeout === 'function') {
    fetchOptions.signal = AbortSignal.timeout(config.MAIL_WEBHOOK_TIMEOUT_MS || 15000);
  }

  const response = await requester(config.MAIL_WEBHOOK_URL, fetchOptions);
  const data = await response.json().catch(() => null);

  if (!response.ok || data?.mode === 'error') {
    const reason =
      data?.reason || data?.error?.message || `Mail webhook responded with HTTP ${response.status}`;
    throw new Error(reason);
  }

  if (data?.sent === false) {
    logger.warn('Mail webhook accepted request without sending email', {
      mode: data?.mode || 'preview',
      reason: data?.reason || '',
    });
    return { delivered: false, mode: data?.mode || 'preview' };
  }

  return { delivered: true, mode: 'webhook' };
}

export async function sendPasswordResetEmail(
  { email, name, resetUrl },
  { fetchFn, config = env } = {}
) {
  if (isMailWebhookConfigured(config)) {
    return dispatchViaWebhook({ email, name, resetUrl }, { fetchFn, config });
  }

  if (!isSmtpConfigured(config)) {
    logger.warn('Mail relay and SMTP not configured; skipping password reset email dispatch', {
      emailDomain: email.includes('@') ? email.split('@')[1] : 'unknown',
    });
    return { delivered: false, mode: 'unconfigured' };
  }

  const transporter = await getTransporter(config);
  const safeName = escapeHtml(name || 'there');
  const safeUrl = escapeHtml(resetUrl);
  const safeAppName = escapeHtml(config.APP_NAME);
  const ttlMinutes = config.PASSWORD_RESET_TTL_MINUTES;

  await transporter.sendMail({
    from: config.SMTP_FROM,
    to: email,
    subject: `Reset your ${config.APP_NAME} password`,
    text: [
      `Hi ${name || 'there'},`,
      '',
      `A password reset was requested for your ${config.APP_NAME} account.`,
      `Use this link within ${ttlMinutes} minutes to choose a new password: ${resetUrl}`,
      '',
      'If you did not request this, you can safely ignore this message.',
    ].join('\n'),
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 560px; margin: 0 auto; color: #18181b;">
        <h2 style="margin-bottom: 12px;">Reset your ${safeAppName} password</h2>
        <p>Hi ${safeName},</p>
        <p>A password reset was requested for your ${safeAppName} account. This link expires in ${ttlMinutes} minutes.</p>
        <p style="margin: 24px 0;">
          <a href="${safeUrl}" style="background:#4f46e5;color:#ffffff;padding:12px 18px;border-radius:8px;text-decoration:none;font-weight:600;">
            Reset Password
          </a>
        </p>
        <p style="font-size: 13px; color: #52525b;">
          If the button does not work, copy and paste this URL into your browser:<br />
          <span>${safeUrl}</span>
        </p>
        <p style="font-size: 13px; color: #71717a;">If you did not request this, you can safely ignore this email.</p>
      </div>
    `,
  });

  return { delivered: true, mode: 'smtp' };
}
