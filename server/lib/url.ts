/**
 * SITEPOINT 2.0 — Validated Origin & Token URL Builder (Express Local Dev Parity)
 *
 * Security rules:
 * - NEVER reads untrusted X-Forwarded-Host or Host headers.
 * - Uses validated APP_BASE_URL (or APP_URL fallback) when configured.
 * - Enforces HTTPS for all non-localhost origins.
 */

export class AppBaseUrlError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AppBaseUrlError';
  }
}

function isLoopbackHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return lower === 'localhost' || lower === '127.0.0.1' || lower === '[::1]';
}

function isProductionRuntime(): boolean {
  return process.env.ENVIRONMENT === 'production' || process.env.NODE_ENV === 'production';
}

function parseAllowedOrigins(raw?: string): Set<string> | null {
  if (!raw || !raw.trim()) return null;
  const set = new Set<string>();
  for (const entry of raw.split(',')) {
    const trimmed = entry.trim();
    if (!trimmed) continue;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'https:' || (parsed.protocol === 'http:' && isLoopbackHostname(parsed.hostname))) {
        set.add(parsed.origin);
      }
    } catch {
      // Ignore malformed entries
    }
  }
  return set.size > 0 ? set : null;
}

export function validateConfiguredBaseUrl(rawUrl: string): string {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new AppBaseUrlError('Configured APP_BASE_URL is not a valid URL.');
  }

  if (parsed.username || parsed.password) {
    throw new AppBaseUrlError('Configured APP_BASE_URL must not embed credentials.');
  }

  if (parsed.search || parsed.hash) {
    throw new AppBaseUrlError('Configured APP_BASE_URL must not contain query parameters or fragments.');
  }

  const isProd = isProductionRuntime();
  const loopback = isLoopbackHostname(parsed.hostname);

  if (parsed.protocol !== 'https:') {
    if (!(parsed.protocol === 'http:' && loopback && !isProd)) {
      throw new AppBaseUrlError('APP_BASE_URL must use the https:// scheme for non-local origins.');
    }
  }

  const allowedOrigins = parseAllowedOrigins(process.env.ALLOWED_APP_ORIGINS);
  if (allowedOrigins && !allowedOrigins.has(parsed.origin)) {
    throw new AppBaseUrlError(`Origin '${parsed.origin}' is not in ALLOWED_APP_ORIGINS.`);
  }

  return parsed.origin;
}

export function resolveValidatedAppBaseUrl(): string {
  const configured = process.env.APP_BASE_URL;
  if (configured && configured.trim()) {
    return validateConfiguredBaseUrl(configured);
  }

  if (isProductionRuntime()) {
    throw new AppBaseUrlError('APP_BASE_URL environment variable must be configured in production.');
  }

  return 'http://localhost:3000';
}

export function buildTokenLink(
  baseOrigin: string,
  paramName: 'onboarding_token' | 'token',
  rawToken: string
): string {
  const url = new URL(baseOrigin);
  url.pathname = '/';
  url.searchParams.set(paramName, rawToken);
  return url.toString();
}
