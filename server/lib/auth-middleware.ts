/**
 * SITEPOINT — Authentication & Authorization Middleware / Helpers
 * Phase: 4B (Task Management API Foundation)
 * 
 * Reusable session verification, audit logging, and site-access enforcement
 * for backend Express route handlers.
 */

import { Request } from 'express';
import { getServerSupabaseClient, isServerSupabaseConfigured } from './supabase.ts';
import {
  SUPER_ADMIN_SESSION_COOKIE,
  parseCookieHeader,
  verifySuperAdminCookieSession,
} from '../../functions/lib/super-admin-auth.ts';
import { CloudflareBindings } from '../../functions/lib/types.ts';

export type UserRole = 'boss' | 'project_manager' | 'site_engineer';

export type CompanyStatus = 'active' | 'suspended' | 'archived';

export type VerifySessionResult =
  | {
      success: true;
      user: any;
      companyId: string;
      companyStatus: CompanyStatus;
      role: UserRole;
      serverSupabase: any;
    }
  | { success: false; error: string; code?: string; status: number };

/**
 * Validates session bearer token, derives verified active membership, and enforces
 * Migration 00020 company lifecycle status (must be 'active').
 * Never trusts client-supplied actor ID, company ID, or role.
 */
export async function verifyActiveSession(
  req: Request,
  overrideClient?: any
): Promise<VerifySessionResult> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return { success: false, error: 'Missing or malformed Authorization header.', status: 401 };
  }

  const token = authHeader.replace(/^Bearer\s+/i, '').trim();
  if (!token) {
    return { success: false, error: 'Empty bearer token.', status: 401 };
  }

  const serverSupabase = overrideClient || (isServerSupabaseConfigured ? getServerSupabaseClient() : null);
  if (!serverSupabase) {
    return { success: false, error: 'Supabase server configuration is missing.', status: 503 };
  }

  const { data: userData, error: userError } = await serverSupabase.auth.getUser(token);
  if (userError || !userData?.user) {
    return { success: false, error: 'Session token is invalid or expired.', status: 401 };
  }

  const user = userData.user;

  // Resolve verified active membership
  const { data: membership, error: memberError } = await serverSupabase
    .from('company_members')
    .select('company_id, role, status')
    .eq('user_id', user.id)
    .eq('status', 'active')
    .maybeSingle();

  if (memberError || !membership) {
    return { success: false, error: 'Access denied. Active company membership required.', status: 403 };
  }

  // Enforce company lifecycle status (Migration 00020: service_role bypasses RLS, so backend MUST verify).
  // Strictly fail-closed: only exact status === 'active' is permitted.
  const { data: company, error: companyError } = await serverSupabase
    .from('companies')
    .select('id, status')
    .eq('id', membership.company_id)
    .maybeSingle();

  if (companyError || !company || company.status !== 'active') {
    if (!companyError && company?.status === 'suspended') {
      return {
        success: false,
        error: 'Access denied. This company account is currently suspended.',
        code: 'COMPANY_SUSPENDED',
        status: 403,
      };
    }
    if (!companyError && company?.status === 'archived') {
      return {
        success: false,
        error: 'Access denied. This company account has been archived.',
        code: 'COMPANY_ARCHIVED',
        status: 403,
      };
    }
    return {
      success: false,
      error: 'Access denied. Active company account required.',
      code: 'COMPANY_INACTIVE',
      status: 403,
    };
  }

  return {
    success: true,
    user,
    companyId: membership.company_id,
    companyStatus: 'active',
    role: membership.role as UserRole,
    serverSupabase,
  };
}

export type VerifySuperAdminResult =
  | {
      success: true;
      user: any;
      adminRecord: { user_id: string; email: string; full_name: string };
      serverSupabase: any;
      authMethod?: 'super_admin_cookie' | 'supabase_jwt';
    }
  | { success: false; error: string; code?: string; status: 401 | 403 | 503 };

/**
 * Independently verifies caller is an authenticated, active platform Super Admin.
 * Supports signed HttpOnly Super Admin session cookies (primary) and Supabase JWTs (legacy parity).
 * Never trusts user_metadata, client headers, or client-supplied admin IDs.
 */
export async function verifySuperAdmin(
  req: Request,
  overrideClient?: any,
  overrideBindings?: CloudflareBindings
): Promise<VerifySuperAdminResult> {
  const serverSupabase = overrideClient || (isServerSupabaseConfigured ? getServerSupabaseClient() : null);
  if (!serverSupabase) {
    return { success: false, error: 'Supabase server configuration is missing.', status: 503 };
  }

  // Path 1: Dedicated signed HttpOnly Super Admin session cookie
  const cookieToken = parseCookieHeader(req.headers.cookie, SUPER_ADMIN_SESSION_COOKIE);
  if (cookieToken) {
    const cookieResult = await verifySuperAdminCookieSession(cookieToken, serverSupabase, overrideBindings);
    if (!cookieResult.success) {
      return {
        success: false,
        error: cookieResult.error,
        code: cookieResult.code,
        status: cookieResult.status,
      };
    }

    return {
      success: true,
      user: cookieResult.user,
      adminRecord: cookieResult.adminRecord,
      serverSupabase,
      authMethod: 'super_admin_cookie',
    };
  }

  // Path 2: Existing Supabase JWT Super Admin session
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return { success: false, error: 'Missing or malformed Authorization header.', status: 401 };
  }

  const token = authHeader.replace(/^Bearer\s+/i, '').trim();
  if (!token) {
    return { success: false, error: 'Empty bearer token.', status: 401 };
  }

  const { data: userData, error: userError } = await serverSupabase.auth.getUser(token);
  if (userError || !userData?.user?.id) {
    return { success: false, error: 'Session token is invalid or expired.', status: 401 };
  }

  const user = userData.user;

  const { data: adminRecord, error: adminError } = await serverSupabase
    .from('sitepoint_admins')
    .select('user_id, email, full_name, is_active')
    .eq('user_id', user.id)
    .eq('is_active', true)
    .maybeSingle();

  if (adminError || !adminRecord || !adminRecord.is_active || adminRecord.user_id !== user.id) {
    return {
      success: false,
      error: 'Forbidden. SITEPOINT Super Admin authorization required.',
      code: 'UNAUTHORIZED_ADMIN',
      status: 403,
    };
  }

  return {
    success: true,
    user,
    adminRecord: {
      user_id: adminRecord.user_id,
      email: adminRecord.email,
      full_name: adminRecord.full_name,
    },
    serverSupabase,
    authMethod: 'supabase_jwt',
  };
}

/**
 * Safely writes security audit logs.
 * Never logs passwords, auth tokens, invitation tokens, or recovery codes.
 */
export async function writeAuditLog(
  serverSupabase: any,
  companyId: string,
  actorId: string,
  action: string,
  targetId: string,
  metadata: Record<string, unknown>,
  req: Request
): Promise<void> {
  try {
    await serverSupabase.from('security_audit_logs').insert({
      company_id: companyId,
      actor_id: actorId,
      action,
      target_id: targetId,
      metadata,
      ip_address: req.ip || null,
      user_agent: req.headers['user-agent'] || null,
    });
  } catch (err) {
    console.error(`[SITEPOINT] Failed to record audit log ${action}:`, err);
  }
}

export interface SiteAccessVerification {
  hasAccess: boolean;
  site?: any;
  error?: string;
  statusCode: number;
}

/**
 * Verifies caller has permission to access the specified site.
 * - Boss: has company-wide access to active and archived sites.
 * - PM / SE: only has access to active sites with an active site_assignments record.
 *   Archived sites or missing assignments return 404 (fail-closed, IDOR protection).
 */
export async function verifyCallerSiteAccess(
  serverSupabase: any,
  companyId: string,
  userId: string,
  role: UserRole,
  siteId: string
): Promise<SiteAccessVerification> {
  const { data: site, error: siteError } = await serverSupabase
    .from('sites')
    .select('*')
    .eq('id', siteId)
    .eq('company_id', companyId)
    .maybeSingle();

  if (siteError || !site) {
    return { hasAccess: false, error: 'Construction site not found.', statusCode: 404 };
  }

  if (role === 'boss') {
    return { hasAccess: true, site, statusCode: 200 };
  }

  // PM or SE: strictly require active site and active assignment
  if (site.status === 'archived') {
    // Fail-closed: archived sites are completely inaccessible to PM/SE
    return { hasAccess: false, error: 'Construction site not found.', statusCode: 404 };
  }

  const { data: assignment, error: assignError } = await serverSupabase
    .from('site_assignments')
    .select('id, assigned_role')
    .eq('company_id', companyId)
    .eq('site_id', siteId)
    .eq('user_id', userId)
    .eq('status', 'active')
    .maybeSingle();

  if (assignError || !assignment) {
    return { hasAccess: false, error: 'Access denied. You are not assigned to this construction site.', statusCode: 403 };
  }

  return { hasAccess: true, site, statusCode: 200 };
}
