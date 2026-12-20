/**
 * SITEPOINT 2.0 — Sliding-Window Rate Limiter (Express Local Dev Parity)
 */

import { Request } from 'express';

export interface RateLimitConfig {
  windowMs: number;
  maxRequests: number;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

const buckets = new Map<string, number[]>();

export function getExpressClientIp(req: Request): string {
  const cfIp = req.headers['cf-connecting-ip'];
  if (typeof cfIp === 'string' && cfIp.trim()) return cfIp.trim();
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) return xff.split(',')[0].trim();
  return req.ip || 'unknown';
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
    };
  }

  existing.push(nowMs);
  buckets.set(bucketKey, existing);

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
  };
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
