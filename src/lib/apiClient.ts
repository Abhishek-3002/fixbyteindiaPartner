/**
 * Safe JSON response parser for browser API calls.
 * Prevents raw SyntaxError messages like `Unexpected token 'T', "The page c"... is not valid JSON`
 * when a host, proxy, or CDN returns plain text or HTML (for example 404/502 error pages).
 */
export interface ParsedApiResponse<T = Record<string, unknown>> {
  ok: boolean;
  status: number;
  data: T | null;
  error: string | null;
  isJson: boolean;
}

export async function parseJsonResponse<T = Record<string, unknown>>(
  res: Response,
  fallbackError = 'Request failed. Please try again.',
): Promise<ParsedApiResponse<T>> {
  const rawText = await res.text();
  const contentType = res.headers.get('content-type') ?? '';
  const trimmed = rawText.trim();

  if (trimmed.length === 0) {
    return {
      ok: res.ok,
      status: res.status,
      data: null,
      error: res.ok ? null : fallbackError,
      isJson: false,
    };
  }

  const looksLikeJson =
    contentType.includes('application/json') ||
    trimmed.startsWith('{') ||
    trimmed.startsWith('[');

  if (looksLikeJson) {
    try {
      const parsed = JSON.parse(trimmed) as T & { error?: string; message?: string };
      const errMsg =
        !res.ok && parsed && typeof parsed === 'object' && typeof parsed.error === 'string'
          ? parsed.error
          : !res.ok
            ? fallbackError
            : null;
      return {
        ok: res.ok,
        status: res.status,
        data: parsed,
        error: errMsg,
        isJson: true,
      };
    } catch {
      // Fall through to non-JSON handling below
    }
  }

  if (res.status === 404) {
    return {
      ok: false,
      status: res.status,
      data: null,
      error:
        'Login API endpoint not found on this host. Please open the full-stack FIXBYTE INDIA server URL where the backend API is running (static-only deployments cannot process logins).',
      isJson: false,
    };
  }

  if (res.status === 502 || res.status === 503 || res.status === 504) {
    return {
      ok: false,
      status: res.status,
      data: null,
      error: 'The authentication server is temporarily unavailable. Please try again shortly.',
      isJson: false,
    };
  }

  return {
    ok: false,
    status: res.status,
    data: null,
    error: `Unexpected server response (${res.status || 'network'}). Please ensure the backend server is running and try again.`,
    isJson: false,
  };
}
