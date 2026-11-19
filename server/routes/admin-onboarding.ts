/**
 * SITEPOINT 2.0 — Super Admin Company Onboarding Review Routes (Express Dev Parity)
 */

import { Router, Request, Response } from 'express';
import crypto from 'crypto';
import { verifySuperAdmin } from '../lib/auth-middleware.ts';
import { getExpressClientIp } from '../lib/rate-limit.ts';
import { AppBaseUrlError, buildTokenLink, resolveValidatedAppBaseUrl } from '../lib/url.ts';

const TOKEN_VALIDITY_HOURS = 72;
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isValidUuid(val: string | undefined): val is string {
  return Boolean(val && UUID_REGEX.test(val.trim()));
}

function sha256Hex(message: string): string {
  return crypto.createHash('sha256').update(message).digest('hex');
}

function sanitizeIpForPostgres(ip: string | null | undefined): string | null {
  if (!ip || ip === 'unknown') return null;
  const trimmed = ip.trim();
  if (/^[0-9a-fA-F:.]+$/.test(trimmed)) return trimmed;
  return null;
}

function formatRequestRow(row: any, tokens: any[] = []) {
  const sortedTokens = [...tokens].sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  );
  const latestToken = sortedTokens[0] || null;
  const now = new Date();
  const isTokenExpired = latestToken
    ? latestToken.status === 'pending' && new Date(latestToken.expires_at) <= now
    : false;

  return {
    id: row.id,
    companyName: row.company_name,
    requestedSlug: row.requested_slug,
    bossFullName: row.boss_full_name,
    businessEmail: row.business_email,
    phoneNumber: row.phone_number || null,
    notes: row.notes || null,
    status: row.status,
    reviewedBy: row.reviewed_by || null,
    reviewedAt: row.reviewed_at || null,
    rejectionReason: row.rejection_reason || null,
    approvedCompanyId: row.approved_company_id || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    latestToken: latestToken
      ? {
          id: latestToken.id,
          status: isTokenExpired ? 'expired' : latestToken.status,
          expiresAt: latestToken.expires_at,
          usedAt: latestToken.used_at || null,
          revokedAt: latestToken.revoked_at || null,
          createdAt: latestToken.created_at,
        }
      : null,
  };
}

export function createAdminOnboardingRouter(clientProvider?: () => any): Router {
  const router = Router();

  const authAdmin = (req: Request) => verifySuperAdmin(req, clientProvider ? clientProvider() : undefined);

  router.get('/admin/onboarding/requests', async (req: Request, res: Response) => {
    try {
      const auth = await authAdmin(req);
      if (!auth.success) {
        return res.status(auth.status).json({ error: auth.error });
      }

      const { serverSupabase } = auth;
      const statusFilter = String(req.query.status || 'all').toLowerCase();

      const { data: allRequests, error: reqError } = await serverSupabase
        .from('company_onboarding_requests')
        .select('*')
        .order('created_at', { ascending: false });

      if (reqError) {
        return res.status(500).json({ error: `Failed to fetch onboarding requests: ${reqError.message}` });
      }

      const requestRows = allRequests || [];
      const requestIds = requestRows.map((r: any) => r.id);

      const tokensByRequest = new Map<string, any[]>();
      if (requestIds.length > 0) {
        const { data: tokens } = await serverSupabase
          .from('company_onboarding_tokens')
          .select('id, request_id, status, expires_at, used_at, revoked_at, created_at')
          .in('request_id', requestIds)
          .order('created_at', { ascending: false });

        for (const tok of tokens || []) {
          const list = tokensByRequest.get(tok.request_id) || [];
          list.push(tok);
          tokensByRequest.set(tok.request_id, list);
        }
      }

      const counts = {
        all: requestRows.length,
        pending: 0,
        approved: 0,
        rejected: 0,
        completed: 0,
      };

      for (const r of requestRows) {
        if (r.status === 'pending') counts.pending += 1;
        else if (r.status === 'approved') counts.approved += 1;
        else if (r.status === 'rejected') counts.rejected += 1;
        else if (r.status === 'completed') counts.completed += 1;
      }

      const validStatuses = new Set(['pending', 'approved', 'rejected', 'completed']);
      const filtered = validStatuses.has(statusFilter)
        ? requestRows.filter((r: any) => r.status === statusFilter)
        : requestRows;

      return res.status(200).json({
        success: true,
        counts,
        requests: filtered.map((r: any) => formatRequestRow(r, tokensByRequest.get(r.id) || [])),
      });
    } catch (err: any) {
      console.error('[SITEPOINT] Error listing admin onboarding requests:', err);
      return res.status(500).json({ error: 'Internal server error fetching onboarding requests.' });
    }
  });

  router.get('/admin/onboarding/requests/:id', async (req: Request, res: Response) => {
    try {
      const auth = await authAdmin(req);
      if (!auth.success) {
        return res.status(auth.status).json({ error: auth.error });
      }

      const { serverSupabase } = auth;
      const requestId = req.params.id;
      if (!isValidUuid(requestId)) {
        return res.status(400).json({ error: 'Invalid onboarding request ID format.', code: 'INVALID_REQUEST_ID' });
      }

      const { data: reqRow, error: reqError } = await serverSupabase
        .from('company_onboarding_requests')
        .select('*')
        .eq('id', requestId)
        .maybeSingle();

      if (reqError || !reqRow) {
        return res.status(404).json({ error: 'Onboarding request not found.' });
      }

      const [{ data: tokens }, { data: auditLogs }] = await Promise.all([
        serverSupabase
          .from('company_onboarding_tokens')
          .select('id, request_id, bound_email, status, issued_by, expires_at, used_at, revoked_at, created_at')
          .eq('request_id', requestId)
          .order('created_at', { ascending: false }),
        serverSupabase
          .from('platform_audit_logs')
          .select('id, actor_user_id, action, target_type, target_id, metadata, created_at')
          .eq('target_id', requestId)
          .order('created_at', { ascending: false }),
      ]);

      return res.status(200).json({
        success: true,
        request: formatRequestRow(reqRow, tokens || []),
        tokens: (tokens || []).map((t: any) => ({
          id: t.id,
          boundEmail: t.bound_email,
          status: t.status === 'pending' && new Date(t.expires_at) <= new Date() ? 'expired' : t.status,
          expiresAt: t.expires_at,
          usedAt: t.used_at || null,
          revokedAt: t.revoked_at || null,
          createdAt: t.created_at,
        })),
        auditLogs: (auditLogs || []).map((log: any) => ({
          id: log.id,
          actorUserId: log.actor_user_id,
          action: log.action,
          metadata: log.metadata,
          createdAt: log.created_at,
        })),
      });
    } catch (err: any) {
      console.error('[SITEPOINT] Error fetching onboarding request details:', err);
      return res.status(500).json({ error: 'Internal server error fetching request details.' });
    }
  });

  async function handleApproveOrRegenerate(req: Request, res: Response, isRegeneration: boolean) {
    const auth = await authAdmin(req);
    if (!auth.success) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const { user, adminRecord, serverSupabase } = auth;
    if (!user?.id || user.id !== adminRecord.user_id) {
      return res.status(403).json({ error: 'Forbidden. Super Admin identity mismatch.', code: 'UNAUTHORIZED_ADMIN' });
    }
    const requestId = req.params.id;
    if (!isValidUuid(requestId)) {
      return res.status(400).json({ error: 'Invalid onboarding request ID format.', code: 'INVALID_REQUEST_ID' });
    }

    let baseOrigin: string;
    try {
      baseOrigin = resolveValidatedAppBaseUrl();
    } catch (urlErr: any) {
      return res.status(503).json({
        error: urlErr instanceof AppBaseUrlError ? urlErr.message : 'Invalid application base URL configuration.',
        code: 'APP_BASE_URL_INVALID',
      });
    }

    const { data: targetReq } = await serverSupabase
      .from('company_onboarding_requests')
      .select('id, business_email')
      .eq('id', requestId)
      .maybeSingle();

    if (!targetReq) {
      return res.status(404).json({ error: 'Onboarding request not found.', code: 'REQUEST_NOT_FOUND' });
    }

    const { data: conflictingAdmin } = await serverSupabase
      .from('sitepoint_admins')
      .select('user_id')
      .eq('email', String(targetReq.business_email || '').toLowerCase().trim())
      .maybeSingle();

    if (conflictingAdmin) {
      return res.status(409).json({
        error: 'An account or administrator email using this business email already exists.',
        code: 'BOSS_EMAIL_CONFLICT',
      });
    }

    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = sha256Hex(rawToken);
    const expiresAt = new Date(Date.now() + TOKEN_VALIDITY_HOURS * 60 * 60 * 1000).toISOString();
    const ipAddress = sanitizeIpForPostgres(getExpressClientIp(req));
    const userAgent = req.headers['user-agent'] || null;

    const { data: rpcResult, error: rpcError } = await serverSupabase.rpc('approve_company_request_atomic', {
      p_request_id: requestId,
      p_admin_user_id: user.id,
      p_token_hash: tokenHash,
      p_expires_at: expiresAt,
      p_is_regeneration: isRegeneration,
      p_ip: ipAddress,
      p_user_agent: userAgent,
    });

    if (rpcError) {
      return res.status(500).json({ error: `Failed to process onboarding approval: ${rpcError.message}` });
    }

    if (!rpcResult?.success) {
      const code = rpcResult?.code || 'APPROVAL_FAILED';
      const statusCode =
        code === 'UNAUTHORIZED_ADMIN' ? 403 :
        code === 'REQUEST_NOT_FOUND' ? 404 :
        code === 'INVALID_ARGUMENTS' ? 400 : 409;

      return res.status(statusCode).json({
        error: rpcResult?.error || 'Could not approve onboarding request.',
        code,
      });
    }

    const onboardingUrl = buildTokenLink(baseOrigin, 'onboarding_token', rawToken);
    const formattedRequest = formatRequestRow(rpcResult.request, rpcResult.token ? [rpcResult.token] : []);

    return res.status(200).json({
      success: true,
      message: isRegeneration
        ? 'A new 72-hour single-use onboarding link has been generated and all previous unused links were invalidated. Copy and share this link directly with the approved contact.'
        : 'Company onboarding request approved. Copy and deliver this single-use 72-hour onboarding link directly to the approved contact.',
      request: formattedRequest,
      onboardingUrl,
      expiresAt,
      tokenId: rpcResult.token?.id || null,
      invalidatedPriorTokens: rpcResult.invalidatedPriorTokens || 0,
      emailSent: false,
      deliveryMode: 'manual_copy',
    });
  }

  router.post('/admin/onboarding/requests/:id/approve', async (req: Request, res: Response) => {
    try {
      return await handleApproveOrRegenerate(req, res, false);
    } catch (err: any) {
      console.error('[SITEPOINT] Error approving onboarding request:', err);
      return res.status(500).json({ error: 'Internal server error approving request.' });
    }
  });

  router.post('/admin/onboarding/requests/:id/regenerate-link', async (req: Request, res: Response) => {
    try {
      return await handleApproveOrRegenerate(req, res, true);
    } catch (err: any) {
      console.error('[SITEPOINT] Error regenerating onboarding link:', err);
      return res.status(500).json({ error: 'Internal server error regenerating onboarding link.' });
    }
  });

  router.post('/admin/onboarding/requests/:id/reject', async (req: Request, res: Response) => {
    try {
      const auth = await authAdmin(req);
      if (!auth.success) {
        return res.status(auth.status).json({ error: auth.error });
      }

      const { user, adminRecord, serverSupabase } = auth;
      if (!user?.id || user.id !== adminRecord.user_id) {
        return res.status(403).json({ error: 'Forbidden. Super Admin identity mismatch.', code: 'UNAUTHORIZED_ADMIN' });
      }
      const requestId = req.params.id;
      if (!isValidUuid(requestId)) {
        return res.status(400).json({ error: 'Invalid onboarding request ID format.', code: 'INVALID_REQUEST_ID' });
      }
      const rejectionReason = typeof req.body?.rejectionReason === 'string' ? req.body.rejectionReason.trim() : '';

      if (rejectionReason.length < 3 || rejectionReason.length > 1000) {
        return res.status(400).json({ error: 'A rejection reason (3 to 1000 characters) is required.' });
      }

      const ipAddress = sanitizeIpForPostgres(getExpressClientIp(req));
      const userAgent = req.headers['user-agent'] || null;

      const { data: rpcResult, error: rpcError } = await serverSupabase.rpc('reject_company_request_atomic', {
        p_request_id: requestId,
        p_admin_user_id: user.id,
        p_rejection_reason: rejectionReason,
        p_ip: ipAddress,
        p_user_agent: userAgent,
      });

      if (rpcError) {
        return res.status(500).json({ error: `Failed to reject request: ${rpcError.message}` });
      }

      if (!rpcResult?.success) {
        const code = rpcResult?.code || 'REJECTION_FAILED';
        const statusCode =
          code === 'UNAUTHORIZED_ADMIN' ? 403 :
          code === 'REQUEST_NOT_FOUND' ? 404 :
          code === 'INVALID_REASON' || code === 'INVALID_ARGUMENTS' ? 400 : 409;

        return res.status(statusCode).json({
          error: rpcResult?.error || 'Could not reject onboarding request.',
          code,
        });
      }

      return res.status(200).json({
        success: true,
        message: 'Company onboarding request rejected.',
        request: formatRequestRow(rpcResult.request),
      });
    } catch (err: any) {
      console.error('[SITEPOINT] Error rejecting onboarding request:', err);
      return res.status(500).json({ error: 'Internal server error rejecting request.' });
    }
  });

  return router;
}

export const adminOnboardingRouter = createAdminOnboardingRouter();
