/**
 * SITEPOINT 2.0 — Server-Side Authentication & Boss Registration Route Handler (Hono)
 * Phase: Cloudflare Pages Migration
 */

import { Hono } from 'hono';
import { SupabaseClient } from '@supabase/supabase-js';
import { AppEnv } from '../lib/types.ts';
import { getServerSupabaseClient, getSupabaseCredentials } from '../lib/supabase.ts';

export const authRoute = new Hono<AppEnv>();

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
 */
authRoute.post('/auth/register-boss', async (c) => {
  const correlationId = crypto.randomUUID();
  const resources: ProvisionedRegistrationResources = { correlationId };
  let serverSupabase: SupabaseClient | null = null;

  try {
    const body = await c.req.json().catch(() => ({}));
    const { companyName, companySlug, fullName, identifierPrefix, password } = body;

    // 1. Input Validation
    if (!companyName || typeof companyName !== 'string' || companyName.trim().length < 2) {
      return c.json({ error: 'Company name must be at least 2 characters.', correlationId }, 400);
    }

    if (!fullName || typeof fullName !== 'string' || fullName.trim().length < 2) {
      return c.json({ error: 'Boss full name must be at least 2 characters.', correlationId }, 400);
    }

    if (!password || typeof password !== 'string' || password.length < 8) {
      return c.json({ error: 'Password must be at least 8 characters.', correlationId }, 400);
    }

    const cleanSlug = normalizeSlug(companySlug || companyName);
    if (!cleanSlug || cleanSlug.length < 2) {
      return c.json({
        error: 'Valid company slug could not be determined. Minimum 2 alphanumeric characters required.',
        correlationId,
      }, 400);
    }

    const cleanPrefix = normalizeIdentifierPrefix(identifierPrefix || fullName);
    if (!cleanPrefix || cleanPrefix.length < 2) {
      return c.json({
        error: 'Valid identifier prefix could not be determined. Minimum 2 characters required.',
        correlationId,
      }, 400);
    }

    const shortIdentifier = `${cleanPrefix}-boss`.toLowerCase();
    const normalizedIdentifier = `${cleanPrefix}-boss@${cleanSlug}.sitepoint.internal`.toLowerCase();

    // 2. Ensure Server Supabase is Configured
    const { isConfigured } = getSupabaseCredentials(c.env);
    if (!isConfigured) {
      return c.json({
        error: 'Supabase server configuration is missing. Ensure SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are set in environment variables.',
        code: 'SUPABASE_UNCONFIGURED',
        correlationId,
      }, 503);
    }

    serverSupabase = getServerSupabaseClient(c.env);
    if (!serverSupabase) {
      return c.json({ error: 'Failed to initialize server Supabase client.', correlationId }, 503);
    }

    // 3. Collision Pre-checks
    const { data: existingCompany } = await serverSupabase
      .from('companies')
      .select('id')
      .eq('slug', cleanSlug)
      .maybeSingle();

    if (existingCompany) {
      return c.json({
        error: `Company slug '${cleanSlug}' is already registered. Please choose another name or slug.`,
        correlationId,
      }, 400);
    }

    const { data: existingProfile } = await serverSupabase
      .from('user_profiles')
      .select('id')
      .eq('login_identifier', normalizedIdentifier)
      .maybeSingle();

    if (existingProfile) {
      return c.json({
        error: `Login identifier '${shortIdentifier}' is already registered under this company prefix.`,
        correlationId,
      }, 400);
    }

    // 4. Generate Emergency Recovery Code & Hash
    const rawRecoveryCode = generateSecureRecoveryCode();
    const codeHash = await sha256Hex(rawRecoveryCode);

    // 5. Provision Supabase Auth User
    const { data: authData, error: authError } = await serverSupabase.auth.admin.createUser({
      email: normalizedIdentifier,
      password,
      email_confirm: true,
      user_metadata: {
        full_name: fullName.trim(),
        role: 'boss',
        company_slug: cleanSlug,
      },
    });

    if (authError || !authData.user) {
      return c.json({
        error: `Failed to create authentication user: ${authError?.message || 'Authentication service error'}.`,
        correlationId,
      }, 500);
    }

    const userId = authData.user.id;
    resources.authUserId = userId;

    // 6. Create User Profile
    const { error: profileError } = await serverSupabase
      .from('user_profiles')
      .insert({
        id: userId,
        login_identifier: normalizedIdentifier,
        full_name: fullName.trim(),
      });

    if (profileError) {
      const rollback = await rollbackProvisionedResources(serverSupabase, resources);
      return c.json({
        error: rollback.allSucceeded
          ? `Failed to initialize user profile: ${profileError.message}. Registration was safely rolled back.`
          : `Failed to initialize user profile and compensating cleanup encountered errors. Reference ID: ${correlationId}`,
        correlationId,
      }, 500);
    }
    resources.profileCreated = true;

    // 7. Create Company & Membership via Atomic Transaction
    const { data: newCompany, error: companyInsertError } = await serverSupabase
      .from('companies')
      .insert({
        name: companyName.trim(),
        slug: cleanSlug,
        created_by: userId,
      })
      .select('id, name, slug')
      .single();

    if (companyInsertError || !newCompany) {
      const rollback = await rollbackProvisionedResources(serverSupabase, resources);
      return c.json({
        error: rollback.allSucceeded
          ? `Failed to create company: ${companyInsertError?.message || 'Unknown database error'}. Registration was safely rolled back.`
          : `Failed to create company and compensating cleanup encountered errors. Reference ID: ${correlationId}`,
        correlationId,
      }, 500);
    }
    resources.companyId = newCompany.id;

    // 8. MANDATORY: Store Hashed Recovery Code
    const { error: recoveryError } = await serverSupabase
      .from('boss_recovery_codes')
      .insert({
        company_id: newCompany.id,
        user_id: userId,
        code_hash: codeHash,
      });

    if (recoveryError) {
      const rollback = await rollbackProvisionedResources(serverSupabase, resources);
      return c.json({
        error: rollback.allSucceeded
          ? `Failed to store master recovery key: ${recoveryError.message}. Registration was safely rolled back.`
          : `Failed to store master recovery key and compensating cleanup encountered errors. Reference ID: ${correlationId}`,
        correlationId,
      }, 500);
    }
    resources.recoveryCodeStored = true;

    // 9. Write Security Audit Log
    const { error: auditError } = await serverSupabase
      .from('security_audit_logs')
      .insert({
        company_id: newCompany.id,
        actor_id: userId,
        action: 'COMPANY_REGISTERED',
        metadata: {
          company_name: companyName.trim(),
          slug: cleanSlug,
          login_identifier: normalizedIdentifier,
          correlation_id: correlationId,
        },
      });

    if (auditError) {
      const rollback = await rollbackProvisionedResources(serverSupabase, resources);
      return c.json({
        error: rollback.allSucceeded
          ? `Failed to record audit trail: ${auditError.message}. Registration was safely rolled back.`
          : `Failed to record audit trail and compensating cleanup encountered errors. Reference ID: ${correlationId}`,
        correlationId,
      }, 500);
    }
    resources.auditLogStored = true;

    // 10. Success: Return HTTP 201
    return c.json({
      success: true,
      message: 'Company and Boss account successfully registered.',
      correlationId,
      user: {
        id: userId,
        loginIdentifier: shortIdentifier,
        email: normalizedIdentifier,
        fullName: fullName.trim(),
      },
      company: {
        id: newCompany.id,
        name: newCompany.name,
        slug: newCompany.slug,
      },
      recoveryCode: rawRecoveryCode,
    }, 201);
  } catch (err: any) {
    console.error(`[SITEPOINT] Unhandled exception during Boss registration (CorrelationId=${resources.correlationId}):`, err?.message || err);

    let rollbackSucceeded = true;
    if (serverSupabase && (resources.authUserId || resources.companyId || resources.profileCreated)) {
      const rollback = await rollbackProvisionedResources(serverSupabase, resources);
      rollbackSucceeded = rollback.allSucceeded;
    }

    return c.json({
      error: rollbackSucceeded
        ? 'Internal server error during registration. All provisioned resources were safely rolled back.'
        : `Internal server error during registration and rollback had errors. Reference ID: ${resources.correlationId}`,
      correlationId: resources.correlationId,
    }, 500);
  }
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
      .select('role, status, company:companies(id, name, slug)')
      .eq('user_id', user.id)
      .eq('status', 'active')
      .maybeSingle();

    return c.json({
      authenticated: true,
      user: {
        id: user.id,
        email: user.email,
        loginIdentifier: profile?.login_identifier || user.email,
        fullName: profile?.full_name || user.user_metadata?.full_name || 'User',
        phoneNumber: profile?.phone_number || null,
      },
      membership: membership ? {
        role: membership.role,
        status: membership.status,
        company: membership.company,
      } : null,
    }, 200);
  } catch (err: any) {
    console.error('[SITEPOINT] Unhandled error in /api/auth/me:', err);
    return c.json({ error: 'Internal server error verifying session.' }, 500);
  }
});

/**
 * POST /api/auth/resolve-identifier
 */
authRoute.post('/auth/resolve-identifier', async (c) => {
  try {
    const body = await c.req.json().catch(() => ({}));
    const { identifier } = body;
    if (!identifier || typeof identifier !== 'string') {
      return c.json({ error: 'Login identifier is required.' }, 400);
    }

    const cleanInput = identifier.trim().toLowerCase();
    const serverSupabase = getServerSupabaseClient(c.env);

    if (!serverSupabase) {
      return c.json({ email: cleanInput, identifier: cleanInput }, 200);
    }

    const { data: directProfile } = await serverSupabase
      .from('user_profiles')
      .select('id, login_identifier')
      .eq('login_identifier', cleanInput)
      .maybeSingle();

    if (directProfile) {
      const { data: authUser } = await serverSupabase.auth.admin.getUserById(directProfile.id);
      if (authUser?.user?.email) {
        return c.json({
          email: authUser.user.email,
          loginIdentifier: directProfile.login_identifier,
        }, 200);
      }
    }

    if (!cleanInput.includes('@')) {
      const { data: matchedProfiles } = await serverSupabase
        .from('user_profiles')
        .select('id, login_identifier')
        .like('login_identifier', `${cleanInput}@%`);

      if (matchedProfiles && matchedProfiles.length === 1) {
        const { data: authUser } = await serverSupabase.auth.admin.getUserById(matchedProfiles[0].id);
        if (authUser?.user?.email) {
          return c.json({
            email: authUser.user.email,
            loginIdentifier: matchedProfiles[0].login_identifier,
          }, 200);
        }
      } else if (matchedProfiles && matchedProfiles.length > 1) {
        return c.json({
          error: `Multiple accounts found matching '${cleanInput}'. Please enter your full company-scoped identifier.`,
        }, 400);
      }
    }

    return c.json({ email: cleanInput, identifier: cleanInput }, 200);
  } catch (err: any) {
    console.error('[SITEPOINT] Error in /api/auth/resolve-identifier:', err);
    return c.json({ email: '' }, 200);
  }
});
