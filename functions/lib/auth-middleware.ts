/**
 * SITEPOINT 2.0 — Hono Authentication & Authorization Middleware / Helpers
 * Phase: Cloudflare Pages Migration
 */

import { Context } from 'hono';
import { AppEnv, UserRole } from './types.ts';
import { getServerSupabaseClient } from './supabase.ts';

export type VerifySessionResult = 
  | { success: true; user: any; companyId: string; role: UserRole; serverSupabase: any }
  | { success: false; error: string; status: 401 | 403 | 503 };

/**
 * Validates session bearer token and derives verified active membership.
 * Never trusts client-supplied actor ID, company ID, or role.
 */
export async function verifyActiveSession(c: Context<AppEnv>): Promise<VerifySessionResult> {
  const authHeader = c.req.header('authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return { success: false, error: 'Missing or malformed Authorization header.', status: 401 };
  }

  const token = authHeader.replace(/^Bearer\s+/i, '').trim();
  if (!token) {
    return { success: false, error: 'Empty bearer token in Authorization header.', status: 401 };
  }

  const serverSupabase = getServerSupabaseClient(c.env);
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

  return { 
    success: true, 
    user, 
    companyId: membership.company_id, 
    role: membership.role as UserRole, 
    serverSupabase 
  };
}

export type VerifySuperAdminResult =
  | { success: true; user: any; adminRecord: { user_id: string; email: string; full_name: string }; serverSupabase: any }
  | { success: false; error: string; status: 401 | 403 | 503 };

/**
 * Validates session bearer token and verifies caller is an active platform Super Admin
 * in public.sitepoint_admins. Never trusts user_metadata or client headers.
 */
export async function verifySuperAdmin(c: Context<AppEnv>): Promise<VerifySuperAdminResult> {
  const authHeader = c.req.header('authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return { success: false, error: 'Missing or malformed Authorization header.', status: 401 };
  }

  const token = authHeader.replace(/^Bearer\s+/i, '').trim();
  if (!token) {
    return { success: false, error: 'Empty bearer token in Authorization header.', status: 401 };
  }

  const serverSupabase = getServerSupabaseClient(c.env);
  if (!serverSupabase) {
    return { success: false, error: 'Supabase server configuration is missing.', status: 503 };
  }

  const { data: userData, error: userError } = await serverSupabase.auth.getUser(token);
  if (userError || !userData?.user) {
    return { success: false, error: 'Session token is invalid or expired.', status: 401 };
  }

  const user = userData.user;

  const { data: adminRecord, error: adminError } = await serverSupabase
    .from('sitepoint_admins')
    .select('user_id, email, full_name, is_active')
    .eq('user_id', user.id)
    .eq('is_active', true)
    .maybeSingle();

  if (adminError || !adminRecord) {
    return {
      success: false,
      error: 'Forbidden. SITEPOINT Super Admin authorization required.',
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
  c: Context<AppEnv>
): Promise<void> {
  try {
    const ip = c.req.header('cf-connecting-ip') || c.req.header('x-forwarded-for') || null;
    const userAgent = c.req.header('user-agent') || null;

    await serverSupabase.from('security_audit_logs').insert({
      company_id: companyId,
      actor_id: actorId,
      action,
      target_id: targetId,
      metadata,
      ip_address: ip,
      user_agent: userAgent,
    });
  } catch (err) {
    console.error(`[SITEPOINT] Failed to record audit log ${action}:`, err);
  }
}

export interface SiteAccessVerification {
  hasAccess: boolean;
  site?: any;
  error?: string;
  statusCode: 200 | 403 | 404;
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
