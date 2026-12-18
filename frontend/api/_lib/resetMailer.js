import { z } from 'zod';
import {
  defaultCreateTransport,
  escapeHtml,
  extractBearerToken,
  getHeader,
  readJsonBody,
  resolveMaxBodyBytes,
  resolveSmtpFrom,
  sendJson,
  verifyTimingSafeSecret,
} from './mailerCommon.js';

const resetPayloadSchema = z.object({
  to: z.string().trim().email('Valid recipient email is required'),
  name: z.string().trim().max(80).optional().default(''),
  resetUrl: z.string().trim().url('Valid resetUrl is required').max(1024),
  ttlMinutes: z.coerce.number().int().min(5).max(1440).optional().default(30),
});

function validateResetUrlOrigin(resetUrl, envObj) {
  let parsedReset;
  try {
    parsedReset = new URL(resetUrl);
  } catch {
    return { ok: false, reason: 'Invalid resetUrl format' };
  }

  if (parsedReset.protocol !== 'https:' && parsedReset.protocol !== 'http:') {
    return { ok: false, reason: 'resetUrl must use http or https' };
  }

  const configuredAppUrl = (envObj?.APP_URL || '').trim();
  if (configuredAppUrl) {
    try {
      const expectedOrigin = new URL(configuredAppUrl).origin;
      if (parsedReset.origin !== expectedOrigin) {
        return {
          ok: false,
          reason: 'resetUrl origin does not match configured APP_URL',
        };
      }
    } catch {
      return { ok: false, reason: 'Invalid server APP_URL configuration' };
    }
  }

  return { ok: true };
}

function buildResetEmail({ appName = 'ProjectFlow', name, resetUrl, ttlMinutes }) {
  const displayName = name || 'there';
  const safeName = escapeHtml(displayName);
  const safeUrl = escapeHtml(resetUrl);
  const safeAppName = escapeHtml(appName);

  const subject = `Reset your ${appName} password`;
  const text = [
    `Hi ${displayName},`,
    '',
    `A password reset was requested for your ${appName} account.`,
    `Use this link within ${ttlMinutes} minutes to choose a new password: ${resetUrl}`,
    '',
    'If you did not request this, you can safely ignore this message.',
  ].join('\n');

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; color: #18181b; line-height: 1.55;">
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
  `.trim();

  return { subject, text, html };
}

/**
 * Create the Vercel Serverless handler that dispatches backend password-reset
 * emails via Nodemailer on behalf of the Render API over authenticated HTTPS.
 */
export function createSendResetEmailHandler({
  env: envOverride,
  createTransport = defaultCreateTransport,
} = {}) {
  return async function sendResetEmailHandler(req, res) {
    if (req.method !== 'POST') {
      return sendJson(
        res,
        405,
        { error: { code: 'METHOD_NOT_ALLOWED', message: 'Method not allowed' } },
        { Allow: 'POST' }
      );
    }

    const envObj = envOverride || process.env;
    const expectedSecret = (envObj.MAIL_WEBHOOK_SECRET || '').trim();
    if (!expectedSecret) {
      return sendJson(res, 503, {
        error: {
          code: 'MAIL_WEBHOOK_DISABLED',
          message: 'MAIL_WEBHOOK_SECRET is not configured.',
        },
      });
    }

    const providedSecret =
      getHeader(req, 'x-mail-secret').trim() || extractBearerToken(req);
    if (!verifyTimingSafeSecret(expectedSecret, providedSecret)) {
      return sendJson(res, 401, {
        error: {
          code: 'UNAUTHORIZED',
          message: 'Valid webhook secret is required.',
        },
      });
    }

    const contentType = getHeader(req, 'content-type').toLowerCase();
    if (!contentType.includes('application/json')) {
      return sendJson(res, 415, {
        error: { code: 'UNSUPPORTED_MEDIA_TYPE', message: 'Content-Type must be application/json' },
      });
    }

    let rawBody;
    try {
      rawBody = await readJsonBody(req, resolveMaxBodyBytes(envObj));
    } catch (err) {
      return sendJson(res, err?.status || 400, {
        error: {
          code: err?.status === 413 ? 'PAYLOAD_TOO_LARGE' : 'INVALID_JSON',
          message: err?.message || 'Invalid JSON request body',
        },
      });
    }

    const parsed = resetPayloadSchema.safeParse(rawBody);
    if (!parsed.success) {
      return sendJson(res, 400, {
        error: {
          code: 'VALIDATION_ERROR',
          message: parsed.error.issues[0]?.message || 'Invalid password reset payload',
        },
      });
    }

    const urlCheck = validateResetUrlOrigin(parsed.data.resetUrl, envObj);
    if (!urlCheck.ok) {
      return sendJson(res, 400, {
        error: {
          code: 'INVALID_RESET_URL',
          message: urlCheck.reason,
        },
      });
    }

    const appName = (envObj.APP_NAME || '').trim() || 'ProjectFlow';
    const { subject, text, html } = buildResetEmail({
      appName,
      name: parsed.data.name,
      resetUrl: parsed.data.resetUrl,
      ttlMinutes: parsed.data.ttlMinutes,
    });

    const { smtpConfigured, transporter } = createTransport(envObj);
    try {
      const info = await transporter.sendMail({
        from: resolveSmtpFrom(envObj, appName),
        to: parsed.data.to,
        subject,
        text,
        html,
      });

      if (!smtpConfigured) {
        return sendJson(res, 200, {
          sent: false,
          mode: 'preview',
          reason: 'SMTP is not configured on this Vercel deployment.',
          messageId: info?.messageId || null,
        });
      }

      return sendJson(res, 200, {
        sent: true,
        mode: 'smtp',
        reason: '',
        messageId: info?.messageId || null,
      });
    } catch (err) {
      return sendJson(res, 502, {
        sent: false,
        mode: 'error',
        reason: err?.message || 'Failed to deliver password reset email',
        messageId: null,
      });
    }
  };
}
