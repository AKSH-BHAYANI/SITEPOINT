/**
 * SITEPOINT 2.0 — Validated Origin & Token URL Builder (Hono / Cloudflare Pages)
 *
 * Security rules:
 * - NEVER reads untrusted X-Forwarded-Host or Host headers.
 * - Uses validated APP_BASE_URL (or APP_URL fallback) when configured.
 * - Enforces HTTPS for all non-localhost origins.
 * - Optionally enforces ALLOWED_APP_ORIGINS comma-separated allowlist.
 * - In local/test development without APP_BASE_URL, allows loopback request origins only
 *   when not running in production.
 */

import { CloudflareBindings } from './types.ts';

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

function isProductionRuntime(bindings?: CloudflareBindings): boolean {
  if (bindings?.ENVIRONMENT === 'production' || bindings?.NODE_ENV === 'production') {
    return true;
  }
  if (
    typeof process !== 'undefined' &&
    (process.env?.ENVIRONMENT === 'production' || process.env?.NODE_ENV === 'production')
  ) {
    return true;
  }
  return false;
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
      // Ignore malformed allowlist entry; explicit validation handles configured origin below
    }
  }
  return set.size > 0 ? set : null;
}

export function validateConfiguredBaseUrl(
  rawUrl: string,
  bindings?: CloudflareBindings
): string {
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

  const isProd = isProductionRuntime(bindings);
  const loopback = isLoopbackHostname(parsed.hostname);

  if (parsed.protocol !== 'https:') {
    if (!(parsed.protocol === 'http:' && loopback && !isProd)) {
      throw new AppBaseUrlError('APP_BASE_URL must use the https:// scheme for non-local origins.');
    }
  }

  const allowedOrigins = parseAllowedOrigins(
    bindings?.ALLOWED_APP_ORIGINS ||
      (typeof process !== 'undefined' ? process.env?.ALLOWED_APP_ORIGINS : undefined)
  );
  if (allowedOrigins && !allowedOrigins.has(parsed.origin)) {
    throw new AppBaseUrlError(`Origin '${parsed.origin}' is not in ALLOWED_APP_ORIGINS.`);
  }

  return parsed.origin;
}

export function resolveValidatedAppBaseUrl(
  bindings?: CloudflareBindings,
  requestUrl?: string
): string {
  const configured =
    bindings?.APP_BASE_URL ||
    (typeof process !== 'undefined' ? process.env?.APP_BASE_URL : undefined);

  if (configured && configured.trim()) {
    return validateConfiguredBaseUrl(configured, bindings);
  }

  const isProd = isProductionRuntime(bindings);

  if (requestUrl) {
    try {
      const parsedReq = new URL(requestUrl);
      const loopback = isLoopbackHostname(parsedReq.hostname);
      const allowedOrigins = parseAllowedOrigins(
        bindings?.ALLOWED_APP_ORIGINS ||
          (typeof process !== 'undefined' ? process.env?.ALLOWED_APP_ORIGINS : undefined)
      );

      if (allowedOrigins && !allowedOrigins.has(parsedReq.origin)) {
        throw new AppBaseUrlError('APP_BASE_URL is not configured and request origin is not in ALLOWED_APP_ORIGINS.');
      }

      // Only allow implicit fallback when APP_BASE_URL is unset in non-prod loopback tests/dev,
      // or if an explicit ALLOWED_APP_ORIGINS entry matched a canonical HTTPS request origin.
      if (!isProd && loopback && (parsedReq.protocol === 'http:' || parsedReq.protocol === 'https:')) {
        return parsedReq.origin;
      }

      if (parsedReq.protocol === 'https:' && allowedOrigins?.has(parsedReq.origin)) {
        return parsedReq.origin;
      }
    } catch (err) {
      if (err instanceof AppBaseUrlError) throw err;
    }
  }

  if (isProd) {
    throw new AppBaseUrlError('APP_BASE_URL environment variable must be configured in production.');
  }

  throw new AppBaseUrlError('APP_BASE_URL is required for non-local link generation.');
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
