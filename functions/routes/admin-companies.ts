/**
 * SITEPOINT 2.0 — Super Admin Company Management & Platform Audit Logs Routes (Hono)
 *
 * Compatible with Production Migration 00020 (company_lifecycle_and_super_admin_hardening):
 * - public.company_status enum ('active' | 'suspended' | 'archived')
 * - public.companies lifecycle columns (status, status_reason, status_updated_at,
 *   status_updated_by, archived_at, archived_by, archive_reason)
 * - public.update_company_status_atomic(p_company_id, p_admin_user_id, p_new_status, p_reason, p_ip, p_user_agent)
 * - public.platform_audit_logs
 *
 * Security invariants:
 * 1. Protected exclusively by verifySuperAdmin() (cryptographic JWT + public.sitepoint_admins).
 * 2. Explicitly asserts auth.user.id === auth.adminRecord.user_id before invoking any admin RPC.
 * 3. Never trusts client-supplied p_admin_user_id / adminUserId / actorId.
 * 4. Rate-limited via checkRateLimitAsync (Cloudflare RATE_LIMITER / KV / isolate fallback).
 * 5. Never exposes raw SQL/PostgREST internals or secret credentials.
 */

import { Hono } from 'hono';
import { AppEnv } from '../lib/types.ts';
import { CompanyStatus, verifySuperAdmin } from '../lib/auth-middleware.ts';
import { ADMIN_RATE_LIMITS, checkRateLimitAsync, getClientIp } from '../lib/rate-limit.ts';

export const adminCompaniesRoute = new Hono<AppEnv>();

export type AdminCompanyStatus = CompanyStatus | 'unknown';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VALID_COMPANY_STATUSES = new Set<CompanyStatus>(['active', 'suspended', 'archived']);
const VALID_STATUS_FILTERS = new Set(['all', 'active', 'suspended', 'archived', 'unknown']);

export function normalizeCompanyStatus(rawStatus: unknown): AdminCompanyStatus {
  if (typeof rawStatus === 'string' && VALID_COMPANY_STATUSES.has(rawStatus as CompanyStatus)) {
    return rawStatus as CompanyStatus;
  }
  return 'unknown';
}

function isValidUuid(val: string | undefined): val is string {
  return Boolean(val && UUID_REGEX.test(val.trim()));
}

function sanitizeIpForPostgres(ip: string | null | undefined): string | null {
  if (!ip || ip === 'unknown') return null;
  const trimmed = ip.trim();
  if (/^[0-9a-fA-F:.]+$/.test(trimmed)) return trimmed;
  return null;
}

function parseBoundedInt(raw: string | undefined, defaultVal: number, min: number, max: number): number {
  if (!raw) return defaultVal;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed)) return defaultVal;
  return Math.min(max, Math.max(min, parsed));
}

function buildStatusChangeMessage(auditAction: string | undefined, companyName?: string): string {
  const label = companyName ? `"${companyName}"` : 'Company';
  switch (auditAction) {
    case 'COMPANY_SUSPENDED':
      return `${label} has been suspended. Tenant access is immediately blocked while all records remain preserved.`;
    case 'COMPANY_ARCHIVED':
      return `${label} has been archived. Tenant access is blocked and archive metadata has been recorded.`;
    case 'COMPANY_RESTORED':
      return `${label} has been restored from archive to active status.`;
    case 'COMPANY_REACTIVATED':
      return `${label} has been reactivated and tenant access has been restored.`;
    default:
      return `${label} status has been updated.`;
  }
}

/**
 * GET /api/admin/companies
 * Lists all companies with lifecycle status counts, owner summary, member/site counts,
 * search filtering, status filtering, and pagination.
 */
adminCompaniesRoute.get('/admin/companies', async (c) => {
  try {
    const auth = await verifySuperAdmin(c);
    if (!auth.success) {
      return c.json({ error: auth.error, code: auth.code }, auth.status);
    }

    const clientIp = getClientIp(c.req.raw.headers);
    const rate = await checkRateLimitAsync(
      `admin:companies:list:${auth.user.id}`,
      clientIp,
      ADMIN_RATE_LIMITS.READ,
      c.env
    );
    if (!rate.allowed) {
      c.header('Retry-After', String(rate.retryAfterSeconds));
      return c.json({ error: 'Too many admin requests. Please slow down.', code: 'RATE_LIMITED' }, 429);
    }

    const { serverSupabase } = auth;
    const statusParam = (c.req.query('status') || 'all').trim().toLowerCase();
    if (!VALID_STATUS_FILTERS.has(statusParam)) {
      return c.json({
        error: 'Invalid status filter. Allowed values: all, active, suspended, archived, unknown.',
        code: 'INVALID_STATUS_FILTER',
      }, 400);
    }

    const rawSearch = (c.req.query('search') || '').trim().slice(0, 100);
    const searchLower = rawSearch.toLowerCase();
    const limit = parseBoundedInt(c.req.query('limit'), 50, 1, 100);
    const offset = parseBoundedInt(c.req.query('offset'), 0, 0, 10000);

    const { data: allCompanies, error: compError } = await serverSupabase
      .from('companies')
      .select(
        'id, name, slug, status, status_reason, status_updated_at, status_updated_by, archived_at, archived_by, archive_reason, created_by, created_at, updated_at'
      )
      .order('created_at', { ascending: false });

    if (compError) {
      console.error('[SITEPOINT_ADMIN] Failed to list companies:', compError.message);
      return c.json({ error: 'Failed to load companies.', code: 'COMPANY_LIST_ERROR' }, 500);
    }

    const companyRows = allCompanies || [];
    const companyIds = companyRows.map((row: any) => row.id);

    const counts = {
      all: companyRows.length,
      active: 0,
      suspended: 0,
      archived: 0,
      unknown: 0,
    };

    for (const row of companyRows) {
      const st = normalizeCompanyStatus(row.status);
      if (st === 'active') counts.active += 1;
      else if (st === 'suspended') counts.suspended += 1;
      else if (st === 'archived') counts.archived += 1;
      else counts.unknown += 1;
    }

    // Hydrate members, sites, profiles, and actor admins in batched queries
    const membersByCompany = new Map<string, any[]>();
    const sitesByCompany = new Map<string, { total: number; active: number }>();
    const ownerUserIds = new Set<string>();
    const adminUserIds = new Set<string>();

    for (const row of companyRows) {
      if (row.created_by) ownerUserIds.add(row.created_by);
      if (row.status_updated_by) adminUserIds.add(row.status_updated_by);
      if (row.archived_by) adminUserIds.add(row.archived_by);
    }

    if (companyIds.length > 0) {
      const [{ data: memberRows }, { data: siteRows }] = await Promise.all([
        serverSupabase
          .from('company_members')
          .select('company_id, user_id, role, status')
          .in('company_id', companyIds),
        serverSupabase
          .from('sites')
          .select('company_id, status')
          .in('company_id', companyIds),
      ]);

      for (const m of memberRows || []) {
        const list = membersByCompany.get(m.company_id) || [];
        list.push(m);
        membersByCompany.set(m.company_id, list);
        if (m.role === 'boss' && m.user_id) {
          ownerUserIds.add(m.user_id);
        }
      }

      for (const s of siteRows || []) {
        const current = sitesByCompany.get(s.company_id) || { total: 0, active: 0 };
        current.total += 1;
        if (s.status === 'active') current.active += 1;
        sitesByCompany.set(s.company_id, current);
      }
    }

    const profileMap = new Map<string, { id: string; fullName: string; loginIdentifier: string }>();
    if (ownerUserIds.size > 0) {
      const { data: profiles } = await serverSupabase
        .from('user_profiles')
        .select('id, full_name, login_identifier')
        .in('id', Array.from(ownerUserIds));

      for (const p of profiles || []) {
        profileMap.set(p.id, {
          id: p.id,
          fullName: p.full_name,
          loginIdentifier: p.login_identifier,
        });
      }
    }

    const adminMap = new Map<string, { userId: string; fullName: string; email: string }>();
    if (adminUserIds.size > 0) {
      const { data: admins } = await serverSupabase
        .from('sitepoint_admins')
        .select('user_id, full_name, email')
        .in('user_id', Array.from(adminUserIds));

      for (const a of admins || []) {
        adminMap.set(a.user_id, {
          userId: a.user_id,
          fullName: a.full_name,
          email: a.email,
        });
      }
    }

    const enriched = companyRows.map((row: any) => {
      const members = membersByCompany.get(row.id) || [];
      const activeMembers = members.filter((m) => m.status === 'active');
      const bossMember =
        members.find((m) => m.role === 'boss' && m.status === 'active') ||
        members.find((m) => m.role === 'boss') ||
        null;
      const ownerId = bossMember?.user_id || row.created_by || null;
      const ownerProfile = ownerId ? profileMap.get(ownerId) || null : null;
      const siteCounts = sitesByCompany.get(row.id) || { total: 0, active: 0 };
      const statusUpdatedByAdmin = row.status_updated_by ? adminMap.get(row.status_updated_by) || null : null;
      const archivedByAdmin = row.archived_by ? adminMap.get(row.archived_by) || null : null;

      return {
        id: row.id,
        name: row.name,
        slug: row.slug,
        status: normalizeCompanyStatus(row.status),
        statusReason: row.status_reason ?? null,
        statusUpdatedAt: row.status_updated_at ?? null,
        statusUpdatedBy: row.status_updated_by ?? null,
        statusUpdatedByAdmin,
        archivedAt: row.archived_at ?? null,
        archivedBy: row.archived_by ?? null,
        archivedByAdmin,
        archiveReason: row.archive_reason ?? null,
        createdBy: row.created_by ?? null,
        createdAt: row.created_at,
        updatedAt: row.updated_at ?? row.created_at,
        owner: ownerProfile,
        memberCount: members.length,
        activeMemberCount: activeMembers.length,
        siteCount: siteCounts.total,
        activeSiteCount: siteCounts.active,
      };
    });

    const filtered = enriched.filter((comp: any) => {
      if (statusParam !== 'all' && comp.status !== statusParam) {
        return false;
      }
      if (searchLower) {
        const haystack = [
          comp.name,
          comp.slug,
          comp.owner?.fullName || '',
          comp.owner?.loginIdentifier || '',
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(searchLower)) {
          return false;
        }
      }
      return true;
    });

    const paginated = filtered.slice(offset, offset + limit);

    return c.json({
      success: true,
      counts,
      total: filtered.length,
      limit,
      offset,
      companies: paginated,
    }, 200);
  } catch (err: any) {
    console.error('[SITEPOINT_ADMIN] Unhandled error listing companies:', err);
    return c.json({ error: 'Internal server error fetching companies.' }, 500);
  }
});

/**
 * GET /api/admin/companies/:id
 * Returns full company lifecycle metadata, Boss/owner profile, all associated members,
 * site counts, originating onboarding request (if any), and company-scoped audit history.
 */
adminCompaniesRoute.get('/admin/companies/:id', async (c) => {
  try {
    const auth = await verifySuperAdmin(c);
    if (!auth.success) {
      return c.json({ error: auth.error, code: auth.code }, auth.status);
    }

    const clientIp = getClientIp(c.req.raw.headers);
    const rate = await checkRateLimitAsync(
      `admin:companies:detail:${auth.user.id}`,
      clientIp,
      ADMIN_RATE_LIMITS.READ,
      c.env
    );
    if (!rate.allowed) {
      c.header('Retry-After', String(rate.retryAfterSeconds));
      return c.json({ error: 'Too many admin requests. Please slow down.', code: 'RATE_LIMITED' }, 429);
    }

    const companyId = c.req.param('id');
    if (!isValidUuid(companyId)) {
      return c.json({ error: 'Invalid company ID format.', code: 'INVALID_COMPANY_ID' }, 400);
    }

    const { serverSupabase } = auth;

    const { data: companyRow, error: compError } = await serverSupabase
      .from('companies')
      .select(
        'id, name, slug, status, status_reason, status_updated_at, status_updated_by, archived_at, archived_by, archive_reason, created_by, created_at, updated_at'
      )
      .eq('id', companyId)
      .maybeSingle();

    if (compError) {
      console.error('[SITEPOINT_ADMIN] Failed to fetch company detail:', compError.message);
      return c.json({ error: 'Failed to load company details.', code: 'COMPANY_DETAIL_ERROR' }, 500);
    }

    if (!companyRow) {
      return c.json({ error: 'Company not found.', code: 'COMPANY_NOT_FOUND' }, 404);
    }

    const [{ data: memberRows }, { data: siteRows }, { data: onboardingReq }, { data: auditRows }] =
      await Promise.all([
        serverSupabase
          .from('company_members')
          .select('id, user_id, role, status, created_at, updated_at')
          .eq('company_id', companyId)
          .order('created_at', { ascending: true }),
        serverSupabase
          .from('sites')
          .select('id, name, code, status, created_at')
          .eq('company_id', companyId)
          .order('created_at', { ascending: false }),
        serverSupabase
          .from('company_onboarding_requests')
          .select('id, business_email, boss_full_name, status, reviewed_at, created_at')
          .eq('approved_company_id', companyId)
          .maybeSingle(),
        serverSupabase
          .from('platform_audit_logs')
          .select('id, actor_user_id, action, target_type, target_id, metadata, ip_address, user_agent, created_at')
          .eq('target_type', 'company')
          .eq('target_id', companyId)
          .order('created_at', { ascending: false })
          .limit(100),
      ]);

    const userIds = new Set<string>();
    if (companyRow.created_by) userIds.add(companyRow.created_by);
    for (const m of memberRows || []) {
      if (m.user_id) userIds.add(m.user_id);
    }

    const adminIds = new Set<string>();
    if (companyRow.status_updated_by) adminIds.add(companyRow.status_updated_by);
    if (companyRow.archived_by) adminIds.add(companyRow.archived_by);
    for (const log of auditRows || []) {
      if (log.actor_user_id) adminIds.add(log.actor_user_id);
    }

    const profileMap = new Map<string, { id: string; fullName: string; loginIdentifier: string; phoneNumber: string | null }>();
    if (userIds.size > 0) {
      const { data: profiles } = await serverSupabase
        .from('user_profiles')
        .select('id, full_name, login_identifier, phone_number')
        .in('id', Array.from(userIds));

      for (const p of profiles || []) {
        profileMap.set(p.id, {
          id: p.id,
          fullName: p.full_name,
          loginIdentifier: p.login_identifier,
          phoneNumber: p.phone_number ?? null,
        });
      }
    }

    const adminMap = new Map<string, { userId: string; fullName: string; email: string }>();
    if (adminIds.size > 0) {
      const { data: admins } = await serverSupabase
        .from('sitepoint_admins')
        .select('user_id, full_name, email')
        .in('user_id', Array.from(adminIds));

      for (const a of admins || []) {
        adminMap.set(a.user_id, {
          userId: a.user_id,
          fullName: a.full_name,
          email: a.email,
        });
      }
    }

    const members = (memberRows || []).map((m: any) => {
      const prof = profileMap.get(m.user_id);
      return {
        id: m.id,
        userId: m.user_id,
        role: m.role,
        status: m.status,
        fullName: prof?.fullName || 'Unknown User',
        loginIdentifier: prof?.loginIdentifier || '',
        phoneNumber: prof?.phoneNumber ?? null,
        createdAt: m.created_at,
        updatedAt: m.updated_at ?? m.created_at,
      };
    });

    const bossMember =
      members.find((m: any) => m.role === 'boss' && m.status === 'active') ||
      members.find((m: any) => m.role === 'boss') ||
      null;
    const ownerProfile = bossMember
      ? {
          id: bossMember.userId,
          fullName: bossMember.fullName,
          loginIdentifier: bossMember.loginIdentifier,
          phoneNumber: bossMember.phoneNumber,
        }
      : companyRow.created_by
      ? profileMap.get(companyRow.created_by) || null
      : null;

    const sites = siteRows || [];
    const activeSites = sites.filter((s: any) => s.status === 'active');
    const archivedSites = sites.filter((s: any) => s.status === 'archived');

    const auditLogs = (auditRows || []).map((log: any) => ({
      id: log.id,
      actorUserId: log.actor_user_id ?? null,
      actorAdmin: log.actor_user_id ? adminMap.get(log.actor_user_id) || null : null,
      action: log.action,
      targetType: log.target_type,
      targetId: log.target_id,
      metadata: log.metadata || {},
      createdAt: log.created_at,
    }));

    return c.json({
      success: true,
      company: {
        id: companyRow.id,
        name: companyRow.name,
        slug: companyRow.slug,
        status: normalizeCompanyStatus(companyRow.status),
        statusReason: companyRow.status_reason ?? null,
        statusUpdatedAt: companyRow.status_updated_at ?? null,
        statusUpdatedBy: companyRow.status_updated_by ?? null,
        statusUpdatedByAdmin: companyRow.status_updated_by
          ? adminMap.get(companyRow.status_updated_by) || null
          : null,
        archivedAt: companyRow.archived_at ?? null,
        archivedBy: companyRow.archived_by ?? null,
        archivedByAdmin: companyRow.archived_by ? adminMap.get(companyRow.archived_by) || null : null,
        archiveReason: companyRow.archive_reason ?? null,
        createdBy: companyRow.created_by ?? null,
        createdAt: companyRow.created_at,
        updatedAt: companyRow.updated_at ?? companyRow.created_at,
      },
      owner: ownerProfile,
      members,
      sitesSummary: {
        total: sites.length,
        active: activeSites.length,
        archived: archivedSites.length,
      },
      onboardingRequest: onboardingReq
        ? {
            id: onboardingReq.id,
            businessEmail: onboardingReq.business_email,
            bossFullName: onboardingReq.boss_full_name,
            status: onboardingReq.status,
            reviewedAt: onboardingReq.reviewed_at ?? null,
            createdAt: onboardingReq.created_at,
          }
        : null,
      auditLogs,
    }, 200);
  } catch (err: any) {
    console.error('[SITEPOINT_ADMIN] Unhandled error fetching company detail:', err);
    return c.json({ error: 'Internal server error fetching company details.' }, 500);
  }
});

/**
 * PATCH /api/admin/companies/:id/status
 * Executes Migration 00020 public.update_company_status_atomic() atomically with strict
 * JWT-to-Super-Admin identity verification and mandatory audit reason.
 */
adminCompaniesRoute.patch('/admin/companies/:id/status', async (c) => {
  try {
    const auth = await verifySuperAdmin(c);
    if (!auth.success) {
      return c.json({ error: auth.error, code: auth.code }, auth.status);
    }

    const { user, adminRecord, serverSupabase } = auth;

    // Explicit JWT-to-allowlist identity match before invoking privileged RPC
    if (!user?.id || user.id !== adminRecord.user_id) {
      return c.json({
        error: 'Forbidden. Super Admin identity mismatch.',
        code: 'UNAUTHORIZED_ADMIN',
      }, 403);
    }

    const clientIp = getClientIp(c.req.raw.headers);
    const rate = await checkRateLimitAsync(
      `admin:companies:status:${user.id}`,
      clientIp,
      ADMIN_RATE_LIMITS.STATUS_CHANGE,
      c.env
    );
    if (!rate.allowed) {
      c.header('Retry-After', String(rate.retryAfterSeconds));
      return c.json({ error: 'Too many status update requests. Please try again later.', code: 'RATE_LIMITED' }, 429);
    }

    const companyId = c.req.param('id');
    if (!isValidUuid(companyId)) {
      return c.json({ error: 'Invalid company ID format.', code: 'INVALID_COMPANY_ID' }, 400);
    }

    const body = await c.req.json().catch(() => ({}));
    const requestedStatus = typeof body?.status === 'string' ? body.status.trim().toLowerCase() : '';
    const cleanReason = typeof body?.reason === 'string' ? body.reason.trim() : '';

    if (!VALID_COMPANY_STATUSES.has(requestedStatus as CompanyStatus)) {
      return c.json({
        error: 'Invalid target company status. Allowed values: active, suspended, archived.',
        code: 'INVALID_STATUS',
      }, 400);
    }

    if (cleanReason.length < 3 || cleanReason.length > 1000) {
      return c.json({
        error: 'A reason between 3 and 1000 characters is required for every company status change.',
        code: 'INVALID_REASON',
      }, 400);
    }

    const ipAddress = sanitizeIpForPostgres(clientIp);
    const userAgent = c.req.header('user-agent') || null;

    // p_admin_user_id is ALWAYS derived strictly from the verified JWT user.id (never client body)
    const { data: rpcResult, error: rpcError } = await serverSupabase.rpc('update_company_status_atomic', {
      p_company_id: companyId,
      p_admin_user_id: user.id,
      p_new_status: requestedStatus as CompanyStatus,
      p_reason: cleanReason,
      p_ip: ipAddress,
      p_user_agent: userAgent,
    });

    if (rpcError) {
      console.error('[SITEPOINT_ADMIN] update_company_status_atomic RPC error:', rpcError.message);
      return c.json({
        error: 'Failed to update company status. Please try again.',
        code: 'COMPANY_STATUS_UPDATE_ERROR',
      }, 500);
    }

    if (!rpcResult?.success) {
      const code = rpcResult?.code || 'STATUS_UPDATE_FAILED';
      const statusCode =
        code === 'UNAUTHORIZED_ADMIN' ? 403 :
        code === 'COMPANY_NOT_FOUND' ? 404 :
        code === 'INVALID_ARGUMENTS' || code === 'INVALID_REASON' ? 400 :
        code === 'STATUS_UNCHANGED' || code === 'INVALID_STATUS_TRANSITION' ? 409 : 400;

      return c.json({
        error: rpcResult?.error || 'Could not update company status.',
        code,
      }, statusCode);
    }

    return c.json({
      success: true,
      message: buildStatusChangeMessage(rpcResult.auditAction, rpcResult.company?.name),
      company: rpcResult.company,
      auditAction: rpcResult.auditAction,
    }, 200);
  } catch (err: any) {
    console.error('[SITEPOINT_ADMIN] Unhandled error updating company status:', err);
    return c.json({ error: 'Internal server error updating company status.' }, 500);
  }
});

/**
 * GET /api/admin/audit-logs
 * Returns paginated platform_audit_logs enriched with actor Super Admin details.
 */
adminCompaniesRoute.get('/admin/audit-logs', async (c) => {
  try {
    const auth = await verifySuperAdmin(c);
    if (!auth.success) {
      return c.json({ error: auth.error, code: auth.code }, auth.status);
    }

    const clientIp = getClientIp(c.req.raw.headers);
    const rate = await checkRateLimitAsync(
      `admin:audit-logs:${auth.user.id}`,
      clientIp,
      ADMIN_RATE_LIMITS.READ,
      c.env
    );
    if (!rate.allowed) {
      c.header('Retry-After', String(rate.retryAfterSeconds));
      return c.json({ error: 'Too many admin requests. Please slow down.', code: 'RATE_LIMITED' }, 429);
    }

    const { serverSupabase } = auth;
    const actionFilter = (c.req.query('action') || '').trim();
    const targetTypeFilter = (c.req.query('targetType') || '').trim();
    const targetIdFilter = (c.req.query('targetId') || '').trim();
    const limit = parseBoundedInt(c.req.query('limit'), 50, 1, 100);
    const offset = parseBoundedInt(c.req.query('offset'), 0, 0, 10000);

    let query = serverSupabase
      .from('platform_audit_logs')
      .select('id, actor_user_id, action, target_type, target_id, metadata, ip_address, user_agent, created_at')
      .order('created_at', { ascending: false });

    if (actionFilter && actionFilter !== 'all') {
      query = query.eq('action', actionFilter);
    }
    if (targetTypeFilter && targetTypeFilter !== 'all') {
      query = query.eq('target_type', targetTypeFilter);
    }
    if (targetIdFilter) {
      query = query.eq('target_id', targetIdFilter);
    }

    const { data: rows, error: logError } = await query;

    if (logError) {
      console.error('[SITEPOINT_ADMIN] Failed to fetch platform audit logs:', logError.message);
      return c.json({ error: 'Failed to load platform audit logs.', code: 'AUDIT_LOG_ERROR' }, 500);
    }

    const allLogs = rows || [];
    const paginatedRows = allLogs.slice(offset, offset + limit);

    const actorIds = Array.from(
      new Set(
        paginatedRows
          .map((row: any) => row.actor_user_id)
          .filter((id: unknown): id is string => typeof id === 'string' && id.length > 0)
      )
    );

    const adminMap = new Map<string, { userId: string; fullName: string; email: string }>();
    if (actorIds.length > 0) {
      const { data: admins } = await serverSupabase
        .from('sitepoint_admins')
        .select('user_id, full_name, email')
        .in('user_id', actorIds);

      for (const a of admins || []) {
        adminMap.set(a.user_id, {
          userId: a.user_id,
          fullName: a.full_name,
          email: a.email,
        });
      }
    }

    return c.json({
      success: true,
      total: allLogs.length,
      limit,
      offset,
      logs: paginatedRows.map((log: any) => ({
        id: log.id,
        actorUserId: log.actor_user_id ?? null,
        actorAdmin: log.actor_user_id ? adminMap.get(log.actor_user_id) || null : null,
        action: log.action,
        targetType: log.target_type,
        targetId: log.target_id,
        metadata: log.metadata || {},
        createdAt: log.created_at,
      })),
    }, 200);
  } catch (err: any) {
    console.error('[SITEPOINT_ADMIN] Unhandled error fetching platform audit logs:', err);
    return c.json({ error: 'Internal server error fetching platform audit logs.' }, 500);
  }
});
