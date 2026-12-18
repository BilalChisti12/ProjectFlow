const appName = (import.meta.env.VITE_APP_NAME || '').trim() || 'ProjectFlow';
const maxUploadRaw = Number(import.meta.env.VITE_MAX_ATTACHMENT_SIZE_MB);
const maxAttachmentSizeMb =
  Number.isFinite(maxUploadRaw) && maxUploadRaw > 0 ? maxUploadRaw : 5;

const rawDepts = (import.meta.env.VITE_DEFAULT_DEPARTMENTS || '').trim();
const defaultDepartments = rawDepts
  ? rawDepts
      .split(',')
      .map((d) => d.trim())
      .filter(Boolean)
  : ['Engineering', 'Product', 'QA', 'Design'];

const isTestMode = import.meta.env.MODE === 'test';
const demoLoginRequested =
  (!import.meta.env.PROD && import.meta.env.VITE_ENABLE_DEMO_LOGIN === 'true') ||
  isTestMode;
const demoPassword = demoLoginRequested
  ? (import.meta.env.VITE_DEMO_PASSWORD || '').trim() ||
    (isTestMode ? 'Password123' : '')
  : '';

const demoSpecs = [
  { label: 'Admin', key: 'VITE_DEMO_ADMIN_EMAIL', testEmail: 'admin@projectflow.dev' },
  { label: 'Project Manager', key: 'VITE_DEMO_PM_EMAIL', testEmail: 'pm@projectflow.dev' },
  { label: 'Team Lead', key: 'VITE_DEMO_LEAD_EMAIL', testEmail: 'lead@projectflow.dev' },
  { label: 'Member (Dev)', key: 'VITE_DEMO_DEV_EMAIL', testEmail: 'dev@projectflow.dev' },
  { label: 'Member (QA)', key: 'VITE_DEMO_QA_EMAIL', testEmail: 'qa@projectflow.dev' },
];

const demoAccounts =
  demoLoginRequested && demoPassword
    ? demoSpecs
        .map((spec) => {
          const email =
            (import.meta.env[spec.key] || '').trim() ||
            (isTestMode ? spec.testEmail : '');
          return email
            ? { label: spec.label, email, password: demoPassword }
            : null;
        })
        .filter(Boolean)
    : [];

const apiTimeoutRaw = Number(import.meta.env.VITE_API_TIMEOUT_MS);
const uploadTimeoutRaw = Number(import.meta.env.VITE_UPLOAD_TIMEOUT_MS);
const retryDelayRaw = Number(import.meta.env.VITE_API_RETRY_DELAY_MS);

export const runtimeConfig = {
  appName,
  apiBaseUrl: (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/$/, ''),
  csrfHeaderValue:
    (import.meta.env.VITE_CSRF_HEADER_VALUE || '').trim() || 'ProjectFlow',
  apiTimeoutMs:
    Number.isFinite(apiTimeoutRaw) && apiTimeoutRaw >= 1000 ? apiTimeoutRaw : 25000,
  uploadTimeoutMs:
    Number.isFinite(uploadTimeoutRaw) && uploadTimeoutRaw >= 5000
      ? uploadTimeoutRaw
      : 60000,
  apiRetryDelayMs:
    Number.isFinite(retryDelayRaw) && retryDelayRaw >= 100 ? retryDelayRaw : 750,
  maxAttachmentSizeMb,
  maxAttachmentBytes: maxAttachmentSizeMb * 1024 * 1024,
  defaultWorkspaceName:
    (import.meta.env.VITE_DEFAULT_WORKSPACE_NAME || '').trim() || 'Engineering HQ',
  defaultDepartments,
  emailPlaceholder:
    (import.meta.env.VITE_EMAIL_PLACEHOLDER || '').trim() || 'you@company.com',
  demoLoginEnabled: demoAccounts.length > 0,
  demoAccounts,
};
