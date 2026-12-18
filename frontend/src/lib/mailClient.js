import { api, getErrorMessage } from './apiClient.js';

/**
 * Dispatch provisioned employee credentials via the Vercel serverless mailer
 * (`/api/send-credentials`), falling back cleanly when SMTP is unconfigured or errors.
 */
export async function sendEmployeeCredentialsEmail({
  workspaceId,
  to,
  name,
  email,
  temporaryPassword,
  role = 'EMPLOYEE',
  isReset = false,
}) {
  try {
    const res = await api.post('/send-credentials', {
      workspaceId,
      to,
      name,
      email,
      temporaryPassword,
      role,
      isReset,
    });
    if (res && typeof res.sent === 'boolean') {
      return res;
    }
    return {
      sent: false,
      mode: 'preview',
      reason: 'Email service returned an unexpected response; copy and share credentials manually.',
    };
  } catch (err) {
    return {
      sent: false,
      mode: 'error',
      reason: getErrorMessage(err, 'Failed to deliver credential email'),
    };
  }
}
