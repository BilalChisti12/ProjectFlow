// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { createSendCredentialsHandler } from '../../api/_lib/credentialsMailer.js';

function createMockRes() {
  const res = {
    statusCode: 200,
    headers: {},
    body: null,
    setHeader(name, value) {
      this.headers[name.toLowerCase()] = value;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(data) {
      this.body = data;
      return this;
    },
    end(raw) {
      this.body = raw ? JSON.parse(raw) : null;
    },
  };
  return res;
}

function createReq({
  method = 'POST',
  headers = {},
  body = {
    workspaceId: 'ws1',
    to: 'priya@projectflow.dev',
    name: 'Priya Nair',
    email: 'priya@projectflow.dev',
    temporaryPassword: 'TempPass9@xy',
    role: 'EMPLOYEE',
  },
} = {}) {
  return {
    method,
    headers: {
      host: 'projectflow.vercel.app',
      origin: 'https://projectflow.vercel.app',
      'content-type': 'application/json',
      'x-requested-with': 'ProjectFlow',
      cookie: 'pf_token=valid.jwt.token',
      ...headers,
    },
    body,
  };
}

describe('Vercel Serverless /api/send-credentials Handler', () => {
  it('rejects non-POST methods, missing CSRF headers, cross-origin requests, and unauthenticated callers', async () => {
    const handler = createSendCredentialsHandler();

    const getRes = createMockRes();
    await handler(createReq({ method: 'GET' }), getRes);
    expect(getRes.statusCode).toBe(405);

    const csrfRes = createMockRes();
    await handler(createReq({ headers: { 'x-requested-with': '' } }), csrfRes);
    expect(csrfRes.statusCode).toBe(403);

    const crossOriginRes = createMockRes();
    await handler(createReq({ headers: { origin: 'https://evil.example' } }), crossOriginRes);
    expect(crossOriginRes.statusCode).toBe(403);

    const noCookieRes = createMockRes();
    await handler(createReq({ headers: { cookie: '' } }), noCookieRes);
    expect(noCookieRes.statusCode).toBe(401);
  });

  it('rejects non-admin users when verified against /api/auth/me', async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        user: { _id: 'u2', name: 'Member User' },
        workspaces: [{ _id: 'ws1', name: 'ProjectFlow', role: 'EMPLOYEE' }],
      }),
    }));

    const handler = createSendCredentialsHandler({
      env: { API_URL: 'https://projectflow-api.onrender.com' },
      fetchFn: fetchMock,
    });

    const res = createMockRes();
    await handler(createReq(), res);
    expect(res.statusCode).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
    expect(fetchMock).toHaveBeenCalledWith(
      'https://projectflow-api.onrender.com/api/auth/me',
      expect.objectContaining({
        method: 'GET',
        headers: { cookie: 'pf_token=valid.jwt.token' },
      })
    );
  });

  it('returns preview mode when SMTP_HOST is unset and sends via nodemailer when configured', async () => {
    const verifyAdmin = vi.fn(async () => ({
      ok: true,
      workspaceName: 'ProjectFlow',
      invitedByName: 'Bilal Chisti',
    }));

    // 1. Preview mode (no SMTP_HOST)
    const previewHandler = createSendCredentialsHandler({
      env: { APP_URL: 'https://projectflow.vercel.app' },
      verifyAdmin,
    });
    const previewRes = createMockRes();
    await previewHandler(createReq(), previewRes);
    expect(previewRes.statusCode).toBe(200);
    expect(previewRes.body.sent).toBe(false);
    expect(previewRes.body.mode).toBe('preview');

    // 2. SMTP mode with mocked transporter
    const sendMail = vi.fn(async () => ({ messageId: '<abc123@smtp.test>' }));
    const smtpHandler = createSendCredentialsHandler({
      env: {
        APP_URL: 'https://projectflow.vercel.app',
        SMTP_HOST: 'smtp.example.com',
        SMTP_FROM: 'ProjectFlow <noreply@projectflow.dev>',
      },
      verifyAdmin,
      createTransport: () => ({
        smtpConfigured: true,
        transporter: { sendMail },
      }),
    });

    const smtpRes = createMockRes();
    await smtpHandler(
      createReq({
        body: {
          workspaceId: 'ws1',
          to: 'priya@projectflow.dev',
          name: 'Priya <Nair>',
          email: 'priya@projectflow.dev',
          temporaryPassword: 'TempPass9@xy',
          role: 'EMPLOYEE',
          isReset: false,
        },
      }),
      smtpRes
    );

    expect(smtpRes.statusCode).toBe(200);
    expect(smtpRes.body).toEqual({
      sent: true,
      mode: 'smtp',
      reason: '',
      messageId: '<abc123@smtp.test>',
    });
    expect(sendMail).toHaveBeenCalledTimes(1);
    const mailArgs = sendMail.mock.calls[0][0];
    expect(mailArgs.from).toBe('ProjectFlow <noreply@projectflow.dev>');
    expect(mailArgs.to).toBe('priya@projectflow.dev');
    expect(mailArgs.subject).toContain('ProjectFlow');
    expect(mailArgs.text).toContain('TempPass9@xy');
    expect(mailArgs.text).toContain('https://projectflow.vercel.app/login');
    expect(mailArgs.html).toContain('Priya &lt;Nair&gt;');

    // 3. SMTP failure returns graceful error fallback so admin still gets temporary password
    const failHandler = createSendCredentialsHandler({
      env: { SMTP_HOST: 'smtp.example.com' },
      verifyAdmin,
      createTransport: () => ({
        smtpConfigured: true,
        transporter: {
          sendMail: vi.fn(async () => {
            throw new Error('ECONNREFUSED smtp.example.com:587');
          }),
        },
      }),
    });
    const failRes = createMockRes();
    await failHandler(createReq({ body: { workspaceId: 'ws1', to: 'p@x.dev', name: 'P', email: 'p@x.dev', temporaryPassword: 'Pass123!', isReset: true } }), failRes);
    expect(failRes.statusCode).toBe(200);
    expect(failRes.body).toEqual({
      sent: false,
      mode: 'error',
      reason: 'ECONNREFUSED smtp.example.com:587',
      messageId: null,
    });
  });
});
