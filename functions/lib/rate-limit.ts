/**
 * SITEPOINT 2.0 — Edge-Compatible Rate Limiter (Hono / Cloudflare Pages)
 *
 * Strategy & Infrastructure Limitations:
 * 1. Native Cloudflare Workers Rate Limiting API binding (`RATE_LIMITER`):
 *    Requires `[[ratelimits]]` in `wrangler.toml` (Wrangler >= v4.36.0) or Dashboard binding.
 *    Enforces the binding's configured `[ratelimits.simple]` `limit` and `period` (10s or 60s),
 *    counted approximately/independently per Cloudflare edge location (not strict global sync).
 * 2. Cloudflare KV (`RATE_LIMIT_KV`):
 *    BEST-EFFORT ONLY — NOT an atomic global rate limiter. Workers KV is eventually consistent
 *    (up to ~60s propagation) and does not support atomic read-modify-write / compare-and-swap,
 *    so concurrent requests can race on `.get()` + `.put()` and lose timestamp increments.
 * 3. Isolate-local sliding-window memory:
 *    Per-isolate fallback used when neither Cloudflare binding is configured (local dev/tests).
 *
 * For authoritative global enforcement across all edge PoPs and concurrent bursts, pair this
 * middleware with Cloudflare WAF Rate Limiting Rules in the Cloudflare Dashboard.
 */

import type { CloudflareBindings, CloudflareRateLimiterBinding, CloudflareKVNamespaceBinding } from './types.ts';
import { getEnvBinding } from './super-admin-auth.ts';

export interface RateLimitConfig {
  windowMs: number;
  maxRequests: number;
}

export type RateLimitBackend = 'cloudflare_ratelimiter' | 'cloudflare_kv' | 'isolate_memory';

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
  backend?: RateLimitBackend;
}

const buckets = new Map<string, number[]>();

export function getClientIp(headers: { get(name: string): string | null | undefined }): string {
  const cfIp = headers.get('cf-connecting-ip');
  if (cfIp) return cfIp.trim();
  const xff = headers.get('x-forwarded-for');
  if (xff) return xff.split(',')[0].trim();
  const realIp = headers.get('x-real-ip');
  if (realIp) return realIp.trim();
  return 'unknown';
}

export function checkRateLimit(
  routeKey: string,
  clientIp: string,
  config: RateLimitConfig,
  nowMs: number = Date.now()
): RateLimitResult {
  const bucketKey = `${routeKey}:${clientIp || 'unknown'}`;
  const cutoff = nowMs - config.windowMs;
  const existing = (buckets.get(bucketKey) || []).filter((ts) => ts > cutoff);

  if (existing.length >= config.maxRequests) {
    buckets.set(bucketKey, existing);
    const oldest = existing[0];
    const retryAfterMs = Math.max(1000, oldest + config.windowMs - nowMs);
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.ceil(retryAfterMs / 1000),
      backend: 'isolate_memory',
    };
  }

  existing.push(nowMs);
  buckets.set(bucketKey, existing);

  // Opportunistic bounded cleanup if map grows large
  if (buckets.size > 5000) {
    for (const [k, stamps] of buckets.entries()) {
      const active = stamps.filter((ts) => ts > cutoff);
      if (active.length === 0) {
        buckets.delete(k);
      } else {
        buckets.set(k, active);
      }
    }
  }

  return {
    allowed: true,
    remaining: Math.max(0, config.maxRequests - existing.length),
    retryAfterSeconds: 0,
    backend: 'isolate_memory',
  };
}

export async function checkRateLimitAsync(
  routeKey: string,
  clientIp: string,
  config: RateLimitConfig,
  bindings?: CloudflareBindings,
  nowMs: number = Date.now()
): Promise<RateLimitResult> {
  const bucketKey = `${routeKey}:${clientIp || 'unknown'}`;

  // 1. Native Cloudflare Workers Rate Limiting API Binding (period is 10s or 60s in wrangler.toml)
  const rateLimiter = getEnvBinding<CloudflareRateLimiterBinding>('RATE_LIMITER', bindings);
  if (rateLimiter && typeof rateLimiter.limit === 'function') {
    const outcome = await rateLimiter.limit({ key: bucketKey });
    return {
      allowed: Boolean(outcome?.success),
      remaining: outcome?.success ? 1 : 0,
      retryAfterSeconds: outcome?.success ? 0 : Math.min(60, Math.max(10, Math.ceil(config.windowMs / 1000))),
      backend: 'cloudflare_ratelimiter',
    };
  }

  // 2. Distributed Cloudflare KV sliding-window fallback (non-atomic under concurrent bursts)
  const rateLimitKv = getEnvBinding<CloudflareKVNamespaceBinding>('RATE_LIMIT_KV', bindings);
  if (rateLimitKv && typeof rateLimitKv.get === 'function') {
    const kvKey = `rl:${bucketKey}`;
    const cutoff = nowMs - config.windowMs;
    const raw = await rateLimitKv.get(kvKey);
    let stamps: number[] = [];
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          stamps = parsed.filter((ts): ts is number => typeof ts === 'number' && ts > cutoff);
        }
      } catch {
        stamps = [];
      }
    }

    if (stamps.length >= config.maxRequests) {
      const oldest = stamps[0];
      const retryAfterMs = Math.max(1000, oldest + config.windowMs - nowMs);
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds: Math.ceil(retryAfterMs / 1000),
        backend: 'cloudflare_kv',
      };
    }

    stamps.push(nowMs);
    const ttlSeconds = Math.max(60, Math.ceil(config.windowMs / 1000));
    await rateLimitKv.put(kvKey, JSON.stringify(stamps), {
      expirationTtl: ttlSeconds,
    });

    return {
      allowed: true,
      remaining: Math.max(0, config.maxRequests - stamps.length),
      retryAfterSeconds: 0,
      backend: 'cloudflare_kv',
    };
  }

  // 3. Isolate-local fallback (local dev, tests, or until Cloudflare WAF/bindings are provisioned)
  return checkRateLimit(routeKey, clientIp, config, nowMs);
}

export function resetRateLimitsForTests(): void {
  buckets.clear();
}

export const ONBOARDING_RATE_LIMITS = {
  REQUEST_SUBMISSION: { windowMs: 15 * 60 * 1000, maxRequests: 10 },
  TOKEN_VALIDATION: { windowMs: 10 * 60 * 1000, maxRequests: 30 },
  TOKEN_REDEMPTION: { windowMs: 15 * 60 * 1000, maxRequests: 10 },
} as const;

export const AUTH_RATE_LIMITS = {
  RESOLVE_IDENTIFIER: { windowMs: 15 * 60 * 1000, maxRequests: 20 },
  SIGN_IN: { windowMs: 15 * 60 * 1000, maxRequests: 20 },
} as const;

export const ADMIN_RATE_LIMITS = {
  READ: { windowMs: 60 * 1000, maxRequests: 60 },
  STATUS_CHANGE: { windowMs: 10 * 60 * 1000, maxRequests: 30 },
} as const;

export const SUPER_ADMIN_AUTH_RATE_LIMITS = {
  LOGIN_PER_IP: { windowMs: 15 * 60 * 1000, maxRequests: 5 },
  LOGIN_GLOBAL: { windowMs: 15 * 60 * 1000, maxRequests: 15 },
  SESSION_CHECK: { windowMs: 60 * 1000, maxRequests: 60 },
} as const;

export const CONTACT_RATE_LIMITS = {
  SUBMIT: { windowMs: 15 * 60 * 1000, maxRequests: 5 },
} as const;
