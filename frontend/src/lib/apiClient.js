import { runtimeConfig } from '../config/runtimeConfig.js';

export function buildApiUrl(path) {
  return `${runtimeConfig.apiBaseUrl}/api${path}`;
}

export class ApiError extends Error {
  constructor(status, code, message, details = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function getErrorMessage(error, fallback = 'Something went wrong. Please try again.') {
  if (!error) return fallback;
  if (error instanceof ApiError) return error.message || fallback;
  if (error instanceof Error) return error.message || fallback;
  return fallback;
}

function isRetryableStatus(status) {
  return status === 502 || status === 503 || status === 504;
}

function linkAbortSignals(externalSignal, controller) {
  if (!externalSignal) return () => {};
  if (externalSignal.aborted) {
    controller.abort(externalSignal.reason);
    return () => {};
  }
  const onAbort = () => controller.abort(externalSignal.reason);
  externalSignal.addEventListener('abort', onAbort, { once: true });
  return () => externalSignal.removeEventListener('abort', onAbort);
}

function waitWithSignal(ms, externalSignal) {
  return new Promise((resolve, reject) => {
    if (externalSignal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const timer = window.setTimeout(() => {
      cleanup();
      resolve();
    }, ms);
    const onAbort = () => {
      window.clearTimeout(timer);
      cleanup();
      reject(new DOMException('Aborted', 'AbortError'));
    };
    const cleanup = () => {
      externalSignal?.removeEventListener('abort', onAbort);
    };
    externalSignal?.addEventListener('abort', onAbort, { once: true });
  });
}

function parseDownloadFilename(contentDisposition, fallback = 'download') {
  if (!contentDisposition) return fallback;
  const utfMatch = /filename\*=UTF-8''([^;]+)/i.exec(contentDisposition);
  if (utfMatch?.[1]) {
    try {
      return decodeURIComponent(utfMatch[1].replace(/["']/g, ''));
    } catch {
      return utfMatch[1];
    }
  }
  const asciiMatch = /filename="?([^";]+)"?/i.exec(contentDisposition);
  return asciiMatch?.[1] || fallback;
}

export async function apiRequest(
  path,
  { method = 'GET', body, signal, isFormData = false, timeoutMs } = {}
) {
  const headers = {
    'X-Requested-With': runtimeConfig.csrfHeaderValue,
  };

  if (body !== undefined && !isFormData) {
    headers['Content-Type'] = 'application/json';
  }

  const effectiveTimeout =
    timeoutMs ??
    (isFormData ? runtimeConfig.uploadTimeoutMs : runtimeConfig.apiTimeoutMs);
  const upperMethod = method.toUpperCase();
  const maxAttempts = upperMethod === 'GET' ? 2 : 1;

  let response;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const controller = new AbortController();
    const unlink = linkAbortSignals(signal, controller);
    const timer = window.setTimeout(() => controller.abort(), effectiveTimeout);

    try {
      response = await fetch(buildApiUrl(path), {
        method: upperMethod,
        credentials: 'include',
        headers,
        body:
          body === undefined
            ? undefined
            : isFormData
              ? body
              : JSON.stringify(body),
        signal: controller.signal,
      });
      window.clearTimeout(timer);
      unlink();

      if (attempt < maxAttempts && isRetryableStatus(response.status)) {
        await waitWithSignal(runtimeConfig.apiRetryDelayMs, signal);
        continue;
      }
      break;
    } catch (err) {
      window.clearTimeout(timer);
      unlink();

      if (signal?.aborted) {
        throw err;
      }

      const isTimedOut = err?.name === 'AbortError';
      if (attempt < maxAttempts) {
        await waitWithSignal(runtimeConfig.apiRetryDelayMs, signal);
        continue;
      }

      if (isTimedOut) {
        throw new ApiError(408, 'REQUEST_TIMEOUT', 'Request timed out. Please try again.');
      }

      throw new ApiError(
        0,
        'NETWORK_ERROR',
        'Unable to reach the server. Please check your connection.'
      );
    }
  }

  let payload = null;
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    const errObj = payload?.error;
    if (
      response.status === 401 &&
      !path.startsWith('/auth/login') &&
      !path.startsWith('/auth/me') &&
      !path.startsWith('/auth/forgot-password') &&
      !path.startsWith('/auth/reset-password') &&
      !path.startsWith('/auth/bootstrap')
    ) {
      window.dispatchEvent(new CustomEvent('pf:unauthorized'));
    } else if (response.status === 403 && errObj?.code === 'PASSWORD_CHANGE_REQUIRED') {
      window.dispatchEvent(new CustomEvent('pf:password-change-required'));
    }

    throw new ApiError(
      response.status,
      errObj?.code || 'REQUEST_FAILED',
      errObj?.message || `Request failed (${response.status})`,
      errObj?.details ?? null
    );
  }

  return payload;
}

export async function downloadFileFromApi(path, { filename = 'attachment', signal } = {}) {
  const controller = new AbortController();
  const unlink = linkAbortSignals(signal, controller);
  const timer = window.setTimeout(
    () => controller.abort(),
    runtimeConfig.uploadTimeoutMs
  );

  let response;
  try {
    response = await fetch(buildApiUrl(path), {
      method: 'GET',
      credentials: 'include',
      headers: {
        'X-Requested-With': runtimeConfig.csrfHeaderValue,
      },
      signal: controller.signal,
    });
  } catch (err) {
    window.clearTimeout(timer);
    unlink();
    if (signal?.aborted) throw err;
    throw new ApiError(
      0,
      'NETWORK_ERROR',
      'Unable to download the file right now. Please try again.'
    );
  }

  window.clearTimeout(timer);
  unlink();

  const contentType = response.headers.get('content-type') || '';
  if (!response.ok) {
    let payload = null;
    if (contentType.includes('application/json')) {
      try {
        payload = await response.json();
      } catch {
        payload = null;
      }
    }
    const errObj = payload?.error;
    throw new ApiError(
      response.status,
      errObj?.code || 'DOWNLOAD_FAILED',
      errObj?.message || `Download failed (${response.status})`,
      errObj?.details ?? null
    );
  }

  if (contentType.includes('application/json')) {
    const data = await response.json();
    if (data?.url) {
      const a = document.createElement('a');
      a.href = data.url;
      a.download = filename;
      a.rel = 'noopener noreferrer';
      document.body.appendChild(a);
      a.click();
      a.remove();
      return;
    }
  }

  const blob = await response.blob();
  const resolvedName = parseDownloadFilename(
    response.headers.get('content-disposition'),
    filename
  );
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = resolvedName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
}

export const api = {
  get(path, options) {
    return apiRequest(path, { ...options, method: 'GET' });
  },
  post(path, body, options) {
    return apiRequest(path, { ...options, method: 'POST', body });
  },
  patch(path, body, options) {
    return apiRequest(path, { ...options, method: 'PATCH', body });
  },
  delete(path, body, options) {
    return apiRequest(path, { ...options, method: 'DELETE', body });
  },
  upload(path, formData, options) {
    return apiRequest(path, {
      ...options,
      method: 'POST',
      body: formData,
      isFormData: true,
    });
  },
  downloadBlob(path, options) {
    return downloadFileFromApi(path, options);
  },
};
