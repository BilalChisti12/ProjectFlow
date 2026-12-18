import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import {
  defaultCreateTransport,
  escapeHtml,
  getHeader,
  readJsonBody,
  resolveAppOrigin,
  resolveMaxBodyBytes,
  resolveSmtpFrom,
  sendJson,
} from './mailerCommon.js';

const ROLE_LABELS = {
  ADMIN: 'Administrator',
  EMPLOYEE: 'Employee',
};

const payloadSchema = z.object({
  workspaceId: z.string().trim().min(1, 'workspaceId is required'),
  to: z.string().trim().email('Valid recipient email is required'),
  name: z.string().trim().min(1, 'Recipient name is required').max(80),
  email: z.string().trim().email('Valid account email is required'),
  temporaryPassword: z.string().min(1, 'Temporary password is required').max(128),
  role: z.enum(['ADMIN', 'EMPLOYEE']).default('EMPLOYEE'),
  isReset: z.boolean().optional().default(false),
});

let cachedVercelApiOrigin;

function resolveVercelBackendOrigin() {
  if (cachedVercelApiOrigin !== undefined) {
    return cachedVercelApiOrigin;
  }

  try {
    const __dirname = path.dirname(fileURLToPath(import.meta.url));
    const vercelConfigPath = path.resolve(__dirname, '../../vercel.json');
    const raw = fs.readFileSync(vercelConfigPath, 'utf8');
    const parsed = JSON.parse(raw);
    const apiRewrite = (parsed.rewrites || []).find(
      (rule) =>
        typeof rule?.source === 'string' &&
        rule.source.startsWith('/api/') &&
        typeof rule?.destination === 'string' &&
        /^https?:\/\//i.test(rule.destination)
    );
    cachedVercelApiOrigin = apiRewrite ? new URL(apiRewrite.destination).origin : '';
  } catch {
    cachedVercelApiOrigin = '';
  }

  return cachedVercelApiOrigin;
}

function isSameHostOrigin(urlValue, requestHost) {
  if (!urlValue || !requestHost) return true;
  try {
    return new URL(urlValue).host === requestHost;
  } catch {
    return false;
  }
}

function resolveBackendOrigin(envObj) {
  const configured = (envObj.API_URL || envObj.VITE_API_TARGET || '').trim();
  if (configured) {
    return configured.replace(/\/$/, '');
  }
  const vercelOrigin = resolveVercelBackendOrigin();
  if (vercelOrigin) {
    return vercelOrigin;
  }
  if (envObj.VERCEL) {
    return '';
  }
  const backendPort = Number(envObj.BACKEND_PORT) || 4000;
  return `http://127.0.0.1:${backendPort}`;
}

function buildCredentialsEmail({
  appName = 'ProjectFlow',
  name,
  email,
  temporaryPassword,
  workspaceName,
  role,
  invitedByName,
  loginUrl,
  isReset,
}) {
  const roleLabel = ROLE_LABELS[role] || role;
  const subject = isReset
    ? `Your ${workspaceName} ${appName} temporary password reset`
    : `Your ${workspaceName} ${appName} account credentials`;

  const introText = isReset
    ? `${invitedByName} reset your temporary password for ${workspaceName} on ${appName}.`
    : `${invitedByName} has added you to ${workspaceName} on ${appName} as a ${roleLabel}.`;

  const introHtml = isReset
    ? `<strong>${escapeHtml(invitedByName)}</strong> reset your temporary password for <strong>${escapeHtml(workspaceName)}</strong> on <strong>${escapeHtml(appName)}</strong>.`
    : `<strong>${escapeHtml(invitedByName)}</strong> added your employee account on <strong>${escapeHtml(appName)}</strong> with the role <strong>${escapeHtml(roleLabel)}</strong>.`;

  const text = [
    `Hi ${name},`,
    '',
    introText,
    '',
    'Your sign-in credentials:',
    `  Login URL: ${loginUrl}`,
    `  Email: ${email}`,
    `  Temporary Password: ${temporaryPassword}`,
    '',
    'Please sign in with this temporary password and update your password from Profile Settings.',
  ].join('\n');

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; color: #0f172a; line-height: 1.55;">
      <h2 style="margin: 0 0 12px; color: #312e81;">Welcome to ${escapeHtml(workspaceName)}</h2>
      <p style="margin: 0 0 16px;">Hi ${escapeHtml(name)},</p>
      <p style="margin: 0 0 16px;">${introHtml}</p>
      <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 16px; margin: 0 0 16px;">
        <p style="margin: 0 0 8px; font-size: 13px; color: #475569;">Sign-in Credentials</p>
        <p style="margin: 0 0 6px;"><strong>Email:</strong> ${escapeHtml(email)}</p>
        <p style="margin: 0 0 6px;"><strong>Temporary Password:</strong> <code style="background: #e0e7ff; color: #3730a3; padding: 2px 6px; border-radius: 4px; font-size: 14px;">${escapeHtml(temporaryPassword)}</code></p>
        <p style="margin: 0;"><strong>Login URL:</strong> <a href="${escapeHtml(loginUrl)}" style="color: #4f46e5;">${escapeHtml(loginUrl)}</a></p>
      </div>
      <p style="margin: 0; font-size: 13px; color: #475569;">
        For security, please change your temporary password after your first login under Profile Settings.
      </p>
    </div>
  `.trim();

  return { subject, text, html };
}

async function defaultVerifyAdmin({ cookie, workspaceId, envObj, fetchFn }) {
  const backendOrigin = resolveBackendOrigin(envObj);
  if (!backendOrigin) {
    return {
      ok: false,
      status: 500,
      code: 'BACKEND_URL_MISSING',
      message: 'API_URL is not configured for credential verification.',
    };
  }
  const verifyTimeout = Number(envObj.API_VERIFY_TIMEOUT_MS) || 15000;
  let authRes;
  try {
    const fetchOptions = {
      method: 'GET',
      headers: { cookie },
    };
    if (typeof AbortSignal?.timeout === 'function') {
      fetchOptions.signal = AbortSignal.timeout(verifyTimeout);
    }
    authRes = await fetchFn(`${backendOrigin}/api/auth/me`, fetchOptions);
  } catch (err) {
    return {
      ok: false,
      status: err?.name === 'TimeoutError' ? 504 : 502,
      code: 'AUTH_UPSTREAM_UNAVAILABLE',
      message:
        err?.name === 'TimeoutError'
          ? 'Backend API took too long to verify administrator session (Render cold start).'
          : 'Unable to verify administrator session with the backend API.',
    };
  }

  if (!authRes.ok) {
    if (authRes.status === 429) {
      return {
        ok: false,
        status: 429,
        code: 'RATE_LIMITED',
        message: 'Rate limited while verifying administrator session. Please retry shortly.',
      };
    }
    if (authRes.status >= 500) {
      return {
        ok: false,
        status: 502,
        code: 'AUTH_UPSTREAM_UNAVAILABLE',
        message: 'Backend API unavailable while verifying administrator session.',
      };
    }
    return {
      ok: false,
      status: 401,
      code: 'UNAUTHORIZED',
      message: 'Authentication required to send employee credentials.',
    };
  }

  const authData = await authRes.json().catch(() => null);
  const workspace = (authData?.workspaces || []).find(
    (ws) => String(ws._id) === String(workspaceId) && ws.role === 'ADMIN'
  );

  if (!workspace) {
    return {
      ok: false,
      status: 403,
      code: 'FORBIDDEN',
      message: 'Only workspace administrators can send employee credential emails.',
    };
  }

  return {
    ok: true,
    workspaceName: workspace.name,
    invitedByName: authData?.user?.name || 'Workspace Admin',
  };
}

/**
 * Create the Vercel Serverless / Vite dev HTTP handler for sending employee
 * credentials via Nodemailer.
 */
export function createSendCredentialsHandler({
  env: envOverride,
  fetchFn = globalThis.fetch,
  verifyAdmin = defaultVerifyAdmin,
  createTransport = defaultCreateTransport,
} = {}) {
  return async function sendCredentialsHandler(req, res) {
    if (req.method !== 'POST') {
      return sendJson(
        res,
        405,
        { error: { code: 'METHOD_NOT_ALLOWED', message: 'Method not allowed' } },
        { Allow: 'POST' }
      );
    }

    const requestHost = (getHeader(req, 'x-forwarded-host') || getHeader(req, 'host')).trim();
    const origin = getHeader(req, 'origin').trim();
    const referer = getHeader(req, 'referer').trim();
    const requestedWith = getHeader(req, 'x-requested-with').trim();

    if (
      requestedWith !== 'ProjectFlow' ||
      (origin && !isSameHostOrigin(origin, requestHost)) ||
      (!origin && referer && !isSameHostOrigin(referer, requestHost))
    ) {
      return sendJson(res, 403, {
        error: { code: 'CSRF_FORBIDDEN', message: 'Cross-origin or untrusted request blocked' },
      });
    }

    const contentType = getHeader(req, 'content-type').toLowerCase();
    if (!contentType.includes('application/json')) {
      return sendJson(res, 415, {
        error: { code: 'UNSUPPORTED_MEDIA_TYPE', message: 'Content-Type must be application/json' },
      });
    }

    const cookie = getHeader(req, 'cookie').trim();
    if (!cookie) {
      return sendJson(res, 401, {
        error: { code: 'UNAUTHORIZED', message: 'Authentication required to send employee credentials.' },
      });
    }

    const envObj = envOverride || process.env;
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

    const parsed = payloadSchema.safeParse(rawBody);
    if (!parsed.success) {
      return sendJson(res, 400, {
        error: {
          code: 'VALIDATION_ERROR',
          message: parsed.error.issues[0]?.message || 'Invalid email payload',
        },
      });
    }

    const authCheck = await verifyAdmin({
      cookie,
      workspaceId: parsed.data.workspaceId,
      envObj,
      fetchFn,
    });

    if (!authCheck.ok) {
      return sendJson(res, authCheck.status, {
        error: { code: authCheck.code, message: authCheck.message },
      });
    }

    const appName = (envObj.APP_NAME || '').trim() || 'ProjectFlow';
    const loginUrl = `${resolveAppOrigin(req, envObj)}/login`;
    const { subject, text, html } = buildCredentialsEmail({
      appName,
      name: parsed.data.name,
      email: parsed.data.email,
      temporaryPassword: parsed.data.temporaryPassword,
      workspaceName: authCheck.workspaceName,
      role: parsed.data.role,
      invitedByName: authCheck.invitedByName,
      loginUrl,
      isReset: parsed.data.isReset,
    });

    const mailOptions = {
      from: resolveSmtpFrom(envObj, appName),
      to: parsed.data.to,
      subject,
      text,
      html,
    };

    const { smtpConfigured, transporter } = createTransport(envObj);

    try {
      const info = await transporter.sendMail(mailOptions);
      if (!smtpConfigured) {
        return sendJson(res, 200, {
          sent: false,
          mode: 'preview',
          reason:
            'SMTP is not configured on this Vercel deployment; share or copy the temporary password directly.',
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
      return sendJson(res, 200, {
        sent: false,
        mode: 'error',
        reason: err?.message || 'Failed to deliver credential email',
        messageId: null,
      });
    }
  };
}
