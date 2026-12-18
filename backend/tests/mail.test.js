import { describe, expect, it, vi } from 'vitest';
import {
  isMailWebhookConfigured,
  sendPasswordResetEmail,
} from '../src/services/mail.service.js';

describe('Backend Mail Service (Vercel HTTPS Relay & Fallbacks)', () => {
  it('relays password reset emails to the Vercel webhook endpoint when MAIL_WEBHOOK_SECRET is configured', async () => {
    const mockFetch = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ sent: true, mode: 'smtp', reason: '', messageId: '<ok@test>' }),
    }));

    const config = {
      APP_NAME: 'ProjectFlow',
      PASSWORD_RESET_TTL_MINUTES: 30,
      MAIL_WEBHOOK_URL: 'https://projectflow.vercel.app/api/send-reset-email',
      MAIL_WEBHOOK_SECRET: 'shared-mail-secret',
      MAIL_WEBHOOK_TIMEOUT_MS: 10000,
      isTest: true,
    };

    expect(isMailWebhookConfigured(config)).toBe(true);

    const result = await sendPasswordResetEmail(
      {
        email: 'user@projectflow.dev',
        name: 'Asha',
        resetUrl: 'https://projectflow.vercel.app/reset-password?token=tok123',
      },
      { fetchFn: mockFetch, config }
    );

    expect(result).toEqual({ delivered: true, mode: 'webhook' });
    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toBe('https://projectflow.vercel.app/api/send-reset-email');
    expect(init.method).toBe('POST');
    expect(init.headers['X-Mail-Secret']).toBe('shared-mail-secret');
    expect(JSON.parse(init.body)).toEqual({
      to: 'user@projectflow.dev',
      name: 'Asha',
      resetUrl: 'https://projectflow.vercel.app/reset-password?token=tok123',
      ttlMinutes: 30,
    });
  });

  it('throws on webhook HTTP failure and returns preview when Vercel SMTP is unconfigured', async () => {
    const config = {
      PASSWORD_RESET_TTL_MINUTES: 30,
      MAIL_WEBHOOK_URL: 'https://projectflow.vercel.app/api/send-reset-email',
      MAIL_WEBHOOK_SECRET: 'shared-mail-secret',
      MAIL_WEBHOOK_TIMEOUT_MS: 10000,
      isTest: false,
    };

    const previewFetch = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ sent: false, mode: 'preview', reason: 'SMTP not configured' }),
    }));
    const previewRes = await sendPasswordResetEmail(
      {
        email: 'user@projectflow.dev',
        name: 'Asha',
        resetUrl: 'https://projectflow.vercel.app/reset-password?token=tok123',
      },
      { fetchFn: previewFetch, config }
    );
    expect(previewRes).toEqual({ delivered: false, mode: 'preview' });

    const errorFetch = vi.fn(async () => ({
      ok: false,
      status: 502,
      json: async () => ({ sent: false, mode: 'error', reason: '535 Authentication failed' }),
    }));
    await expect(
      sendPasswordResetEmail(
        {
          email: 'user@projectflow.dev',
          name: 'Asha',
          resetUrl: 'https://projectflow.vercel.app/reset-password?token=tok123',
        },
        { fetchFn: errorFetch, config }
      )
    ).rejects.toThrow('535 Authentication failed');
  });

  it('skips outbound webhook calls cleanly in test mode when fetchFn is not supplied', async () => {
    const res = await sendPasswordResetEmail(
      {
        email: 'user@projectflow.dev',
        name: 'Asha',
        resetUrl: 'https://projectflow.vercel.app/reset-password?token=tok123',
      },
      {
        config: {
          MAIL_WEBHOOK_URL: 'https://projectflow.vercel.app/api/send-reset-email',
          MAIL_WEBHOOK_SECRET: 'shared-mail-secret',
          isTest: true,
        },
      }
    );

    expect(res).toEqual({ delivered: false, mode: 'test-skipped' });
  });
});
