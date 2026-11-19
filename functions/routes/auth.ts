/**
 * SITEPOINT 2.0 — Server-Side Authentication & Boss Registration Route Handler (Hono)
 * Phase: Cloudflare Pages Migration
 */

import { Hono } from 'hono';
import { SupabaseClient } from '@supabase/supabase-js';
import { AppEnv } from '../lib/types.ts';
import { getAnonSupabaseClient, getServerSupabaseClient, getSupabaseCredentials } from '../lib/supabase.ts';
import { AUTH_RATE_LIMITS, checkRateLimitAsync, getClientIp } from '../lib/rate-limit.ts';

export const authRoute = new Hono<AppEnv>();

export function escapeSqlLikePattern(input: string): string {
  return input.replace(/[\\%_]/g, '\\$&');
}

export function validateLoginIdentifierInput(raw: unknown):
  | { valid: true; cleanInput: string }
  | { valid: false; error: string; code: 'MISSING_IDENTIFIER' | 'INVALID_IDENTIFIER' } {
  if (typeof raw !== 'string') {
    return { valid: false, error: 'Login identifier is required.', code: 'MISSING_IDENTIFIER' };
  }

  const cleanInput = raw.trim().toLowerCase();
  if (!cleanInput) {
    return { valid: false, error: 'Login identifier is required.', code: 'MISSING_IDENTIFIER' };
  }

  if (cleanInput.length > 254) {
    return { valid: false, error: 'Invalid login identifier format.', code: 'INVALID_IDENTIFIER' };
  }

  // Reject SQL wildcard/escape chars (`%`, `\`), whitespace, or control chars.
  if (/[%\\\s\x00-\x1f\x7f]/.test(cleanInput)) {
    return { valid: false, error: 'Invalid login identifier format.', code: 'INVALID_IDENTIFIER' };
  }

  // Strict character allowlist for handles / email identifiers
  if (!/^[a-z0-9._+-]+(?:@[a-z0-9.-]+)?$/.test(cleanInput)) {
    return { valid: false, error: 'Invalid login identifier format.', code: 'INVALID_IDENTIFIER' };
  }

  return { valid: true, cleanInput };
}

export interface ProvisionedRegistrationResources {
  correlationId: string;
  authUserId?: string;
  profileCreated?: boolean;
  companyId?: string;
  recoveryCodeStored?: boolean;
  auditLogStored?: boolean;
}

export interface RollbackResult {
  allSucceeded: boolean;
  failures: string[];
}

function normalizeSlug(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function normalizeIdentifierPrefix(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9._-]+/g, '')
    .replace(/^[-_.]+|[-_.]+$/g, '');
}

/**
 * Computes SHA-256 hash using standard Web Crypto API (supported natively in Cloudflare Workers and Node.js).
 */
export async function sha256Hex(message: string): Promise<string> {
  const msgUint8 = new TextEncoder().encode(message);
  const hashBuffer = await crypto.subtle.digest('SHA-256', msgUint8);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Generates an alphanumeric recovery key using standard Web Crypto API.
 */
export function generateSecureRecoveryCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const randomValues = new Uint8Array(24);
  crypto.getRandomValues(randomValues);
  const segments: string[] = [];
  for (let s = 0; s < 4; s++) {
    let seg = '';
    for (let c = 0; c < 6; c++) {
      seg += chars[randomValues[s * 6 + c] % chars.length];
    }
    segments.push(seg);
  }
  return `SP-${segments.join('-')}`;
}

export async function rollbackProvisionedResources(
  serverSupabase: SupabaseClient,
  resources: ProvisionedRegistrationResources
): Promise<RollbackResult> {
  const failures: string[] = [];
  const { correlationId, authUserId, profileCreated, companyId, recoveryCodeStored, auditLogStored } = resources;

  // 1. Audit logs rollback
  if (auditLogStored && companyId) {
    try {
      const { error } = await serverSupabase
        .from('security_audit_logs')
        .delete()
        .eq('company_id', companyId);

      if (error) {
        failures.push(`security_audit_logs (${error.message})`);
      }
    } catch (e: any) {
      failures.push(`security_audit_logs (${e?.message || 'exception'})`);
    }
  }

  // 2. Recovery code hash rollback
  if (recoveryCodeStored && companyId && authUserId) {
    try {
      const { error } = await serverSupabase
        .from('boss_recovery_codes')
        .delete()
        .eq('company_id', companyId)
        .eq('user_id', authUserId);

      if (error) {
        failures.push(`boss_recovery_codes (${error.message})`);
      }
    } catch (e: any) {
      failures.push(`boss_recovery_codes (${e?.message || 'exception'})`);
    }
  }

  // 3. Company & membership rollback
  if (companyId && authUserId) {
    try {
      const { error: memberError } = await serverSupabase
        .from('company_members')
        .delete()
        .eq('company_id', companyId);

      if (memberError) {
        failures.push(`company_members (${memberError.message})`);
      }

      const { error: companyError } = await serverSupabase
        .from('companies')
        .delete()
        .eq('id', companyId)
        .eq('created_by', authUserId);

      if (companyError) {
        failures.push(`companies (${companyError.message})`);
      }
    } catch (e: any) {
      failures.push(`companies (${e?.message || 'exception'})`);
    }
  }

  // 4. User profile rollback
  if (profileCreated && authUserId) {
    try {
      const { error } = await serverSupabase
        .from('user_profiles')
        .delete()
        .eq('id', authUserId);

      if (error) {
        failures.push(`user_profiles (${error.message})`);
      }
    } catch (e: any) {
      failures.push(`user_profiles (${e?.message || 'exception'})`);
    }
  }

  // 5. Supabase Auth user rollback
  if (authUserId) {
    try {
      const { error } = await serverSupabase.auth.admin.deleteUser(authUserId);
      if (error) {
        failures.push(`auth_user (${error.message})`);
      }
    } catch (e: any) {
      failures.push(`auth_user (${e?.message || 'exception'})`);
    }
  }

  const allSucceeded = failures.length === 0;
  if (!allSucceeded) {
    console.error(
      `[SITEPOINT-ROLLBACK-FAILURE] CorrelationId=${correlationId} AuthUserId=${authUserId || 'none'} CompanyId=${companyId || 'none'} Failed steps: ${failures.join('; ')}`
    );
  } else {
    console.log(
      `[SITEPOINT-ROLLBACK-SUCCESS] CorrelationId=${correlationId} AuthUserId=${authUserId || 'none'} CompanyId=${companyId || 'none'} Compensating rollback completed.`
    );
  }

  return { allSucceeded, failures };
}

/**
 * POST /api/auth/register-boss
 * Disabled in favor of Super Admin approval-based company onboarding.
 */
authRoute.post('/auth/register-boss', (c) => {
  return c.json({
    error: 'Direct company registration is disabled. Please submit a company access request for SITEPOINT administrator approval.',
    code: 'DIRECT_REGISTRATION_DISABLED',
  }, 403);
});

/**
 * GET /api/auth/config
 * Returns public, client-safe Supabase configuration for browser clients.
 * NEVER exposes SUPABASE_SERVICE_ROLE_KEY.
 */
authRoute.get('/auth/config', (c) => {
  const { url, anonKey, isConfigured } = getSupabaseCredentials(c.env);
  return c.json({
    supabaseUrl: url || null,
    supabaseAnonKey: anonKey || null,
    isConfigured: Boolean(url && anonKey),
  });
});

/**
 * GET /api/auth/me
 */
authRoute.get('/auth/me', async (c) => {
  try {
    const authHeader = c.req.header('authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return c.json({ error: 'Missing or malformed Authorization header.' }, 401);
    }

    const token = authHeader.replace(/^Bearer\s+/i, '');
    if (!token) {
      return c.json({ error: 'Empty bearer token.' }, 401);
    }

    const { isConfigured } = getSupabaseCredentials(c.env);
    if (!isConfigured) {
      return c.json({
        error: 'Supabase server configuration is missing.',
        code: 'SUPABASE_UNCONFIGURED',
      }, 503);
    }

    const serverSupabase = getServerSupabaseClient(c.env);
    if (!serverSupabase) {
      return c.json({ error: 'Failed to initialize server Supabase client.' }, 503);
    }

    const { data: userData, error: userError } = await serverSupabase.auth.getUser(token);
    if (userError || !userData?.user) {
      return c.json({ error: 'Session token is invalid or expired.' }, 401);
    }

    const user = userData.user;

    const { data: profile } = await serverSupabase
      .from('user_profiles')
      .select('id, login_identifier, full_name, phone_number')
      .eq('id', user.id)
      .maybeSingle();

    const { data: membership } = await serverSupabase
      .from('company_members')
      .select('role, status, company:companies(id, name, slug, status, status_reason, status_updated_at, archived_at, archive_reason)')
      .eq('user_id', user.id)
      .eq('status', 'active')
      .maybeSingle();

    const { data: adminRecord } = await serverSupabase
      .from('sitepoint_admins')
      .select('user_id, full_name, is_active')
      .eq('user_id', user.id)
      .eq('is_active', true)
      .maybeSingle();

    const isSuperAdmin = Boolean(adminRecord?.is_active && adminRecord.user_id === user.id);
    const rawCompany = membership
      ? (Array.isArray(membership.company) ? membership.company[0] : membership.company)
      : null;
    const companyStatus =
      rawCompany && typeof rawCompany.status === 'string' ? rawCompany.status : null;
    const companyAccessBlocked = Boolean(
      membership && (!rawCompany || rawCompany.status !== 'active')
    );

    return c.json({
      authenticated: true,
      isSuperAdmin,
      companyAccessBlocked,
      user: {
        id: user.id,
        email: user.email,
        loginIdentifier: profile?.login_identifier || user.email,
        fullName: profile?.full_name || adminRecord?.full_name || user.user_metadata?.full_name || 'User',
        phoneNumber: profile?.phone_number || null,
      },
      membership: membership ? {
        role: membership.role,
        status: membership.status,
        company: rawCompany ? {
          id: rawCompany.id,
          name: rawCompany.name,
          slug: rawCompany.slug,
          status: companyStatus,
          statusReason: rawCompany.status_reason ?? null,
          statusUpdatedAt: rawCompany.status_updated_at ?? null,
          archivedAt: rawCompany.archived_at ?? null,
          archiveReason: rawCompany.archive_reason ?? null,
        } : null,
      } : null,
    }, 200);
  } catch (err: any) {
    console.error('[SITEPOINT] Unhandled error in /api/auth/me:', err);
    return c.json({ error: 'Internal server error verifying session.' }, 500);
  }
});

/**
 * POST /api/auth/resolve-identifier
 * Normalizes login identifiers with rate limiting and strict SQL wildcard rejection.
 * Security: NEVER reveals whether an account exists, NEVER leaks real Auth emails,
 * and returns a uniform response shape for all syntactically valid inputs.
 */
authRoute.post('/auth/resolve-identifier', async (c) => {
  try {
    const clientIp = getClientIp(c.req.raw.headers);
    const rate = await checkRateLimitAsync(
      'auth:resolve-identifier',
      clientIp,
      AUTH_RATE_LIMITS.RESOLVE_IDENTIFIER,
      c.env
    );
    if (!rate.allowed) {
      c.header('Retry-After', String(rate.retryAfterSeconds));
      return c.json({
        error: 'Too many login identifier requests. Please try again later.',
        code: 'RATE_LIMITED',
      }, 429);
    }

    const body = await c.req.json().catch(() => ({}));
    const validation = validateLoginIdentifierInput(body?.identifier);
    if (!validation.valid) {
      return c.json({
        error: validation.error,
        code: validation.code,
      }, 400);
    }

    const { cleanInput } = validation;
    return c.json({ email: cleanInput, identifier: cleanInput }, 200);
  } catch (err: any) {
    console.error('[SITEPOINT] Error in /api/auth/resolve-identifier:', err?.message || err);
    return c.json({ error: 'Unable to process login identifier.' }, 400);
  }
});

/**
 * POST /api/auth/sign-in
 * Authenticates Boss, PM, Site Engineer, or Super Admin via real business email,
 * legacy `.sitepoint.internal` identifier, or short handle without ever exposing
 * account existence or real email addresses to unauthenticated callers.
 */
authRoute.post('/auth/sign-in', async (c) => {
  try {
    const clientIp = getClientIp(c.req.raw.headers);
    const rate = await checkRateLimitAsync(
      'auth:sign-in',
      clientIp,
      AUTH_RATE_LIMITS.SIGN_IN,
      c.env
    );
    if (!rate.allowed) {
      c.header('Retry-After', String(rate.retryAfterSeconds));
      return c.json({
        error: 'Too many sign-in attempts. Please try again later.',
        code: 'RATE_LIMITED',
      }, 429);
    }

    const body = await c.req.json().catch(() => ({}));
    const validation = validateLoginIdentifierInput(body?.identifier);
    if (!validation.valid) {
      return c.json({ error: validation.error, code: validation.code }, 400);
    }

    const password = body?.password;
    if (!password || typeof password !== 'string') {
      return c.json({ error: 'Password is required.' }, 400);
    }

    const serverSupabase = getServerSupabaseClient(c.env);
    const authSupabase = getAnonSupabaseClient(c.env);
    if (!serverSupabase || !authSupabase) {
      return c.json({ error: 'Supabase server configuration is missing.' }, 503);
    }

    const { cleanInput } = validation;
    let targetEmail: string | null = null;

    // 1. Exact login_identifier lookup (covers legacy handles and real-email profiles)
    const { data: directProfile } = await serverSupabase
      .from('user_profiles')
      .select('id, login_identifier')
      .eq('login_identifier', cleanInput)
      .maybeSingle();

    if (directProfile) {
      const { data: authUser } = await serverSupabase.auth.admin.getUserById(directProfile.id);
      if (authUser?.user?.email) {
        targetEmail = authUser.user.email;
      }
    } else if (!cleanInput.includes('@')) {
      // 2. Escaped prefix lookup for short handles (e.g. 'aksh-boss' -> 'aksh-boss@company.sitepoint.internal')
      const escapedPrefix = escapeSqlLikePattern(cleanInput);
      const { data: matchedProfiles } = await serverSupabase
        .from('user_profiles')
        .select('id, login_identifier')
        .like('login_identifier', `${escapedPrefix}@%`)
        .limit(2);

      if (matchedProfiles && matchedProfiles.length === 1) {
        const { data: authUser } = await serverSupabase.auth.admin.getUserById(matchedProfiles[0].id);
        if (authUser?.user?.email) {
          targetEmail = authUser.user.email;
        }
      }
    } else {
      // 3. Direct email input (e.g. Super Admin with no user_profiles row, or real business email)
      targetEmail = cleanInput;
    }

    // Never leak whether user existed or matched multiple short handles
    if (!targetEmail) {
      return c.json({ error: 'Invalid login credentials.' }, 401);
    }

    const { data: signInData, error: signInError } = await authSupabase.auth.signInWithPassword({
      email: targetEmail,
      password,
    });

    if (signInError || !signInData?.session?.access_token || !signInData?.session?.refresh_token) {
      return c.json({ error: 'Invalid login credentials.' }, 401);
    }

    return c.json({
      success: true,
      session: {
        access_token: signInData.session.access_token,
        refresh_token: signInData.session.refresh_token,
        expires_at: signInData.session.expires_at,
        expires_in: signInData.session.expires_in,
        token_type: signInData.session.token_type || 'bearer',
      },
    }, 200);
  } catch (err: any) {
    console.error('[SITEPOINT] Error in /api/auth/sign-in:', err?.message || err);
    return c.json({ error: 'Invalid login credentials.' }, 401);
  }
});
