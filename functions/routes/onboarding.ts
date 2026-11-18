/**
 * SITEPOINT 2.0 — Public Company Access Request & Token Onboarding Routes (Hono)
 * Implements Steps A and D of Approval-Based Company Onboarding.
 */

import { Hono } from 'hono';
import { AppEnv } from '../lib/types.ts';
import { getServerSupabaseClient, getSupabaseCredentials } from '../lib/supabase.ts';
import { generateSecureRecoveryCode, sha256Hex } from './auth.ts';
import { checkRateLimitAsync, getClientIp, ONBOARDING_RATE_LIMITS } from '../lib/rate-limit.ts';

export const onboardingRoute = new Hono<AppEnv>();

const RESERVED_SLUGS = new Set([
  'admin',
  'administrator',
  'api',
  'app',
  'auth',
  'billing',
  'dashboard',
  'help',
  'internal',
  'login',
  'onboarding',
  'root',
  'sitepoint',
  'support',
  'system',
  'www',
]);

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function normalizeSlug(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '');
}

function normalizeEmail(input: string): string {
  return input.toLowerCase().trim();
}

function sanitizeIpForPostgres(ip: string | null | undefined): string | null {
  if (!ip || ip === 'unknown') return null;
  const trimmed = ip.trim();
  if (/^[0-9a-fA-F:.]+$/.test(trimmed)) return trimmed;
  return null;
}

/**
 * POST /api/onboarding/requests
 * Step A: Anyone can request access. Creates NO user, NO company, NO membership.
 */
onboardingRoute.post('/onboarding/requests', async (c) => {
  try {
    const clientIp = getClientIp(c.req.raw.headers);
    const rate = await checkRateLimitAsync('onboarding:request', clientIp, ONBOARDING_RATE_LIMITS.REQUEST_SUBMISSION, c.env);
    if (!rate.allowed) {
      c.header('Retry-After', String(rate.retryAfterSeconds));
      return c.json({
        error: 'Too many company access requests submitted. Please try again later.',
        code: 'RATE_LIMITED',
      }, 429);
    }

    const body = await c.req.json().catch(() => ({}));
    const {
      companyName,
      requestedSlug,
      companySlug,
      bossFullName,
      businessEmail,
      phoneNumber,
      notes,
    } = body;

    if (!companyName || typeof companyName !== 'string' || companyName.trim().length < 2 || companyName.trim().length > 120) {
      return c.json({ error: 'Company name must be between 2 and 120 characters.' }, 400);
    }

    const rawSlugInput = typeof requestedSlug === 'string' && requestedSlug.trim()
      ? requestedSlug
      : (typeof companySlug === 'string' && companySlug.trim() ? companySlug : companyName);

    const cleanSlug = normalizeSlug(rawSlugInput);
    if (!cleanSlug || cleanSlug.length < 2 || cleanSlug.length > 64 || !/^[a-z0-9-]+$/.test(cleanSlug)) {
      return c.json({
        error: 'Requested company slug must be 2 to 64 characters using lowercase letters, numbers, and hyphens.',
      }, 400);
    }

    if (RESERVED_SLUGS.has(cleanSlug)) {
      return c.json({
        error: 'This organization slug is reserved. Please choose a different slug.',
      }, 400);
    }

    if (!bossFullName || typeof bossFullName !== 'string' || bossFullName.trim().length < 2 || bossFullName.trim().length > 120) {
      return c.json({ error: 'Boss full name must be between 2 and 120 characters.' }, 400);
    }

    if (!businessEmail || typeof businessEmail !== 'string') {
      return c.json({ error: 'A valid business email address is required.' }, 400);
    }

    const cleanEmail = normalizeEmail(businessEmail);
    if (!EMAIL_REGEX.test(cleanEmail) || cleanEmail.length > 254) {
      return c.json({ error: 'Please provide a valid business email address.' }, 400);
    }

    if (cleanEmail.endsWith('.sitepoint.internal')) {
      return c.json({ error: 'Please provide a real business email address.' }, 400);
    }

    const cleanPhone = typeof phoneNumber === 'string' && phoneNumber.trim()
      ? phoneNumber.trim().slice(0, 40)
      : null;

    const cleanNotes = typeof notes === 'string' && notes.trim()
      ? notes.trim().slice(0, 2000)
      : null;

    const { isConfigured } = getSupabaseCredentials(c.env);
    if (!isConfigured) {
      return c.json({ error: 'Onboarding service configuration is missing.' }, 503);
    }

    const serverSupabase = getServerSupabaseClient(c.env);
    if (!serverSupabase) {
      return c.json({ error: 'Failed to initialize backend service.' }, 503);
    }

    // 1. Check duplicate slug across active companies and open requests without leaking tenant internals
    const [{ data: existingCompany }, { data: existingSlugReq }] = await Promise.all([
      serverSupabase.from('companies').select('id').eq('slug', cleanSlug).maybeSingle(),
      serverSupabase
        .from('company_onboarding_requests')
        .select('id')
        .eq('requested_slug', cleanSlug)
        .in('status', ['pending', 'approved'])
        .maybeSingle(),
    ]);

    if (existingCompany || existingSlugReq) {
      return c.json({
        error: 'This organization slug is unavailable. Please choose a different slug.',
        code: 'SLUG_UNAVAILABLE',
      }, 409);
    }

    // 2. Email non-enumeration check:
    // If businessEmail already belongs to a live user profile, active Super Admin, or open request,
    // return an identical generic 202 acknowledgement without inserting a duplicate row.
    const [{ data: existingProfile }, { data: existingAdmin }, { data: existingEmailReq }] = await Promise.all([
      serverSupabase.from('user_profiles').select('id').eq('login_identifier', cleanEmail).maybeSingle(),
      serverSupabase.from('sitepoint_admins').select('user_id').eq('email', cleanEmail).maybeSingle(),
      serverSupabase
        .from('company_onboarding_requests')
        .select('id')
        .eq('business_email', cleanEmail)
        .in('status', ['pending', 'approved'])
        .maybeSingle(),
    ]);

    const submittedIp = sanitizeIpForPostgres(clientIp);
    const userAgent = c.req.header('user-agent') || null;

    if (existingProfile || existingAdmin || existingEmailReq) {
      await serverSupabase.from('platform_audit_logs').insert({
        actor_user_id: null,
        action: 'ONBOARDING_REQUEST_SUPPRESSED',
        target_type: 'company_onboarding_request',
        target_id: existingEmailReq?.id || null,
        metadata: {
          reason: existingAdmin
            ? 'super_admin_email_in_use'
            : existingProfile
              ? 'email_in_use'
              : 'open_request_exists',
          requested_slug: cleanSlug,
        },
        ip_address: submittedIp,
        user_agent: userAgent,
      });

      return c.json({
        success: true,
        message: 'Your company access request has been received and is pending SITEPOINT administrator review.',
      }, 202);
    }

    // 3. Insert pending request only (DO NOT create Auth user, company, membership, or recovery code)
    const { data: insertedRequest, error: insertError } = await serverSupabase
      .from('company_onboarding_requests')
      .insert({
        company_name: companyName.trim(),
        requested_slug: cleanSlug,
        boss_full_name: bossFullName.trim(),
        business_email: cleanEmail,
        phone_number: cleanPhone,
        notes: cleanNotes,
        status: 'pending',
        submitted_ip: submittedIp,
        submitted_user_agent: userAgent,
      })
      .select('id, status')
      .single();

    if (insertError || !insertedRequest) {
      if (insertError?.code === '23505') {
        if (insertError.message?.includes('slug')) {
          return c.json({
            error: 'This organization slug is unavailable. Please choose a different slug.',
            code: 'SLUG_UNAVAILABLE',
          }, 409);
        }
        return c.json({
          success: true,
          message: 'Your company access request has been received and is pending SITEPOINT administrator review.',
        }, 202);
      }
      return c.json({
        error: 'Unable to submit company access request at this time.',
      }, 500);
    }

    await serverSupabase.from('platform_audit_logs').insert({
      actor_user_id: null,
      action: 'ONBOARDING_REQUEST_SUBMITTED',
      target_type: 'company_onboarding_request',
      target_id: insertedRequest.id,
      metadata: {
        company_name: companyName.trim(),
        requested_slug: cleanSlug,
      },
      ip_address: submittedIp,
      user_agent: userAgent,
    });

    return c.json({
      success: true,
      message: 'Your company access request has been received and is pending SITEPOINT administrator review.',
    }, 202);
  } catch (err: any) {
    console.error('[SITEPOINT] Error submitting onboarding request:', err?.message || err);
    return c.json({ error: 'Internal server error processing onboarding request.' }, 500);
  }
});

async function handleValidateOnboardingToken(c: any, rawToken: string | undefined) {
  const clientIp = getClientIp(c.req.raw.headers);
  const rate = await checkRateLimitAsync('onboarding:validate', clientIp, ONBOARDING_RATE_LIMITS.TOKEN_VALIDATION, c.env);
  if (!rate.allowed) {
    c.header('Retry-After', String(rate.retryAfterSeconds));
    return c.json({
      valid: false,
      reason: 'RATE_LIMITED',
      error: 'Too many validation attempts. Please wait and try again.',
    }, 429);
  }

  if (!rawToken || typeof rawToken !== 'string' || rawToken.trim().length < 24) {
    return c.json({
      valid: false,
      reason: 'NOT_FOUND',
      error: 'Invalid or missing onboarding token.',
    }, 400);
  }

  const serverSupabase = getServerSupabaseClient(c.env);
  if (!serverSupabase) {
    return c.json({ valid: false, error: 'Onboarding service unavailable.' }, 503);
  }

  const tokenHash = await sha256Hex(rawToken.trim());

  const { data: tokenRow, error: tokenErr } = await serverSupabase
    .from('company_onboarding_tokens')
    .select('id, request_id, bound_email, status, expires_at')
    .eq('token_hash', tokenHash)
    .maybeSingle();

  if (tokenErr || !tokenRow) {
    return c.json({
      valid: false,
      reason: 'NOT_FOUND',
      error: 'This onboarding link is invalid or could not be found.',
    }, 404);
  }

  if (tokenRow.status === 'revoked') {
    return c.json({
      valid: false,
      reason: 'REVOKED',
      error: 'This onboarding link has been revoked or replaced by a newer link.',
    }, 400);
  }

  if (tokenRow.status === 'accepted') {
    return c.json({
      valid: false,
      reason: 'ALREADY_USED',
      error: 'This single-use onboarding link has already been redeemed.',
    }, 400);
  }

  if (tokenRow.status === 'expired' || new Date(tokenRow.expires_at) <= new Date()) {
    return c.json({
      valid: false,
      reason: 'EXPIRED',
      error: 'This onboarding link has expired (72-hour validity). Please ask a SITEPOINT administrator to generate a new link.',
    }, 400);
  }

  const { data: reqRow, error: reqErr } = await serverSupabase
    .from('company_onboarding_requests')
    .select('id, company_name, requested_slug, boss_full_name, business_email, phone_number, status')
    .eq('id', tokenRow.request_id)
    .maybeSingle();

  if (reqErr || !reqRow || reqRow.status !== 'approved') {
    return c.json({
      valid: false,
      reason: 'REQUEST_NOT_APPROVED',
      error: 'The associated company onboarding request is not in an approved state.',
    }, 400);
  }

  return c.json({
    valid: true,
    onboarding: {
      companyName: reqRow.company_name,
      companySlug: reqRow.requested_slug,
      bossFullName: reqRow.boss_full_name,
      businessEmail: tokenRow.bound_email,
      phoneNumber: reqRow.phone_number || null,
      expiresAt: tokenRow.expires_at,
    },
  }, 200);
}

onboardingRoute.get('/onboarding/validate', async (c) => {
  return handleValidateOnboardingToken(c, c.req.query('token'));
});

onboardingRoute.post('/onboarding/validate', async (c) => {
  const body = await c.req.json().catch(() => ({}));
  return handleValidateOnboardingToken(c, body.token);
});

/**
 * POST /api/onboarding/accept
 * Step D: Redeems single-use 72h token bound to exact approved business_email,
 * provisions Auth user + profile + company + Boss membership + hashed recovery code
 * atomically with full compensating Auth-user rollback on any failure.
 */
onboardingRoute.post('/onboarding/accept', async (c) => {
  const correlationId = crypto.randomUUID();
  let createdAuthUserId: string | null = null;
  let serverSupabase: any = null;

  try {
    const clientIp = getClientIp(c.req.raw.headers);
    const rate = await checkRateLimitAsync('onboarding:accept', clientIp, ONBOARDING_RATE_LIMITS.TOKEN_REDEMPTION, c.env);
    if (!rate.allowed) {
      c.header('Retry-After', String(rate.retryAfterSeconds));
      return c.json({
        error: 'Too many onboarding attempts. Please try again later.',
        code: 'RATE_LIMITED',
        correlationId,
      }, 429);
    }

    const body = await c.req.json().catch(() => ({}));
    const { token, businessEmail, fullName, phoneNumber, password } = body;

    if (!token || typeof token !== 'string' || token.trim().length < 24) {
      return c.json({ error: 'A valid onboarding token is required.', correlationId }, 400);
    }

    if (!businessEmail || typeof businessEmail !== 'string' || !EMAIL_REGEX.test(normalizeEmail(businessEmail))) {
      return c.json({ error: 'A valid business email address is required.', correlationId }, 400);
    }

    if (!fullName || typeof fullName !== 'string' || fullName.trim().length < 2 || fullName.trim().length > 120) {
      return c.json({ error: 'Full name must be between 2 and 120 characters.', correlationId }, 400);
    }

    if (!password || typeof password !== 'string' || password.length < 8) {
      return c.json({ error: 'Password must be at least 8 characters long.', correlationId }, 400);
    }

    const cleanEmail = normalizeEmail(businessEmail);

    const { isConfigured } = getSupabaseCredentials(c.env);
    if (!isConfigured) {
      return c.json({ error: 'Onboarding service configuration is missing.', correlationId }, 503);
    }

    serverSupabase = getServerSupabaseClient(c.env);
    if (!serverSupabase) {
      return c.json({ error: 'Failed to initialize backend service.', correlationId }, 503);
    }

    const tokenHash = await sha256Hex(token.trim());

    // Pre-flight verification before creating an Auth user
    const { data: tokenRow, error: tokenErr } = await serverSupabase
      .from('company_onboarding_tokens')
      .select('id, request_id, bound_email, status, expires_at')
      .eq('token_hash', tokenHash)
      .maybeSingle();

    if (tokenErr || !tokenRow) {
      return c.json({ error: 'Invalid onboarding token.', code: 'TOKEN_NOT_FOUND', correlationId }, 404);
    }

    if (tokenRow.status === 'revoked') {
      return c.json({ error: 'This onboarding link has been revoked or superseded.', code: 'TOKEN_REVOKED', correlationId }, 400);
    }

    if (tokenRow.status === 'accepted') {
      return c.json({ error: 'This onboarding link has already been used.', code: 'TOKEN_ALREADY_USED', correlationId }, 400);
    }

    if (tokenRow.status === 'expired' || new Date(tokenRow.expires_at) <= new Date()) {
      return c.json({ error: 'This onboarding link has expired.', code: 'TOKEN_EXPIRED', correlationId }, 400);
    }

    if (tokenRow.bound_email !== cleanEmail) {
      return c.json({
        error: 'Business email does not match the approved onboarding invitation.',
        code: 'EMAIL_MISMATCH',
        correlationId,
      }, 403);
    }

    const { data: reqRow } = await serverSupabase
      .from('company_onboarding_requests')
      .select('id, company_name, requested_slug, business_email, status')
      .eq('id', tokenRow.request_id)
      .maybeSingle();

    if (!reqRow || reqRow.status !== 'approved') {
      return c.json({ error: 'Onboarding request is not approved.', code: 'REQUEST_NOT_APPROVED', correlationId }, 400);
    }

    if (reqRow.business_email !== cleanEmail) {
      return c.json({
        error: 'Business email does not match the approved onboarding request.',
        code: 'EMAIL_MISMATCH',
        correlationId,
      }, 403);
    }

    // Generate Boss emergency recovery code & SHA-256 hash BEFORE DB commit
    const rawRecoveryCode = generateSecureRecoveryCode();
    const recoveryCodeHash = await sha256Hex(rawRecoveryCode);

    // Provision Supabase Auth User with verified email bound to token.bound_email
    const { data: authData, error: authError } = await serverSupabase.auth.admin.createUser({
      email: cleanEmail,
      password,
      email_confirm: true,
      user_metadata: {
        full_name: fullName.trim(),
      },
    });

    if (authError || !authData?.user) {
      return c.json({
        error: authError?.message || 'Unable to create Boss authentication account.',
        code: 'AUTH_CREATION_FAILED',
        correlationId,
      }, 400);
    }

    createdAuthUserId = authData.user.id;
    const submittedIp = sanitizeIpForPostgres(clientIp);
    const userAgent = c.req.header('user-agent') || null;

    // Atomically lock token, validate expiry/unused/email binding, create profile + company + boss recovery + audit logs
    const { data: rpcResult, error: rpcError } = await serverSupabase.rpc('accept_company_onboarding_atomic', {
      p_token_hash: tokenHash,
      p_user_id: createdAuthUserId,
      p_email: cleanEmail,
      p_full_name: fullName.trim(),
      p_recovery_code_hash: recoveryCodeHash,
      p_phone_number: typeof phoneNumber === 'string' && phoneNumber.trim() ? phoneNumber.trim() : null,
      p_ip: submittedIp,
      p_user_agent: userAgent,
    });

    if (rpcError || !rpcResult?.success) {
      // Compensating rollback: purge the Auth user created during this attempt
      let rollbackClean = true;
      try {
        const { error: delErr } = await serverSupabase.auth.admin.deleteUser(createdAuthUserId);
        if (delErr) rollbackClean = false;
      } catch {
        rollbackClean = false;
      }

      const code = rpcResult?.code || 'ONBOARDING_FAILED';
      const statusCode =
        code === 'EMAIL_MISMATCH' ? 403 :
        code === 'COMPANY_SLUG_EXISTS' || code === 'USER_ALREADY_EXISTS' ? 409 :
        code === 'TOKEN_ALREADY_USED' || code === 'TOKEN_EXPIRED' || code === 'TOKEN_REVOKED' || code === 'REQUEST_NOT_APPROVED' ? 400 :
        code === 'TOKEN_NOT_FOUND' ? 404 : 500;

      return c.json({
        error: rpcError?.message || rpcResult?.error || 'Failed to complete company onboarding.',
        code,
        rolledBack: rollbackClean,
        correlationId,
      }, statusCode);
    }

    return c.json({
      success: true,
      message: 'Company and Boss account provisioned successfully.',
      correlationId,
      user: {
        id: createdAuthUserId,
        loginIdentifier: cleanEmail,
        email: cleanEmail,
        fullName: fullName.trim(),
      },
      company: rpcResult.company,
      recoveryCode: rawRecoveryCode,
    }, 201);
  } catch (err: any) {
    console.error(`[SITEPOINT] Unhandled onboarding error (CorrelationId=${correlationId}):`, err?.message || err);

    if (serverSupabase && createdAuthUserId) {
      try {
        await serverSupabase.auth.admin.deleteUser(createdAuthUserId);
      } catch (rollbackErr) {
        console.error(`[SITEPOINT] Auth user rollback failed (CorrelationId=${correlationId}):`, rollbackErr);
      }
    }

    return c.json({
      error: 'Internal server error completing company onboarding.',
      correlationId,
    }, 500);
  }
});
