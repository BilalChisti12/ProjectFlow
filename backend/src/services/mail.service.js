import { env } from '../config/env.js';
import { logger } from '../config/logger.js';

let cachedTransporter = null;

export function isSmtpConfigured() {
  return Boolean(env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS);
}

function escapeHtml(value = '') {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

async function getTransporter() {
  if (cachedTransporter) return cachedTransporter;
  const { default: nodemailer } = await import('nodemailer');
  cachedTransporter = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_SECURE || env.SMTP_PORT === 465,
    auth: {
      user: env.SMTP_USER,
      pass: env.SMTP_PASS,
    },
    connectionTimeout: env.SMTP_TIMEOUT_MS,
    greetingTimeout: env.SMTP_TIMEOUT_MS,
    socketTimeout: env.SMTP_SOCKET_TIMEOUT_MS,
  });
  return cachedTransporter;
}

export async function sendPasswordResetEmail({ email, name, resetUrl }) {
  if (!isSmtpConfigured()) {
    logger.warn('SMTP not configured; skipping password reset email dispatch', {
      emailDomain: email.includes('@') ? email.split('@')[1] : 'unknown',
    });
    return { delivered: false };
  }

  const transporter = await getTransporter();
  const safeName = escapeHtml(name || 'there');
  const safeUrl = escapeHtml(resetUrl);
  const safeAppName = escapeHtml(env.APP_NAME);
  const ttlMinutes = env.PASSWORD_RESET_TTL_MINUTES;

  await transporter.sendMail({
    from: env.SMTP_FROM,
    to: email,
    subject: `Reset your ${env.APP_NAME} password`,
    text: [
      `Hi ${name || 'there'},`,
      '',
      `A password reset was requested for your ${env.APP_NAME} account.`,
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

  return { delivered: true };
}
