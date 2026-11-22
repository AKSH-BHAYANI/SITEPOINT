/**
 * SITEPOINT 2.0 — Dedicated Super Admin Credential Verification & Signed HttpOnly Cookie Sessions
 *
 * Runtime compatibility:
 * - Uses standard Web Crypto API (HMAC-SHA256, SHA-256, PBKDF2-HMAC-SHA256) and pure-JS bcryptjs.
 * - Runs identically in Cloudflare Pages Functions / Workers and Node.js Express with zero native addons.
 *
 * Password hash support (fail-closed; plaintext or weak hashes are strictly rejected):
 * 1. bcrypt ($2a$, $2b$, $2y$) with cost >= 10 and <= 14 (verified via bcryptjs)
 * 2. pbkdf2_sha256$<iterations>$<base64url-salt>$<base64url-hash> with iterations >= 100,000,
 *    salt >= 16 bytes, derived key === 32 bytes (runs in native BoringSSL C++ on Cloudflare Workers,
 *    well within Free & Paid plan CPU limits).
 */

import bcrypt from 'bcryptjs';
import type { CloudflareBindings, CloudflareKVNamespaceBinding } from './types.ts';

export const SUPER_ADMIN_SESSION_COOKIE = 'sitepoint_super_admin_session';

const DEFAULT_SESSION_TTL_SECONDS = 8 * 60 * 60; // 8 hours
const MIN_SESSION_TTL_SECONDS = 5 * 60; // 5 minutes
const MAX_SESSION_TTL_SECONDS = 24 * 60 * 60; // 24 hours
const MIN_SECRET_LENGTH = 32;
const MIN_BCRYPT_COST = 10;
const MAX_BCRYPT_COST = 14;
const MIN_PBKDF2_ITERATIONS = 100_000;
const MAX_PBKDF2_ITERATIONS = 600_000;
const CLOCK_SKEW_SECONDS = 30;
const MAX_REVOCATION_CACHE_SIZE = 2000;

export class PasswordHashRuntimeError extends Error {
  public readonly code: string;
  constructor(message: string, code: string = 'PASSWORD_HASH_RUNTIME_ERROR') {
    super(message);
    this.name = 'PasswordHashRuntimeError';
    this.code = code;
  }
}

export interface SuperAdminAuthEnvConfig {
  loginId: string;
  passwordHash: string;
  sessionSecret: string;
  adminUserId?: string;
  sessionTtlSeconds: number;
}

export interface SuperAdminSessionPayload {
  v: 1;
  typ: 'super_admin_session';
  jti: string;
  sub: string;
  lid: string;
  iat: number;
  exp: number;
}

export interface VerifiedSuperAdminAdminRecord {
  user_id: string;
  email: string;
  full_name: string;
}

// Isolate-local session revocation cache (paired with RATE_LIMIT_KV when bound in Cloudflare)
const revokedSessions = new Map<string, number>();

/**
 * Robust environment binding accessor for Cloudflare Pages Functions, Workers, and Node.js.
 * Inspects:
 * 1. Direct properties on bindings object (handles own and prototype enumerable/non-enumerable properties)
 * 2. Hono cloudflare-pages adapter attached context (bindings.eventContext.env)
 * 3. Cloudflare Pages Function context (bindings.env or bindings.context.env)
 * 4. Non-enumerable properties & getters via prototype chain traversal
 * 5. Global Workers scope (globalThis)
 * 6. Node.js process.env fallback
 */
export function getEnvBinding<T = unknown>(key: string, bindings?: any): T | undefined {
  if (!bindings && typeof process === 'undefined' && typeof globalThis === 'undefined') {
    return undefined;
  }

  // 1. Direct property access on bindings
  if (bindings && (typeof bindings === 'object' || typeof bindings === 'function')) {
    if (key in bindings && bindings[key] !== undefined) {
      return bindings[key] as T;
    }
    // eventContext.env (Hono cloudflare-pages adapter attached context)
    const eventEnv = bindings.eventContext?.env;
    if (eventEnv && typeof eventEnv === 'object' && key in eventEnv && eventEnv[key] !== undefined) {
      return eventEnv[key] as T;
    }
    // env property (e.g. if Cloudflare Pages context or Hono Context passed)
    const innerEnv = bindings.env;
    if (innerEnv && typeof innerEnv === 'object' && key in innerEnv && innerEnv[key] !== undefined) {
      return innerEnv[key] as T;
    }
    // context.env property
    const contextEnv = bindings.context?.env;
    if (contextEnv && typeof contextEnv === 'object' && key in contextEnv && contextEnv[key] !== undefined) {
      return contextEnv[key] as T;
    }

    // Prototype / non-enumerable descriptor search across all discovered env candidate objects
    const candidates = [bindings, eventEnv, innerEnv, contextEnv].filter(
      (c) => c && (typeof c === 'object' || typeof c === 'function')
    );
    for (const target of candidates) {
      let curr = target;
      while (curr && curr !== Object.prototype) {
        try {
          const desc = Object.getOwnPropertyDescriptor(curr, key);
          if (desc) {
            if (desc.value !== undefined) return desc.value as T;
            if (typeof desc.get === 'function') {
              const val = desc.get.call(target);
              if (val !== undefined) return val as T;
            }
          }
        } catch {
          // Ignore getter evaluation errors
        }
        curr = Object.getPrototypeOf(curr);
      }
    }
  }

  // 2. Global scope bindings (Cloudflare Workers / Service Worker global environment)
  if (typeof globalThis !== 'undefined') {
    if (key in globalThis && (globalThis as any)[key] !== undefined) {
      return (globalThis as any)[key] as T;
    }
    if ((globalThis as any).process?.env?.[key] !== undefined) {
      return (globalThis as any).process.env[key] as T;
    }
  }

  // 3. Node.js process.env fallback
  if (typeof process !== 'undefined' && process.env?.[key] !== undefined) {
    return process.env[key] as T;
  }

  return undefined;
}

export function getEnvValue(key: keyof CloudflareBindings | string, bindings?: any): string | undefined {
  const raw = getEnvBinding<unknown>(key as string, bindings);
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw === 'string') return raw;
  if (typeof raw === 'number' || typeof raw === 'boolean') return String(raw);
  return undefined;
}

export interface SuperAdminConfigDiagnostics {
  loginIdConfigured: boolean;
  passwordHashConfigured: boolean;
  sessionSecretConfigured: boolean;
  supabaseUrlConfigured: boolean;
  serviceRoleKeyConfigured: boolean;
  runtime: 'cloudflare-pages' | 'other';
  runtimeType: 'cloudflare-pages' | 'other';
  sessionSecretMeetsMinLength: boolean;
  passwordHashFormatValid: boolean;
  failureCategory:
    | 'ok'
    | 'missing_bindings'
    | 'session_secret_too_short'
    | 'unsupported_password_hash_format';
  method?: string;
  route?: string;
  requestMethod?: string;
  requestRoute?: string;
}

export function detectRuntimeKind(bindings?: any): 'cloudflare-pages' | 'other' {
  if (bindings?.eventContext || bindings?.context) {
    return 'cloudflare-pages';
  }
  const cfPages = getEnvValue('CF_PAGES', bindings);
  if (cfPages === '1') {
    return 'cloudflare-pages';
  }
  if (typeof navigator !== 'undefined' && (navigator as any)?.userAgent === 'Cloudflare-Workers') {
    return 'cloudflare-pages';
  }
  if (typeof globalThis !== 'undefined' && ('WebSocketPair' in globalThis || 'caches' in globalThis)) {
    return 'cloudflare-pages';
  }
  return 'other';
}

export function getSuperAdminConfigDiagnostics(
  bindings?: any,
  requestContext?: { method?: string; route?: string }
): SuperAdminConfigDiagnostics {
  const loginId = normalizeEnvSecretValue(getEnvValue('SUPER_ADMIN_LOGIN_ID', bindings), 'SUPER_ADMIN_LOGIN_ID');
  const passwordHash = normalizeEnvSecretValue(getEnvValue('SUPER_ADMIN_PASSWORD_HASH', bindings), 'SUPER_ADMIN_PASSWORD_HASH');
  const sessionSecret = normalizeEnvSecretValue(getEnvValue('SUPER_ADMIN_SESSION_SECRET', bindings), 'SUPER_ADMIN_SESSION_SECRET');
  const supabaseUrl = normalizeEnvSecretValue(
    getEnvValue('SUPABASE_URL', bindings) || getEnvValue('VITE_SUPABASE_URL', bindings)
  );
  const serviceRoleKey = normalizeEnvSecretValue(getEnvValue('SUPABASE_SERVICE_ROLE_KEY', bindings));

  const loginIdConfigured = loginId.length > 0;
  const passwordHashConfigured = passwordHash.length > 0;
  const sessionSecretConfigured = sessionSecret.length > 0;
  const supabaseUrlConfigured = supabaseUrl.length > 0;
  const serviceRoleKeyConfigured = serviceRoleKey.length > 0;
  const sessionSecretMeetsMinLength = sessionSecret.length >= MIN_SECRET_LENGTH;
  const passwordHashFormatValid = isSupportedStrongPasswordHash(passwordHash);

  let failureCategory: SuperAdminConfigDiagnostics['failureCategory'] = 'ok';
  if (!loginIdConfigured || !passwordHashConfigured || !sessionSecretConfigured) {
    failureCategory = 'missing_bindings';
  } else if (!sessionSecretMeetsMinLength) {
    failureCategory = 'session_secret_too_short';
  } else if (!passwordHashFormatValid) {
    failureCategory = 'unsupported_password_hash_format';
  }

  const runtimeKind = detectRuntimeKind(bindings);
  const method = requestContext?.method;
  const route = requestContext?.route;

  return {
    loginIdConfigured,
    passwordHashConfigured,
    sessionSecretConfigured,
    supabaseUrlConfigured,
    serviceRoleKeyConfigured,
    runtime: runtimeKind,
    runtimeType: runtimeKind,
    sessionSecretMeetsMinLength,
    passwordHashFormatValid,
    failureCategory,
    ...(method ? { method, requestMethod: method } : {}),
    ...(route ? { route, requestRoute: route } : {}),
  };
}

export function isProductionRuntime(bindings?: any): boolean {
  const envVal = getEnvValue('ENVIRONMENT', bindings);
  const nodeEnvVal = getEnvValue('NODE_ENV', bindings);
  if (envVal === 'production' || nodeEnvVal === 'production') return true;
  const cfPages = getEnvValue('CF_PAGES', bindings);
  const cfPagesBranch = getEnvValue('CF_PAGES_BRANCH', bindings);
  if (cfPages === '1' && (cfPagesBranch === 'main' || cfPagesBranch === 'master')) return true;
  return false;
}

export function isSecureRequest(
  requestUrl?: string,
  forwardedProto?: string | null,
  bindings?: CloudflareBindings
): boolean {
  if (isProductionRuntime(bindings)) return true;
  if (forwardedProto && forwardedProto.split(',')[0].trim().toLowerCase() === 'https') {
    return true;
  }
  if (requestUrl) {
    try {
      const parsed = new URL(requestUrl);
      if (parsed.protocol === 'https:') return true;
    } catch {
      // Ignore malformed URL
    }
  }
  return false;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(input: string): Uint8Array | null {
  if (!input || !/^[A-Za-z0-9+/_-]+={0,2}$/.test(input)) return null;
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/').replace(/=+$/g, '');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  try {
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function timingSafeEqualBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

async function sha256Bytes(input: string): Promise<Uint8Array> {
  const data = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return new Uint8Array(digest);
}

export async function sha256Base64Url(input: string): Promise<string> {
  return bytesToBase64Url(await sha256Bytes(input));
}

export function normalizeLoginId(loginId: string): string {
  return loginId.trim().toLowerCase();
}

export function isSupportedStrongPasswordHash(hash: string): boolean {
  if (typeof hash !== 'string') return false;
  const trimmed = hash.trim();
  if (!trimmed) return false;

  // Format 1: bcrypt ($2a$, $2b$, $2y$) with cost >= 10 and <= 14
  const bcryptMatch = trimmed.match(/^\$2[aby]\$(\d{2})\$[./A-Za-z0-9]{53}$/);
  if (bcryptMatch) {
    const cost = Number.parseInt(bcryptMatch[1], 10);
    return cost >= MIN_BCRYPT_COST && cost <= MAX_BCRYPT_COST;
  }

  // Format 2: pbkdf2_sha256$<iterations>$<base64url-salt>$<base64url-derivedKey>
  if (trimmed.startsWith('pbkdf2_sha256$')) {
    const parts = trimmed.split('$');
    if (parts.length !== 4) return false;
    const iterations = Number.parseInt(parts[1], 10);
    if (
      !Number.isFinite(iterations) ||
      String(iterations) !== parts[1] ||
      iterations < MIN_PBKDF2_ITERATIONS ||
      iterations > MAX_PBKDF2_ITERATIONS
    ) {
      return false;
    }
    const salt = base64UrlToBytes(parts[2]);
    const derived = base64UrlToBytes(parts[3]);
    return Boolean(salt && salt.length >= 16 && derived && derived.length === 32);
  }

  return false;
}

/**
 * Generates a PBKDF2-HMAC-SHA256 hash using Web Crypto (native BoringSSL on Cloudflare Workers).
 */
export async function hashPasswordPbkdf2(
  password: string,
  iterations: number = MIN_PBKDF2_ITERATIONS
): Promise<string> {
  const boundedIterations = Math.min(MAX_PBKDF2_ITERATIONS, Math.max(MIN_PBKDF2_ITERATIONS, iterations));
  const salt = new Uint8Array(16);
  crypto.getRandomValues(salt);

  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );

  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      hash: 'SHA-256',
      salt: salt as BufferSource,
      iterations: boundedIterations,
    },
    keyMaterial,
    256
  );

  const derivedBytes = new Uint8Array(derivedBits);
  return `pbkdf2_sha256$${boundedIterations}$${bytesToBase64Url(salt)}$${bytesToBase64Url(derivedBytes)}`;
}

/**
 * Generates a salted bcrypt hash ($2b$) compatible with bcryptjs & Cloudflare Workers.
 */
export async function hashPasswordBcrypt(password: string, cost: number = 10): Promise<string> {
  const boundedCost = Math.min(MAX_BCRYPT_COST, Math.max(MIN_BCRYPT_COST, cost));
  const salt = await bcrypt.genSalt(boundedCost);
  return bcrypt.hash(password, salt);
}

/**
 * Verifies a plaintext password against a strong salted bcrypt or PBKDF2-SHA256 hash.
 * Rejects plaintext, weak parameters, or unsupported formats (fail-closed).
 */
export async function verifyPasswordAgainstHash(password: string, storedHash: string): Promise<boolean> {
  if (typeof password !== 'string' || password.length === 0 || password.length > 256) {
    return false;
  }
  const trimmedHash = typeof storedHash === 'string' ? storedHash.trim() : '';
  if (!isSupportedStrongPasswordHash(trimmedHash)) {
    return false;
  }

  if (trimmedHash.startsWith('$2')) {
    try {
      const compareSyncFn =
        typeof (bcrypt as any)?.compareSync === 'function'
          ? (bcrypt as any).compareSync
          : typeof (bcrypt as any)?.default?.compareSync === 'function'
          ? (bcrypt as any).default.compareSync
          : null;
      if (!compareSyncFn) {
        throw new Error('bcryptjs compareSync export is unavailable in this runtime.');
      }
      // Use compareSync so Cloudflare Workers do not depend on recursive setTimeout/scheduler ticks
      return Boolean(compareSyncFn(password, trimmedHash));
    } catch (err: any) {
      throw new PasswordHashRuntimeError(
        `bcrypt verification failed in this runtime (${err?.message || 'unknown error'}). Use a pbkdf2_sha256$100000 hash for Cloudflare Workers.`,
        'BCRYPT_RUNTIME_ERROR'
      );
    }
  }

  if (trimmedHash.startsWith('pbkdf2_sha256$')) {
    const parts = trimmedHash.split('$');
    const iterations = Number.parseInt(parts[1], 10);
    const salt = base64UrlToBytes(parts[2]);
    const expected = base64UrlToBytes(parts[3]);
    if (!salt || !expected) return false;

    try {
      const keyMaterial = await crypto.subtle.importKey(
        'raw',
        new TextEncoder().encode(password),
        'PBKDF2',
        false,
        ['deriveBits']
      );

      const derivedBits = await crypto.subtle.deriveBits(
        {
          name: 'PBKDF2',
          hash: 'SHA-256',
          salt: salt as BufferSource,
          iterations,
        },
        keyMaterial,
        expected.length * 8
      );

      return timingSafeEqualBytes(new Uint8Array(derivedBits), expected);
    } catch (err: any) {
      const hint =
        iterations > 100_000
          ? ' Cloudflare Workers Web Crypto supports a maximum of 100,000 PBKDF2 iterations; regenerate SUPER_ADMIN_PASSWORD_HASH with --iterations=100000.'
          : '';
      throw new PasswordHashRuntimeError(
        `PBKDF2 verification failed in this runtime (${err?.name || 'Error'}: ${err?.message || 'unknown'}).${hint}`,
        'PBKDF2_RUNTIME_ERROR'
      );
    }
  }

  return false;
}

export function normalizeEnvSecretValue(raw?: string, key?: string): string {
  if (typeof raw !== 'string') return '';
  let trimmed = raw.trim();

  // If user pasted "KEY=value" or "KEY: value" into the Cloudflare dashboard value field
  if (key) {
    if (trimmed.startsWith(`${key}=`)) {
      trimmed = trimmed.slice(key.length + 1).trim();
    } else if (trimmed.startsWith(`${key}:`)) {
      trimmed = trimmed.slice(key.length + 1).trim();
    }
  }

  // Strip single or double quotes or backticks if pasted with quotes
  if (
    trimmed.length >= 2 &&
    ((trimmed.startsWith('"') && trimmed.endsWith('"')) ||
      (trimmed.startsWith("'") && trimmed.endsWith("'")) ||
      (trimmed.startsWith('`') && trimmed.endsWith('`')))
  ) {
    trimmed = trimmed.slice(1, -1).trim();
  }

  // Strip escaped double quotes e.g. \"...\"
  if (trimmed.length >= 4 && trimmed.startsWith('\\"') && trimmed.endsWith('\\"')) {
    trimmed = trimmed.slice(2, -2).trim();
  }

  return trimmed;
}

export function getSuperAdminAuthConfig(
  bindings?: any
): { configured: true; config: SuperAdminAuthEnvConfig } | { configured: false; reason: string } {
  const loginId = normalizeEnvSecretValue(getEnvValue('SUPER_ADMIN_LOGIN_ID', bindings), 'SUPER_ADMIN_LOGIN_ID');
  const passwordHash = normalizeEnvSecretValue(getEnvValue('SUPER_ADMIN_PASSWORD_HASH', bindings), 'SUPER_ADMIN_PASSWORD_HASH');
  const sessionSecret = normalizeEnvSecretValue(getEnvValue('SUPER_ADMIN_SESSION_SECRET', bindings), 'SUPER_ADMIN_SESSION_SECRET');
  const adminUserId = normalizeEnvSecretValue(getEnvValue('SUPER_ADMIN_USER_ID', bindings), 'SUPER_ADMIN_USER_ID') || undefined;
  const rawTtl = normalizeEnvSecretValue(getEnvValue('SUPER_ADMIN_SESSION_TTL_SECONDS', bindings), 'SUPER_ADMIN_SESSION_TTL_SECONDS');

  if (!loginId || !passwordHash || !sessionSecret) {
    return {
      configured: false,
      reason: `Super Admin authentication secrets are not configured on the server (loginIdConfigured=${Boolean(loginId)}, passwordHashConfigured=${Boolean(passwordHash)}, sessionSecretConfigured=${Boolean(sessionSecret)}).`,
    };
  }

  if (sessionSecret.length < MIN_SECRET_LENGTH) {
    return {
      configured: false,
      reason: 'SUPER_ADMIN_SESSION_SECRET must be at least 32 characters.',
    };
  }

  if (!isSupportedStrongPasswordHash(passwordHash)) {
    return {
      configured: false,
      reason: 'SUPER_ADMIN_PASSWORD_HASH must be a strong salted bcrypt (cost >= 10) or pbkdf2_sha256 (>= 100,000 iterations) hash.',
    };
  }

  let sessionTtlSeconds = DEFAULT_SESSION_TTL_SECONDS;
  if (rawTtl) {
    const parsed = Number.parseInt(rawTtl, 10);
    if (Number.isFinite(parsed)) {
      sessionTtlSeconds = Math.min(MAX_SESSION_TTL_SECONDS, Math.max(MIN_SESSION_TTL_SECONDS, parsed));
    }
  }

  return {
    configured: true,
    config: {
      loginId,
      passwordHash,
      sessionSecret,
      adminUserId,
      sessionTtlSeconds,
    },
  };
}

export interface SuperAdminCredentialCheckResult {
  valid: boolean;
  failureReason?: 'login_id_mismatch' | 'password_mismatch' | 'both_mismatch';
  hashAlgorithm: 'bcrypt' | 'pbkdf2_sha256' | 'unknown';
}

/**
 * Constant-time credential verification with server-only diagnostic reason.
 * Always executes password hash verification even when Login ID does not match
 * to prevent username enumeration via timing side-channels.
 */
export async function verifySuperAdminCredentialsDetailed(
  inputLoginId: string,
  inputPassword: string,
  config: SuperAdminAuthEnvConfig
): Promise<SuperAdminCredentialCheckResult> {
  const normalizedInput = normalizeLoginId(inputLoginId);
  const normalizedExpected = normalizeLoginId(config.loginId);

  const [inputDigest, expectedDigest] = await Promise.all([
    sha256Bytes(normalizedInput),
    sha256Bytes(normalizedExpected),
  ]);

  const loginIdMatches = normalizedInput.length > 0 && timingSafeEqualBytes(inputDigest, expectedDigest);
  const hashAlgorithm: 'bcrypt' | 'pbkdf2_sha256' | 'unknown' = config.passwordHash.startsWith('$2')
    ? 'bcrypt'
    : config.passwordHash.startsWith('pbkdf2_sha256$')
    ? 'pbkdf2_sha256'
    : 'unknown';

  // Always execute password KDF verification regardless of loginId match to prevent timing oracle
  const passwordMatches = await verifyPasswordAgainstHash(inputPassword, config.passwordHash);

  if (loginIdMatches && passwordMatches) {
    return { valid: true, hashAlgorithm };
  }

  const failureReason = !loginIdMatches && !passwordMatches
    ? 'both_mismatch'
    : !loginIdMatches
    ? 'login_id_mismatch'
    : 'password_mismatch';

  return { valid: false, failureReason, hashAlgorithm };
}

export async function verifySuperAdminCredentials(
  inputLoginId: string,
  inputPassword: string,
  config: SuperAdminAuthEnvConfig
): Promise<boolean> {
  const result = await verifySuperAdminCredentialsDetailed(inputLoginId, inputPassword, config);
  return result.valid;
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

export async function createSuperAdminSessionToken(params: {
  adminUserId: string;
  loginId: string;
  secret: string;
  ttlSeconds?: number;
  nowMs?: number;
}): Promise<{ token: string; payload: SuperAdminSessionPayload }> {
  const nowSeconds = Math.floor((params.nowMs ?? Date.now()) / 1000);
  const ttl = params.ttlSeconds ?? DEFAULT_SESSION_TTL_SECONDS;

  const jtiBytes = new Uint8Array(16);
  crypto.getRandomValues(jtiBytes);

  const payload: SuperAdminSessionPayload = {
    v: 1,
    typ: 'super_admin_session',
    jti: bytesToHex(jtiBytes),
    sub: params.adminUserId,
    lid: await sha256Base64Url(normalizeLoginId(params.loginId)),
    iat: nowSeconds,
    exp: nowSeconds + ttl,
  };

  const payloadBytes = new TextEncoder().encode(JSON.stringify(payload));
  const payloadB64 = bytesToBase64Url(payloadBytes);
  const signingInput = `v1.${payloadB64}`;

  const key = await importHmacKey(params.secret);
  const sigBuffer = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(signingInput));
  const sigB64 = bytesToBase64Url(new Uint8Array(sigBuffer));

  return {
    token: `${signingInput}.${sigB64}`,
    payload,
  };
}

export async function verifySuperAdminSessionToken(
  token: string,
  params: {
    configuredLoginId: string;
    secret: string;
    nowMs?: number;
  }
): Promise<{ valid: true; payload: SuperAdminSessionPayload } | { valid: false; reason: string }> {
  if (typeof token !== 'string' || !token || token.length > 2048) {
    return { valid: false, reason: 'MALFORMED_TOKEN' };
  }

  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== 'v1') {
    return { valid: false, reason: 'MALFORMED_TOKEN' };
  }

  const [version, payloadB64, sigB64] = parts;
  const sigBytes = base64UrlToBytes(sigB64);
  if (!sigBytes || sigBytes.length !== 32) {
    return { valid: false, reason: 'INVALID_SIGNATURE' };
  }

  const signingInput = `${version}.${payloadB64}`;
  const key = await importHmacKey(params.secret);
  const expectedSigBuffer = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(signingInput));
  const expectedSigBytes = new Uint8Array(expectedSigBuffer);

  if (!timingSafeEqualBytes(sigBytes, expectedSigBytes)) {
    return { valid: false, reason: 'INVALID_SIGNATURE' };
  }

  const payloadBytes = base64UrlToBytes(payloadB64);
  if (!payloadBytes) {
    return { valid: false, reason: 'INVALID_PAYLOAD' };
  }

  let parsed: any;
  try {
    parsed = JSON.parse(new TextDecoder().decode(payloadBytes));
  } catch {
    return { valid: false, reason: 'INVALID_PAYLOAD' };
  }

  if (
    !parsed ||
    parsed.v !== 1 ||
    parsed.typ !== 'super_admin_session' ||
    typeof parsed.jti !== 'string' ||
    parsed.jti.length < 16 ||
    typeof parsed.sub !== 'string' ||
    !parsed.sub ||
    typeof parsed.lid !== 'string' ||
    typeof parsed.iat !== 'number' ||
    typeof parsed.exp !== 'number'
  ) {
    return { valid: false, reason: 'INVALID_PAYLOAD' };
  }

  const nowSeconds = Math.floor((params.nowMs ?? Date.now()) / 1000);
  if (parsed.exp <= nowSeconds) {
    return { valid: false, reason: 'SESSION_EXPIRED' };
  }
  if (parsed.iat > nowSeconds + CLOCK_SKEW_SECONDS) {
    return { valid: false, reason: 'INVALID_IAT' };
  }

  // Bind session to current configured Login ID digest (rotating SUPER_ADMIN_LOGIN_ID invalidates old sessions)
  const expectedLid = await sha256Base64Url(normalizeLoginId(params.configuredLoginId));
  const lidBytes = new TextEncoder().encode(parsed.lid);
  const expectedLidBytes = new TextEncoder().encode(expectedLid);
  if (!timingSafeEqualBytes(lidBytes, expectedLidBytes)) {
    return { valid: false, reason: 'LOGIN_ID_ROTATED' };
  }

  return {
    valid: true,
    payload: parsed as SuperAdminSessionPayload,
  };
}

export function parseCookieHeader(cookieHeader: string | null | undefined, cookieName: string): string | null {
  if (!cookieHeader || typeof cookieHeader !== 'string') return null;
  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const eqIdx = pair.indexOf('=');
    if (eqIdx === -1) continue;
    const name = pair.slice(0, eqIdx).trim();
    if (name === cookieName) {
      const value = pair.slice(eqIdx + 1).trim();
      return value || null;
    }
  }
  return null;
}

export function buildSuperAdminSessionCookie(
  token: string,
  options: { maxAgeSeconds: number; secure: boolean }
): string {
  const parts = [
    `${SUPER_ADMIN_SESSION_COOKIE}=${token}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Strict',
    `Max-Age=${Math.max(0, Math.floor(options.maxAgeSeconds))}`,
  ];
  if (options.secure) {
    parts.push('Secure');
  }
  return parts.join('; ');
}

export function buildClearSuperAdminSessionCookie(options: { secure: boolean }): string {
  const parts = [
    `${SUPER_ADMIN_SESSION_COOKIE}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Strict',
    'Max-Age=0',
    'Expires=Thu, 01 Jan 1970 00:00:00 GMT',
  ];
  if (options.secure) {
    parts.push('Secure');
  }
  return parts.join('; ');
}

function pruneRevocationCache(nowSeconds: number): void {
  if (revokedSessions.size <= MAX_REVOCATION_CACHE_SIZE) return;
  for (const [jti, exp] of revokedSessions.entries()) {
    if (exp <= nowSeconds) {
      revokedSessions.delete(jti);
    }
  }
}

export async function revokeSuperAdminSession(
  jti: string,
  expEpochSeconds: number,
  bindings?: CloudflareBindings,
  nowMs: number = Date.now()
): Promise<void> {
  if (!jti) return;
  const nowSeconds = Math.floor(nowMs / 1000);
  const remainingTtl = Math.max(60, expEpochSeconds - nowSeconds);

  revokedSessions.set(jti, expEpochSeconds);
  pruneRevocationCache(nowSeconds);

  const kv = getEnvBinding<CloudflareKVNamespaceBinding>('RATE_LIMIT_KV', bindings) || bindings?.RATE_LIMIT_KV;
  if (kv && typeof kv.put === 'function') {
    try {
      await kv.put(`sa_revoked:${jti}`, '1', {
        expirationTtl: remainingTtl,
      });
    } catch (err) {
      console.error('[SITEPOINT_SUPER_ADMIN] Failed to persist revocation to KV:', err);
    }
  }
}

export async function isSuperAdminSessionRevoked(
  jti: string,
  bindings?: any,
  nowMs: number = Date.now()
): Promise<boolean> {
  if (!jti) return true;
  const nowSeconds = Math.floor(nowMs / 1000);

  const localExp = revokedSessions.get(jti);
  if (localExp !== undefined) {
    if (localExp > nowSeconds) {
      return true;
    }
    revokedSessions.delete(jti);
  }

  const kv = getEnvBinding<CloudflareKVNamespaceBinding>('RATE_LIMIT_KV', bindings) || bindings?.RATE_LIMIT_KV;
  if (kv && typeof kv.get === 'function') {
    try {
      const kvVal = await kv.get(`sa_revoked:${jti}`);
      if (kvVal !== null) {
        return true;
      }
    } catch (err) {
      console.error('[SITEPOINT_SUPER_ADMIN] Failed to query revocation KV:', err);
    }
  }

  return false;
}

export function resetSuperAdminRevocationsForTests(): void {
  revokedSessions.clear();
}

/**
 * Resolves the active public.sitepoint_admins record used for Migration 00020
 * database-level RPC attribution (update_company_status_atomic, onboarding RPCs,
 * and platform_audit_logs foreign keys) without requiring any schema changes.
 */
export async function resolveConfiguredSuperAdminRecord(
  serverSupabase: any,
  config: SuperAdminAuthEnvConfig
): Promise<VerifiedSuperAdminAdminRecord | null> {
  if (config.adminUserId) {
    const { data, error } = await serverSupabase
      .from('sitepoint_admins')
      .select('user_id, email, full_name, is_active')
      .eq('user_id', config.adminUserId)
      .eq('is_active', true)
      .maybeSingle();

    if (error) {
      console.error(
        `[SITEPOINT_SUPER_ADMIN] sitepoint_admins lookup error (code=${error?.code || 'unknown'}): ${error?.message || 'query failed'}`
      );
      return null;
    }
    if (!data || !data.is_active) {
      console.warn(
        `[SITEPOINT_SUPER_ADMIN] No active sitepoint_admins record found for configured SUPER_ADMIN_USER_ID (recordFound=${Boolean(data)}, isActive=${Boolean(data?.is_active)}).`
      );
      return null;
    }
    return {
      user_id: data.user_id,
      email: data.email,
      full_name: data.full_name,
    };
  }

  const { data: rows, error } = await serverSupabase
    .from('sitepoint_admins')
    .select('user_id, email, full_name, is_active')
    .eq('is_active', true);

  if (error) {
    console.error(
      `[SITEPOINT_SUPER_ADMIN] sitepoint_admins list error (code=${error?.code || 'unknown'}): ${error?.message || 'query failed'}`
    );
    return null;
  }
  if (!Array.isArray(rows) || rows.length === 0) {
    console.warn(
      `[SITEPOINT_SUPER_ADMIN] sitepoint_admins query returned zero active records (table is empty or all admins are inactive).`
    );
    return null;
  }

  const activeRows = rows.filter((r: any) => Boolean(r?.is_active && r?.user_id));
  if (activeRows.length === 0) {
    console.warn(
      `[SITEPOINT_SUPER_ADMIN] sitepoint_admins records exist but none are active with valid user_id.`
    );
    return null;
  }

  const normalizedLogin = normalizeLoginId(config.loginId);
  const emailMatch = activeRows.find(
    (r: any) => typeof r.email === 'string' && r.email.trim().toLowerCase() === normalizedLogin
  );
  const chosen = emailMatch || activeRows[0];
  console.log(
    `[SITEPOINT_SUPER_ADMIN] Resolved active sitepoint_admins record (activeAdminsCount=${activeRows.length}, matchedByEmail=${Boolean(emailMatch)}).`
  );

  return {
    user_id: chosen.user_id,
    email: chosen.email,
    full_name: chosen.full_name,
  };
}

export type VerifySuperAdminCookieResult =
  | {
      success: true;
      user: { id: string; email: string; fullName: string };
      adminRecord: VerifiedSuperAdminAdminRecord;
      payload: SuperAdminSessionPayload;
    }
  | {
      success: false;
      error: string;
      code: string;
      status: 401 | 403 | 503;
    };

/**
 * Independently verifies a Super Admin HttpOnly session cookie:
 * 1. Validates server Super Admin secret configuration.
 * 2. Verifies HMAC-SHA256 signature, expiration, and login ID binding.
 * 3. Verifies session jti has NOT been revoked by logout.
 * 4. Verifies bound adminUserId (sub) is STILL an active row in public.sitepoint_admins.
 */
export async function verifySuperAdminCookieSession(
  rawCookieToken: string,
  serverSupabase: any,
  bindings?: CloudflareBindings,
  nowMs?: number
): Promise<VerifySuperAdminCookieResult> {
  const cfg = getSuperAdminAuthConfig(bindings);
  if (!cfg.configured) {
    return {
      success: false,
      error: 'Super Admin authentication is not configured.',
      code: 'SUPER_ADMIN_NOT_CONFIGURED',
      status: 503,
    };
  }

  const verified = await verifySuperAdminSessionToken(rawCookieToken, {
    configuredLoginId: cfg.config.loginId,
    secret: cfg.config.sessionSecret,
    nowMs,
  });

  if (!verified.valid) {
    return {
      success: false,
      error: 'Super Admin session is invalid or expired. Please sign in again.',
      code: verified.reason === 'SESSION_EXPIRED' ? 'SESSION_EXPIRED' : 'INVALID_SESSION',
      status: 401,
    };
  }

  const revoked = await isSuperAdminSessionRevoked(verified.payload.jti, bindings, nowMs);
  if (revoked) {
    return {
      success: false,
      error: 'Super Admin session has been signed out. Please sign in again.',
      code: 'SESSION_REVOKED',
      status: 401,
    };
  }

  const { data: adminRecord, error: adminError } = await serverSupabase
    .from('sitepoint_admins')
    .select('user_id, email, full_name, is_active')
    .eq('user_id', verified.payload.sub)
    .eq('is_active', true)
    .maybeSingle();

  if (
    adminError ||
    !adminRecord ||
    !adminRecord.is_active ||
    adminRecord.user_id !== verified.payload.sub
  ) {
    return {
      success: false,
      error: 'Forbidden. Active SITEPOINT Super Admin authorization required.',
      code: 'UNAUTHORIZED_ADMIN',
      status: 403,
    };
  }

  return {
    success: true,
    user: {
      id: adminRecord.user_id,
      email: adminRecord.email,
      fullName: adminRecord.full_name,
    },
    adminRecord: {
      user_id: adminRecord.user_id,
      email: adminRecord.email,
      full_name: adminRecord.full_name,
    },
    payload: verified.payload,
  };
}
