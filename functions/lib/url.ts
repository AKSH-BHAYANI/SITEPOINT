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

import type { CloudflareBindings } from './types.ts';
import { getEnvValue } from './super-admin-auth.ts';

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
  const envVal = getEnvValue('ENVIRONMENT', bindings);
  const nodeEnvVal = getEnvValue('NODE_ENV', bindings);
  if (envVal === 'production' || nodeEnvVal === 'production') {
    return true;
  }
  const cfPages = getEnvValue('CF_PAGES', bindings);
  const cfPagesBranch = getEnvValue('CF_PAGES_BRANCH', bindings);
  if (cfPages === '1' && (cfPagesBranch === 'main' || cfPagesBranch === 'master')) {
    return true;
  }
  return false;
}

const SINGLE_DNS_LABEL_REGEX = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const SAFE_WILDCARD_ORIGIN_REGEX = /^https:\/\/\*\.([a-z0-9-]+(?:\.[a-z0-9-]+)+)$/i;

interface ParsedOriginAllowlist {
  exactOrigins: Set<string>;
  wildcardBaseDomains: Set<string>;
}

function isValidHostnameLabels(domain: string): string[] | null {
  const labels = domain.toLowerCase().split('.');
  if (labels.some((label) => !SINGLE_DNS_LABEL_REGEX.test(label))) {
    return null;
  }
  return labels;
}

export function normalizeEnvConfigValue(raw?: string): string {
  if (typeof raw !== 'string') return '';
  let trimmed = raw.trim();
  if (
    trimmed.length >= 2 &&
    ((trimmed.startsWith('"') && trimmed.endsWith('"')) ||
      (trimmed.startsWith("'") && trimmed.endsWith("'")))
  ) {
    const quote = trimmed[0];
    if (trimmed.indexOf(quote, 1) === trimmed.length - 1) {
      trimmed = trimmed.slice(1, -1).trim();
    }
  }
  return trimmed;
}

function normalizeOriginListValue(raw?: string): string {
  return normalizeEnvConfigValue(raw);
}

export function getCorsConfigStatus(bindings?: CloudflareBindings): {
  hasAllowedAppOrigins: boolean;
  hasAppBaseUrl: boolean;
} {
  const rawAllowedOrigins = getEnvValue('ALLOWED_APP_ORIGINS', bindings);
  const rawBaseUrl = getEnvValue('APP_BASE_URL', bindings);

  return {
    hasAllowedAppOrigins: normalizeOriginListValue(rawAllowedOrigins).length > 0,
    hasAppBaseUrl: normalizeEnvConfigValue(rawBaseUrl).length > 0,
  };
}

export function parseOriginAllowlist(
  raw?: string,
  options?: { isProd?: boolean }
): ParsedOriginAllowlist | null {
  const normalizedList = normalizeOriginListValue(raw);
  if (!normalizedList) return null;

  const isProd = options?.isProd ?? false;
  const exactOrigins = new Set<string>();
  const wildcardBaseDomains = new Set<string>();

  for (const entry of normalizedList.split(',')) {
    const trimmed = normalizeEnvConfigValue(entry);
    if (!trimmed) continue;

    // Support intentionally approved single-label HTTPS preview wildcards such as
    // https://*.sitepoint.pages.dev (requires >= 3 base labels so overly broad
    // shared-suffix wildcards like https://*.pages.dev are rejected).
    const wildcardMatch = trimmed.match(SAFE_WILDCARD_ORIGIN_REGEX);
    if (wildcardMatch) {
      const baseDomain = wildcardMatch[1].toLowerCase();
      const labels = isValidHostnameLabels(baseDomain);
      if (labels && labels.length >= 3) {
        wildcardBaseDomains.add(baseDomain);
      }
      continue;
    }

    try {
      const parsed = new URL(trimmed);
      if (
        parsed.username ||
        parsed.password ||
        parsed.search ||
        parsed.hash ||
        (parsed.pathname && parsed.pathname !== '/')
      ) {
        continue;
      }

      if (
        parsed.protocol === 'https:' ||
        (!isProd && parsed.protocol === 'http:' && isLoopbackHostname(parsed.hostname))
      ) {
        exactOrigins.add(parsed.origin);
      }
    } catch {
      // Ignore malformed allowlist entry; caller fails closed if nothing matches
    }
  }

  return { exactOrigins, wildcardBaseDomains };
}

function matchesParsedAllowlist(parsed: URL, allowlist: ParsedOriginAllowlist): boolean {
  if (allowlist.exactOrigins.has(parsed.origin)) {
    return true;
  }

  if (parsed.protocol === 'https:' && !parsed.port && allowlist.wildcardBaseDomains.size > 0) {
    const host = parsed.hostname.toLowerCase();
    const firstDot = host.indexOf('.');
    if (firstDot > 0) {
      const subdomainLabel = host.slice(0, firstDot);
      const baseDomain = host.slice(firstDot + 1);
      if (
        SINGLE_DNS_LABEL_REGEX.test(subdomainLabel) &&
        allowlist.wildcardBaseDomains.has(baseDomain)
      ) {
        return true;
      }
    }
  }

  return false;
}

export function isOriginAllowedForCors(
  rawOrigin: string,
  bindings?: CloudflareBindings
): boolean {
  if (!rawOrigin || typeof rawOrigin !== 'string') return false;
  const trimmed = rawOrigin.trim();
  if (!trimmed || trimmed === 'null' || trimmed !== rawOrigin) return false;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }

  if (
    parsed.origin !== trimmed ||
    parsed.username ||
    parsed.password ||
    parsed.search ||
    parsed.hash
  ) {
    return false;
  }

  const isProd = isProductionRuntime(bindings);
  const loopback = isLoopbackHostname(parsed.hostname);

  if (parsed.protocol !== 'https:') {
    if (!(parsed.protocol === 'http:' && loopback && !isProd)) {
      return false;
    }
  }

  const rawAllowedOrigins =
    bindings?.ALLOWED_APP_ORIGINS ??
    (typeof process !== 'undefined' ? process.env?.ALLOWED_APP_ORIGINS : undefined);
  const normalizedAllowedOrigins = normalizeOriginListValue(rawAllowedOrigins);

  // When ALLOWED_APP_ORIGINS is explicitly configured, it is the authoritative allowlist.
  if (normalizedAllowedOrigins) {
    const allowlist = parseOriginAllowlist(normalizedAllowedOrigins, { isProd });
    return allowlist ? matchesParsedAllowlist(parsed, allowlist) : false;
  }

  // Fallback for legitimate deployments that configured APP_BASE_URL before setting ALLOWED_APP_ORIGINS.
  const configuredBaseUrl =
    bindings?.APP_BASE_URL ??
    (typeof process !== 'undefined' ? process.env?.APP_BASE_URL : undefined);
  const normalizedBaseUrl = normalizeEnvConfigValue(configuredBaseUrl);

  if (normalizedBaseUrl) {
    try {
      const validatedBaseOrigin = validateConfiguredBaseUrl(normalizedBaseUrl, bindings);
      return parsed.origin === validatedBaseOrigin;
    } catch {
      return false;
    }
  }

  // Neither ALLOWED_APP_ORIGINS nor APP_BASE_URL is configured:
  // Fail closed in production; allow local loopback origins only in non-production dev/test.
  if (isProd) {
    return false;
  }

  return loopback && (parsed.protocol === 'http:' || parsed.protocol === 'https:');
}

export function validateConfiguredBaseUrl(
  rawUrl: string,
  bindings?: CloudflareBindings
): string {
  const normalizedUrl = normalizeEnvConfigValue(rawUrl);
  let parsed: URL;
  try {
    parsed = new URL(normalizedUrl);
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

  const rawAllowedOrigins =
    bindings?.ALLOWED_APP_ORIGINS ||
    (typeof process !== 'undefined' ? process.env?.ALLOWED_APP_ORIGINS : undefined);
  const allowlist = parseOriginAllowlist(rawAllowedOrigins, { isProd });
  if (allowlist && !matchesParsedAllowlist(parsed, allowlist)) {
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
  const normalizedConfigured = normalizeEnvConfigValue(configured);

  if (normalizedConfigured) {
    return validateConfiguredBaseUrl(normalizedConfigured, bindings);
  }

  const isProd = isProductionRuntime(bindings);

  if (requestUrl) {
    try {
      const parsedReq = new URL(requestUrl);
      const loopback = isLoopbackHostname(parsedReq.hostname);
      const rawAllowedOrigins =
        bindings?.ALLOWED_APP_ORIGINS ||
        (typeof process !== 'undefined' ? process.env?.ALLOWED_APP_ORIGINS : undefined);
      const allowlist = parseOriginAllowlist(rawAllowedOrigins, { isProd });

      if (allowlist && !matchesParsedAllowlist(parsedReq, allowlist)) {
        throw new AppBaseUrlError('APP_BASE_URL is not configured and request origin is not in ALLOWED_APP_ORIGINS.');
      }

      // Only allow implicit fallback when APP_BASE_URL is unset in non-prod loopback tests/dev,
      // or if an explicit ALLOWED_APP_ORIGINS entry matched a canonical HTTPS request origin.
      if (!isProd && loopback && (parsedReq.protocol === 'http:' || parsedReq.protocol === 'https:')) {
        return parsedReq.origin;
      }

      if (parsedReq.protocol === 'https:' && allowlist && matchesParsedAllowlist(parsedReq, allowlist)) {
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
