/**
 * SITEPOINT — Server-Side Authentication & Boss Registration Route Handler
 * Phase: 2C (Secure Authentication Foundation - Reliability Hardened)
 */

import { Router, Request, Response } from 'express';
import crypto from 'crypto';
import { SupabaseClient } from '@supabase/supabase-js';
import { getAnonSupabaseClient, getServerSupabaseClient, isServerSupabaseConfigured } from '../lib/supabase.ts';
import { AUTH_RATE_LIMITS, checkRateLimit, getExpressClientIp } from '../lib/rate-limit.ts';

export const authRouter = Router();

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

  if (/[%\\\s\x00-\x1f\x7f]/.test(cleanInput)) {
    return { valid: false, error: 'Invalid login identifier format.', code: 'INVALID_IDENTIFIER' };
  }

  if (!/^[a-z0-9._+-]+(?:@[a-z0-9.-]+)?$/.test(cleanInput)) {
    return { valid: false, error: 'Invalid login identifier format.', code: 'INVALID_IDENTIFIER' };
  }

  return { valid: true, cleanInput };
}

/**
 * Tracks resources provisioned during the registration attempt.
 * Used for targeted compensating rollback in reverse dependency order.
 */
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

/**
 * Normalizes input string to clean lowercase alphanumeric slug with single dashes.
 */
function normalizeSlug(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Normalizes user identifier handle to safe lowercase token.
 */
function normalizeIdentifierPrefix(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9._-]+/g, '')
    .replace(/^[-_.]+|[-_.]+$/g, '');
}

/**
 * Executes a compensating rollback of partially provisioned resources in reverse dependency order.
 * Strictly scoped to the specific userId and companyId created in this attempt.
 * Does not expose secrets in logs or responses.
 */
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
      // Clean up membership records explicitly first
      const { error: memberError } = await serverSupabase
        .from('company_members')
        .delete()
        .eq('company_id', companyId);

      if (memberError) {
        failures.push(`company_members (${memberError.message})`);
      }

      // Clean up the company record, guarded strictly by companyId and created_by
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

  // 5. Supabase GoTrue Auth user rollback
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
authRouter.post('/auth/register-boss', (_req: Request, res: Response) => {
  return res.status(403).json({
    error: 'Direct company registration is disabled. Please submit a company access request for SITEPOINT administrator approval.',
    code: 'DIRECT_REGISTRATION_DISABLED',
  });
});

/**
 * GET /api/auth/config
 * Returns public, client-safe Supabase configuration for browser clients.
 * NEVER exposes SUPABASE_SERVICE_ROLE_KEY.
 */
authRouter.get('/auth/config', (_req: Request, res: Response) => {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || null;
  const anonKey = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || null;
  return res.json({
    supabaseUrl: url,
    supabaseAnonKey: anonKey,
    isConfigured: Boolean(url && anonKey),
  });
});

/**
 * GET /api/auth/me
 * Verifies the incoming Bearer token and returns the authenticated user's profile, role, and company.
 */
authRouter.get('/auth/me', async (req: Request, res: Response) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Missing or malformed Authorization header.' });
    }

    const token = authHeader.replace(/^Bearer\s+/i, '');
    if (!token) {
      return res.status(401).json({ error: 'Empty bearer token.' });
    }

    if (!isServerSupabaseConfigured) {
      return res.status(503).json({
        error: 'Supabase server configuration is missing.',
        code: 'SUPABASE_UNCONFIGURED'
      });
    }

    const serverSupabase = getServerSupabaseClient();
    if (!serverSupabase) {
      return res.status(503).json({ error: 'Failed to initialize server Supabase client.' });
    }

    // Validate JWT session with Supabase Auth
    const { data: userData, error: userError } = await serverSupabase.auth.getUser(token);
    if (userError || !userData.user) {
      return res.status(401).json({ error: 'Session token is invalid or expired.' });
    }

    const user = userData.user;

    // Fetch User Profile
    const { data: profile } = await serverSupabase
      .from('user_profiles')
      .select('id, login_identifier, full_name, phone_number')
      .eq('id', user.id)
      .maybeSingle();

    // Fetch Active Company Membership & Company lifecycle details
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

    return res.status(200).json({
      authenticated: true,
      isSuperAdmin,
      companyAccessBlocked,
      user: {
        id: user.id,
        email: user.email,
        loginIdentifier: profile?.login_identifier || user.email,
        fullName: profile?.full_name || adminRecord?.full_name || user.user_metadata?.full_name || 'User',
        phoneNumber: profile?.phone_number || null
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
        } : null
      } : null
    });

  } catch (err: any) {
    console.error('[SITEPOINT] Unhandled error in /api/auth/me:', err);
    return res.status(500).json({ error: 'Internal server error verifying session.' });
  }
});

/**
 * POST /api/auth/resolve-identifier
 * Normalizes login identifiers with rate limiting and strict SQL wildcard rejection.
 * Security: NEVER reveals whether an account exists and NEVER exposes real emails.
 */
authRouter.post('/auth/resolve-identifier', async (req: Request, res: Response) => {
  try {
    const clientIp = getExpressClientIp(req);
    const rate = checkRateLimit('auth:resolve-identifier', clientIp, AUTH_RATE_LIMITS.RESOLVE_IDENTIFIER);
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSeconds));
      return res.status(429).json({
        error: 'Too many login identifier requests. Please try again later.',
        code: 'RATE_LIMITED',
      });
    }

    const validation = validateLoginIdentifierInput(req.body?.identifier);
    if (!validation.valid) {
      return res.status(400).json({
        error: validation.error,
        code: validation.code,
      });
    }

    const { cleanInput } = validation;
    return res.status(200).json({ email: cleanInput, identifier: cleanInput });
  } catch (err: any) {
    console.error('[SITEPOINT] Error in /api/auth/resolve-identifier:', err?.message || err);
    return res.status(400).json({ error: 'Unable to process login identifier.' });
  }
});

/**
 * POST /api/auth/sign-in
 * Password-verified sign-in for short handles, legacy identifiers, real emails, and Super Admins.
 */
authRouter.post('/auth/sign-in', async (req: Request, res: Response) => {
  try {
    const clientIp = getExpressClientIp(req);
    const rate = checkRateLimit('auth:sign-in', clientIp, AUTH_RATE_LIMITS.SIGN_IN);
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSeconds));
      return res.status(429).json({
        error: 'Too many sign-in attempts. Please try again later.',
        code: 'RATE_LIMITED',
      });
    }

    const validation = validateLoginIdentifierInput(req.body?.identifier);
    if (!validation.valid) {
      return res.status(400).json({ error: validation.error, code: validation.code });
    }

    const password = req.body?.password;
    if (!password || typeof password !== 'string') {
      return res.status(400).json({ error: 'Password is required.' });
    }

    if (!isServerSupabaseConfigured) {
      return res.status(503).json({ error: 'Supabase server configuration is missing.' });
    }

    const serverSupabase = getServerSupabaseClient();
    const authSupabase = getAnonSupabaseClient();
    if (!serverSupabase || !authSupabase) {
      return res.status(503).json({ error: 'Supabase server configuration is missing.' });
    }

    const { cleanInput } = validation;
    let targetEmail: string | null = null;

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
      targetEmail = cleanInput;
    }

    if (!targetEmail) {
      return res.status(401).json({ error: 'Invalid login credentials.' });
    }

    const { data: signInData, error: signInError } = await authSupabase.auth.signInWithPassword({
      email: targetEmail,
      password,
    });

    if (signInError || !signInData?.session?.access_token || !signInData?.session?.refresh_token) {
      return res.status(401).json({ error: 'Invalid login credentials.' });
    }

    return res.status(200).json({
      success: true,
      session: {
        access_token: signInData.session.access_token,
        refresh_token: signInData.session.refresh_token,
        expires_at: signInData.session.expires_at,
        expires_in: signInData.session.expires_in,
        token_type: signInData.session.token_type || 'bearer',
      },
    });
  } catch (err: any) {
    console.error('[SITEPOINT] Error in /api/auth/sign-in:', err?.message || err);
    return res.status(401).json({ error: 'Invalid login credentials.' });
  }
});
