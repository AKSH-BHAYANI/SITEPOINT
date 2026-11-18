/**
 * SITEPOINT 2.0 — Public Company Access Request & Token Onboarding Routes (Express Dev Parity)
 */

import { Router, Request, Response } from 'express';
import crypto from 'crypto';
import { getServerSupabaseClient, isServerSupabaseConfigured } from '../lib/supabase.ts';
import { checkRateLimit, getExpressClientIp, ONBOARDING_RATE_LIMITS } from '../lib/rate-limit.ts';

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

function sha256Hex(message: string): string {
  return crypto.createHash('sha256').update(message).digest('hex');
}

function generateSecureRecoveryCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const randomValues = crypto.randomBytes(24);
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

function sanitizeIpForPostgres(ip: string | null | undefined): string | null {
  if (!ip || ip === 'unknown') return null;
  const trimmed = ip.trim();
  if (/^[0-9a-fA-F:.]+$/.test(trimmed)) return trimmed;
  return null;
}

export function createOnboardingRouter(clientProvider?: () => any): Router {
  const router = Router();

  const resolveSupabase = () => {
    if (clientProvider) return clientProvider();
    if (!isServerSupabaseConfigured) return null;
    return getServerSupabaseClient();
  };

  router.post('/onboarding/requests', async (req: Request, res: Response) => {
    try {
      const clientIp = getExpressClientIp(req);
      const rate = checkRateLimit('onboarding:request', clientIp, ONBOARDING_RATE_LIMITS.REQUEST_SUBMISSION);
      if (!rate.allowed) {
        res.setHeader('Retry-After', String(rate.retryAfterSeconds));
        return res.status(429).json({
          error: 'Too many company access requests submitted. Please try again later.',
          code: 'RATE_LIMITED',
        });
      }

      const {
        companyName,
        requestedSlug,
        companySlug,
        bossFullName,
        businessEmail,
        phoneNumber,
        notes,
      } = req.body || {};

      if (!companyName || typeof companyName !== 'string' || companyName.trim().length < 2 || companyName.trim().length > 120) {
        return res.status(400).json({ error: 'Company name must be between 2 and 120 characters.' });
      }

      const rawSlugInput = typeof requestedSlug === 'string' && requestedSlug.trim()
        ? requestedSlug
        : (typeof companySlug === 'string' && companySlug.trim() ? companySlug : companyName);

      const cleanSlug = normalizeSlug(rawSlugInput);
      if (!cleanSlug || cleanSlug.length < 2 || cleanSlug.length > 64 || !/^[a-z0-9-]+$/.test(cleanSlug)) {
        return res.status(400).json({
          error: 'Requested company slug must be 2 to 64 characters using lowercase letters, numbers, and hyphens.',
        });
      }

      if (RESERVED_SLUGS.has(cleanSlug)) {
        return res.status(400).json({
          error: 'This organization slug is reserved. Please choose a different slug.',
        });
      }

      if (!bossFullName || typeof bossFullName !== 'string' || bossFullName.trim().length < 2 || bossFullName.trim().length > 120) {
        return res.status(400).json({ error: 'Boss full name must be between 2 and 120 characters.' });
      }

      if (!businessEmail || typeof businessEmail !== 'string') {
        return res.status(400).json({ error: 'A valid business email address is required.' });
      }

      const cleanEmail = normalizeEmail(businessEmail);
      if (!EMAIL_REGEX.test(cleanEmail) || cleanEmail.length > 254) {
        return res.status(400).json({ error: 'Please provide a valid business email address.' });
      }

      if (cleanEmail.endsWith('.sitepoint.internal')) {
        return res.status(400).json({ error: 'Please provide a real business email address.' });
      }

      const cleanPhone = typeof phoneNumber === 'string' && phoneNumber.trim()
        ? phoneNumber.trim().slice(0, 40)
        : null;

      const cleanNotes = typeof notes === 'string' && notes.trim()
        ? notes.trim().slice(0, 2000)
        : null;

      const serverSupabase = resolveSupabase();
      if (!serverSupabase) {
        return res.status(503).json({ error: 'Onboarding service configuration is missing.' });
      }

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
        return res.status(409).json({
          error: 'This organization slug is unavailable. Please choose a different slug.',
          code: 'SLUG_UNAVAILABLE',
        });
      }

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
      const userAgent = req.headers['user-agent'] || null;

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

        return res.status(202).json({
          success: true,
          message: 'Your company access request has been received and is pending SITEPOINT administrator review.',
        });
      }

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
            return res.status(409).json({
              error: 'This organization slug is unavailable. Please choose a different slug.',
              code: 'SLUG_UNAVAILABLE',
            });
          }
          return res.status(202).json({
            success: true,
            message: 'Your company access request has been received and is pending SITEPOINT administrator review.',
          });
        }
        return res.status(500).json({ error: 'Unable to submit company access request at this time.' });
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

      return res.status(202).json({
        success: true,
        message: 'Your company access request has been received and is pending SITEPOINT administrator review.',
      });
    } catch (err: any) {
      console.error('[SITEPOINT] Error submitting onboarding request:', err?.message || err);
      return res.status(500).json({ error: 'Internal server error processing onboarding request.' });
    }
  });

  async function handleValidate(req: Request, res: Response, rawToken: unknown) {
    const clientIp = getExpressClientIp(req);
    const rate = checkRateLimit('onboarding:validate', clientIp, ONBOARDING_RATE_LIMITS.TOKEN_VALIDATION);
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSeconds));
      return res.status(429).json({
        valid: false,
        reason: 'RATE_LIMITED',
        error: 'Too many validation attempts. Please wait and try again.',
      });
    }

    if (!rawToken || typeof rawToken !== 'string' || rawToken.trim().length < 24) {
      return res.status(400).json({
        valid: false,
        reason: 'NOT_FOUND',
        error: 'Invalid or missing onboarding token.',
      });
    }

    const serverSupabase = resolveSupabase();
    if (!serverSupabase) {
      return res.status(503).json({ valid: false, error: 'Onboarding service unavailable.' });
    }

    const tokenHash = sha256Hex(rawToken.trim());

    const { data: tokenRow, error: tokenErr } = await serverSupabase
      .from('company_onboarding_tokens')
      .select('id, request_id, bound_email, status, expires_at')
      .eq('token_hash', tokenHash)
      .maybeSingle();

    if (tokenErr || !tokenRow) {
      return res.status(404).json({
        valid: false,
        reason: 'NOT_FOUND',
        error: 'This onboarding link is invalid or could not be found.',
      });
    }

    if (tokenRow.status === 'revoked') {
      return res.status(400).json({
        valid: false,
        reason: 'REVOKED',
        error: 'This onboarding link has been revoked or replaced by a newer link.',
      });
    }

    if (tokenRow.status === 'accepted') {
      return res.status(400).json({
        valid: false,
        reason: 'ALREADY_USED',
        error: 'This single-use onboarding link has already been redeemed.',
      });
    }

    if (tokenRow.status === 'expired' || new Date(tokenRow.expires_at) <= new Date()) {
      return res.status(400).json({
        valid: false,
        reason: 'EXPIRED',
        error: 'This onboarding link has expired (72-hour validity). Please ask a SITEPOINT administrator to generate a new link.',
      });
    }

    const { data: reqRow, error: reqErr } = await serverSupabase
      .from('company_onboarding_requests')
      .select('id, company_name, requested_slug, boss_full_name, business_email, phone_number, status')
      .eq('id', tokenRow.request_id)
      .maybeSingle();

    if (reqErr || !reqRow || reqRow.status !== 'approved') {
      return res.status(400).json({
        valid: false,
        reason: 'REQUEST_NOT_APPROVED',
        error: 'The associated company onboarding request is not in an approved state.',
      });
    }

    return res.status(200).json({
      valid: true,
      onboarding: {
        companyName: reqRow.company_name,
        companySlug: reqRow.requested_slug,
        bossFullName: reqRow.boss_full_name,
        businessEmail: tokenRow.bound_email,
        phoneNumber: reqRow.phone_number || null,
        expiresAt: tokenRow.expires_at,
      },
    });
  }

  router.get('/onboarding/validate', (req: Request, res: Response) => {
    return handleValidate(req, res, req.query.token);
  });

  router.post('/onboarding/validate', (req: Request, res: Response) => {
    return handleValidate(req, res, req.body?.token);
  });

  router.post('/onboarding/accept', async (req: Request, res: Response) => {
    const correlationId = crypto.randomUUID();
    let createdAuthUserId: string | null = null;
    let serverSupabase: any = null;

    try {
      const clientIp = getExpressClientIp(req);
      const rate = checkRateLimit('onboarding:accept', clientIp, ONBOARDING_RATE_LIMITS.TOKEN_REDEMPTION);
      if (!rate.allowed) {
        res.setHeader('Retry-After', String(rate.retryAfterSeconds));
        return res.status(429).json({
          error: 'Too many onboarding attempts. Please try again later.',
          code: 'RATE_LIMITED',
          correlationId,
        });
      }

      const { token, businessEmail, fullName, phoneNumber, password } = req.body || {};

      if (!token || typeof token !== 'string' || token.trim().length < 24) {
        return res.status(400).json({ error: 'A valid onboarding token is required.', correlationId });
      }

      if (!businessEmail || typeof businessEmail !== 'string' || !EMAIL_REGEX.test(normalizeEmail(businessEmail))) {
        return res.status(400).json({ error: 'A valid business email address is required.', correlationId });
      }

      if (!fullName || typeof fullName !== 'string' || fullName.trim().length < 2 || fullName.trim().length > 120) {
        return res.status(400).json({ error: 'Full name must be between 2 and 120 characters.', correlationId });
      }

      if (!password || typeof password !== 'string' || password.length < 8) {
        return res.status(400).json({ error: 'Password must be at least 8 characters long.', correlationId });
      }

      const cleanEmail = normalizeEmail(businessEmail);

      serverSupabase = resolveSupabase();
      if (!serverSupabase) {
        return res.status(503).json({ error: 'Onboarding service configuration is missing.', correlationId });
      }

      const tokenHash = sha256Hex(token.trim());

      const { data: tokenRow, error: tokenErr } = await serverSupabase
        .from('company_onboarding_tokens')
        .select('id, request_id, bound_email, status, expires_at')
        .eq('token_hash', tokenHash)
        .maybeSingle();

      if (tokenErr || !tokenRow) {
        return res.status(404).json({ error: 'Invalid onboarding token.', code: 'TOKEN_NOT_FOUND', correlationId });
      }

      if (tokenRow.status === 'revoked') {
        return res.status(400).json({ error: 'This onboarding link has been revoked or superseded.', code: 'TOKEN_REVOKED', correlationId });
      }

      if (tokenRow.status === 'accepted') {
        return res.status(400).json({ error: 'This onboarding link has already been used.', code: 'TOKEN_ALREADY_USED', correlationId });
      }

      if (tokenRow.status === 'expired' || new Date(tokenRow.expires_at) <= new Date()) {
        return res.status(400).json({ error: 'This onboarding link has expired.', code: 'TOKEN_EXPIRED', correlationId });
      }

      if (tokenRow.bound_email !== cleanEmail) {
        return res.status(403).json({
          error: 'Business email does not match the approved onboarding invitation.',
          code: 'EMAIL_MISMATCH',
          correlationId,
        });
      }

      const { data: reqRow } = await serverSupabase
        .from('company_onboarding_requests')
        .select('id, company_name, requested_slug, business_email, status')
        .eq('id', tokenRow.request_id)
        .maybeSingle();

      if (!reqRow || reqRow.status !== 'approved') {
        return res.status(400).json({ error: 'Onboarding request is not approved.', code: 'REQUEST_NOT_APPROVED', correlationId });
      }

      if (reqRow.business_email !== cleanEmail) {
        return res.status(403).json({
          error: 'Business email does not match the approved onboarding request.',
          code: 'EMAIL_MISMATCH',
          correlationId,
        });
      }

      const rawRecoveryCode = generateSecureRecoveryCode();
      const recoveryCodeHash = sha256Hex(rawRecoveryCode);

      const { data: authData, error: authError } = await serverSupabase.auth.admin.createUser({
        email: cleanEmail,
        password,
        email_confirm: true,
        user_metadata: {
          full_name: fullName.trim(),
        },
      });

      if (authError || !authData?.user) {
        return res.status(400).json({
          error: authError?.message || 'Unable to create Boss authentication account.',
          code: 'AUTH_CREATION_FAILED',
          correlationId,
        });
      }

      createdAuthUserId = authData.user.id;
      const submittedIp = sanitizeIpForPostgres(clientIp);
      const userAgent = req.headers['user-agent'] || null;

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

        return res.status(statusCode).json({
          error: rpcError?.message || rpcResult?.error || 'Failed to complete company onboarding.',
          code,
          rolledBack: rollbackClean,
          correlationId,
        });
      }

      return res.status(201).json({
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
      });
    } catch (err: any) {
      console.error(`[SITEPOINT] Unhandled onboarding error (CorrelationId=${correlationId}):`, err?.message || err);

      if (serverSupabase && createdAuthUserId) {
        try {
          await serverSupabase.auth.admin.deleteUser(createdAuthUserId);
        } catch (rollbackErr) {
          console.error(`[SITEPOINT] Auth user rollback failed (CorrelationId=${correlationId}):`, rollbackErr);
        }
      }

      return res.status(500).json({
        error: 'Internal server error completing company onboarding.',
        correlationId,
      });
    }
  });

  return router;
}

export const onboardingRouter = createOnboardingRouter();
