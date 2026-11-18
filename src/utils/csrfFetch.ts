function getCookieValue(name: string): string | null {
  if (typeof document === 'undefined') return null;
  const match = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : null;
}

const originalFetch = window.fetch.bind(window);

let refreshPromise: Promise<boolean> | null = null;
let hasActiveAuthenticatedSession = false;
let adminReauthHandler: (() => Promise<boolean>) | null = null;

export function setSessionActiveFlag(active: boolean) {
  hasActiveAuthenticatedSession = active;
}

export function registerAdminReauthHandler(handler: (() => Promise<boolean>) | null) {
  adminReauthHandler = handler;
}

function buildRequestInit(init?: RequestInit): RequestInit {
  const nextInit: RequestInit = {
    ...init,
    credentials: 'include',
  };
  const method = (nextInit.method || 'GET').toUpperCase();
  if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    const csrfToken = getCookieValue('nyaya_csrf');
    if (csrfToken) {
      const headers = new Headers(nextInit.headers || {});
      if (!headers.has('X-CSRF-Token')) {
        headers.set('X-CSRF-Token', csrfToken);
      }
      nextInit.headers = headers;
    }
  }
  return nextInit;
}

export async function refreshAppSession(): Promise<{ ok: boolean; message?: string; user?: any; session?: any }> {
  if (refreshPromise) {
    const ok = await refreshPromise;
    return { ok };
  }

  let resultMessage: string | undefined;
  let resultData: any = null;

  refreshPromise = (async () => {
    try {
      const res = await originalFetch('/api/auth/refresh', buildRequestInit({ method: 'POST' }));
      const data = await res.json().catch(() => null);
      if (res.ok && data?.success) {
        hasActiveAuthenticatedSession = true;
        resultData = data;
        window.dispatchEvent(new CustomEvent('nyaya:session-refreshed', { detail: data }));
        return true;
      }
      resultMessage = data?.error?.message || 'Your session expired. Please sign in again.';
      return false;
    } catch {
      return false;
    } finally {
      refreshPromise = null;
    }
  })();

  const ok = await refreshPromise;
  return { ok, message: resultMessage, user: resultData?.user, session: resultData?.session };
}

const SKIP_REFRESH_PATHS = new Set([
  '/api/auth/login',
  '/api/auth/register',
  '/api/auth/refresh',
  '/api/auth/logout',
  '/api/auth/reauth',
  '/api/auth/google/link',
]);

window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;

  if (!urlStr.startsWith('/api/')) {
    return originalFetch(input, init);
  }

  const response = await originalFetch(input, buildRequestInit(init));
  const pathname = urlStr.split('?')[0];

  if (response.status === 401 && !SKIP_REFRESH_PATHS.has(pathname)) {
    const refreshResult = await refreshAppSession();
    if (refreshResult.ok) {
      return originalFetch(input, buildRequestInit(init));
    }

    if (hasActiveAuthenticatedSession) {
      hasActiveAuthenticatedSession = false;
      window.dispatchEvent(
        new CustomEvent('nyaya:session-expired', {
          detail: {
            message:
              refreshResult.message ||
              'Your session expired due to inactivity or reached its maximum lifetime. Please sign in again.',
          },
        })
      );
    }
    return response;
  }

  if (response.status === 403 && adminReauthHandler && pathname !== '/api/auth/reauth') {
    const cloned = response.clone();
    const errBody = await cloned.json().catch(() => null);
    if (errBody?.error?.code === 'REAUTH_REQUIRED') {
      const reauthed = await adminReauthHandler();
      if (reauthed) {
        return originalFetch(input, buildRequestInit(init));
      }
    }
  }

  return response;
};
