/**
 * SITEPOINT — Server-Side Authentication & Boss Registration Route Handler
 * Phase: 2C (Secure Authentication Foundation - Reliability Hardened)
 */

import { Router, Request, Response } from 'express';
import crypto from 'crypto';
import { SupabaseClient } from '@supabase/supabase-js';
import { getServerSupabaseClient, isServerSupabaseConfigured } from '../lib/supabase.ts';

export const authRouter = Router();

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
 * Provisions a new Company and Boss account using an orchestrated multi-service workflow
 * with strict failure compensation and mandatory recovery key persistence.
 */
authRouter.post('/auth/register-boss', async (req: Request, res: Response) => {
  const correlationId = crypto.randomUUID();
  const resources: ProvisionedRegistrationResources = { correlationId };
  let serverSupabase: SupabaseClient | null = null;

  try {
    const { companyName, companySlug, fullName, identifierPrefix, password } = req.body;

    // 1. Input Validation
    if (!companyName || typeof companyName !== 'string' || companyName.trim().length < 2) {
      return res.status(400).json({ error: 'Company name must be at least 2 characters.', correlationId });
    }

    if (!fullName || typeof fullName !== 'string' || fullName.trim().length < 2) {
      return res.status(400).json({ error: 'Boss full name must be at least 2 characters.', correlationId });
    }

    if (!password || typeof password !== 'string' || password.length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters.', correlationId });
    }

    const cleanSlug = normalizeSlug(companySlug || companyName);
    if (!cleanSlug || cleanSlug.length < 2) {
      return res.status(400).json({
        error: 'Valid company slug could not be determined. Minimum 2 alphanumeric characters required.',
        correlationId
      });
    }

    const cleanPrefix = normalizeIdentifierPrefix(identifierPrefix || fullName);
    if (!cleanPrefix || cleanPrefix.length < 2) {
      return res.status(400).json({
        error: 'Valid identifier prefix could not be determined. Minimum 2 characters required.',
        correlationId
      });
    }

    // Short readable identifier: <prefix>-boss (e.g. aksh-boss)
    const shortIdentifier = `${cleanPrefix}-boss`.toLowerCase();
    // Synthetic GoTrue email for Supabase Auth compliance
    const normalizedIdentifier = `${cleanPrefix}-boss@${cleanSlug}.sitepoint.internal`.toLowerCase();

    // 2. Ensure Server Supabase is Configured
    if (!isServerSupabaseConfigured) {
      return res.status(503).json({
        error: 'Supabase server configuration is missing. Ensure SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are set in environment variables.',
        code: 'SUPABASE_UNCONFIGURED',
        correlationId
      });
    }

    serverSupabase = getServerSupabaseClient();
    if (!serverSupabase) {
      return res.status(503).json({ error: 'Failed to initialize server Supabase client.', correlationId });
    }

    // 3. Collision Pre-checks (Unique Slug & Identifier)
    const { data: existingCompany } = await serverSupabase
      .from('companies')
      .select('id')
      .eq('slug', cleanSlug)
      .maybeSingle();

    if (existingCompany) {
      return res.status(400).json({
        error: `Company slug '${cleanSlug}' is already registered. Please choose another name or slug.`,
        correlationId
      });
    }

    const { data: existingProfile } = await serverSupabase
      .from('user_profiles')
      .select('id')
      .or(`login_identifier.eq.${shortIdentifier},login_identifier.eq.${normalizedIdentifier}`)
      .maybeSingle();

    if (existingProfile) {
      return res.status(400).json({
        error: `Login identifier '${shortIdentifier}' is already registered. Please choose another prefix.`,
        correlationId
      });
    }

    // 4. Create Auth User in Supabase Auth via Admin API
    const { data: authData, error: authError } = await serverSupabase.auth.admin.createUser({
      email: normalizedIdentifier,
      password: password,
      email_confirm: true,
      user_metadata: {
        full_name: fullName.trim(),
        role: 'boss',
        short_identifier: shortIdentifier
      }
    });

    if (authError || !authData.user) {
      return res.status(400).json({
        error: authError?.message || 'Failed to create authentication user in Supabase.',
        correlationId
      });
    }

    const userId = authData.user.id;
    resources.authUserId = userId;

    // 5. Insert User Profile with short identifier
    const { error: profileError } = await serverSupabase
      .from('user_profiles')
      .insert({
        id: userId,
        login_identifier: shortIdentifier,
        full_name: fullName.trim()
      });

    if (profileError) {
      const rollback = await rollbackProvisionedResources(serverSupabase, resources);
      return res.status(500).json({
        error: rollback.allSucceeded
          ? `Failed to create user profile: ${profileError.message}. Registration was safely rolled back.`
          : `Failed to create user profile and compensating cleanup encountered errors. Reference ID: ${correlationId}`,
        correlationId
      });
    }
    resources.profileCreated = true;

    // 6. Generate Master Boss Recovery Code (6 random bytes -> 48-bit CSPRNG)
    const rawRecoveryCode = 'SP-' + crypto.randomBytes(6).toString('hex').toUpperCase().match(/.{1,4}/g)!.join('-');
    const codeHash = crypto.createHash('sha256').update(rawRecoveryCode).digest('hex');

    // 7. Insert Company (Postgres trigger 'on_company_created_assign_boss' assigns Boss membership atomically)
    const { data: newCompany, error: companyError } = await serverSupabase
      .from('companies')
      .insert({
        name: companyName.trim(),
        slug: cleanSlug,
        created_by: userId
      })
      .select('id, name, slug')
      .single();

    if (companyError || !newCompany) {
      const rollback = await rollbackProvisionedResources(serverSupabase, resources);
      return res.status(500).json({
        error: rollback.allSucceeded
          ? `Failed to create company: ${companyError?.message || 'Unknown database error'}. Registration was safely rolled back.`
          : `Failed to create company and compensating cleanup encountered errors. Reference ID: ${correlationId}`,
        correlationId
      });
    }
    resources.companyId = newCompany.id;

    // 8. MANDATORY: Store Hashed Recovery Code
    // If storing the recovery code hash fails, registration CANNOT succeed.
    const { error: recoveryError } = await serverSupabase
      .from('boss_recovery_codes')
      .insert({
        company_id: newCompany.id,
        user_id: userId,
        code_hash: codeHash
      });

    if (recoveryError) {
      const rollback = await rollbackProvisionedResources(serverSupabase, resources);
      return res.status(500).json({
        error: rollback.allSucceeded
          ? `Failed to store master recovery key: ${recoveryError.message}. Registration was safely rolled back.`
          : `Failed to store master recovery key and compensating cleanup encountered errors. Reference ID: ${correlationId}`,
        correlationId
      });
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
          correlation_id: correlationId
        }
      });

    if (auditError) {
      const rollback = await rollbackProvisionedResources(serverSupabase, resources);
      return res.status(500).json({
        error: rollback.allSucceeded
          ? `Failed to record audit trail: ${auditError.message}. Registration was safely rolled back.`
          : `Failed to record audit trail and compensating cleanup encountered errors. Reference ID: ${correlationId}`,
        correlationId
      });
    }
    resources.auditLogStored = true;

    // 10. Success: Return HTTP 201 only when ALL provisioned components and hashes are persisted
    return res.status(201).json({
      success: true,
      message: 'Company and Boss account successfully registered.',
      correlationId,
      user: {
        id: userId,
        loginIdentifier: shortIdentifier,
        email: normalizedIdentifier,
        fullName: fullName.trim()
      },
      company: {
        id: newCompany.id,
        name: newCompany.name,
        slug: newCompany.slug
      },
      recoveryCode: rawRecoveryCode
    });

  } catch (err: any) {
    console.error(`[SITEPOINT] Unhandled exception during Boss registration (CorrelationId=${resources.correlationId}):`, err?.message || err);

    let rollbackSucceeded = true;
    if (serverSupabase && (resources.authUserId || resources.companyId || resources.profileCreated)) {
      const rollback = await rollbackProvisionedResources(serverSupabase, resources);
      rollbackSucceeded = rollback.allSucceeded;
    }

    return res.status(500).json({
      error: rollbackSucceeded
        ? 'Internal server error during registration. All provisioned resources were safely rolled back.'
        : `Internal server error during registration and rollback had errors. Reference ID: ${resources.correlationId}`,
      correlationId: resources.correlationId
    });
  }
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

    // Fetch Active Company Membership & Company details
    const { data: membership } = await serverSupabase
      .from('company_members')
      .select('role, status, company:companies(id, name, slug)')
      .eq('user_id', user.id)
      .eq('status', 'active')
      .maybeSingle();

    return res.status(200).json({
      authenticated: true,
      user: {
        id: user.id,
        email: user.email,
        loginIdentifier: profile?.login_identifier || user.email,
        fullName: profile?.full_name || user.user_metadata?.full_name || 'User',
        phoneNumber: profile?.phone_number || null
      },
      membership: membership ? {
        role: membership.role,
        status: membership.status,
        company: membership.company
      } : null
    });

  } catch (err: any) {
    console.error('[SITEPOINT] Unhandled error in /api/auth/me:', err);
    return res.status(500).json({ error: 'Internal server error verifying session.' });
  }
});

/**
 * POST /api/auth/resolve-identifier
 * Resolves a login identifier (short handle like 'aksh-boss', 'aksh-pm' or full legacy email)
 * to the corresponding Supabase Auth email address.
 */
authRouter.post('/auth/resolve-identifier', async (req: Request, res: Response) => {
  try {
    const { identifier } = req.body;
    if (!identifier || typeof identifier !== 'string') {
      return res.status(400).json({ error: 'Login identifier is required.' });
    }

    const cleanInput = identifier.trim().toLowerCase();

    if (!isServerSupabaseConfigured) {
      return res.status(200).json({ email: cleanInput, identifier: cleanInput });
    }

    const serverSupabase = getServerSupabaseClient();
    if (!serverSupabase) {
      return res.status(200).json({ email: cleanInput, identifier: cleanInput });
    }

    // 1. Direct match on user_profiles.login_identifier
    const { data: directProfile } = await serverSupabase
      .from('user_profiles')
      .select('id, login_identifier')
      .eq('login_identifier', cleanInput)
      .maybeSingle();

    if (directProfile) {
      const { data: authUser } = await serverSupabase.auth.admin.getUserById(directProfile.id);
      if (authUser?.user?.email) {
        return res.status(200).json({
          email: authUser.user.email,
          loginIdentifier: directProfile.login_identifier
        });
      }
    }

    // 2. Prefix-only match for legacy accounts (e.g. user enters 'aksh-boss' for 'aksh-boss@company.sitepoint.internal')
    if (!cleanInput.includes('@')) {
      const { data: matchedProfiles } = await serverSupabase
        .from('user_profiles')
        .select('id, login_identifier')
        .like('login_identifier', `${cleanInput}@%`);

      if (matchedProfiles && matchedProfiles.length === 1) {
        const { data: authUser } = await serverSupabase.auth.admin.getUserById(matchedProfiles[0].id);
        if (authUser?.user?.email) {
          return res.status(200).json({
            email: authUser.user.email,
            loginIdentifier: matchedProfiles[0].login_identifier
          });
        }
      } else if (matchedProfiles && matchedProfiles.length > 1) {
        return res.status(400).json({
          error: `Multiple accounts found matching '${cleanInput}'. Please enter your full company-scoped identifier.`
        });
      }
    }

    // 3. Fallback: return input as-is for standard email / test users
    return res.status(200).json({ email: cleanInput, identifier: cleanInput });
  } catch (err: any) {
    console.error('[SITEPOINT] Error in /api/auth/resolve-identifier:', err);
    return res.status(200).json({ email: req.body?.identifier?.trim()?.toLowerCase() || '' });
  }
});
