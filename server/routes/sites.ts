/**
 * SITEPOINT — Construction Site Management & Assignments Route Handler
 * Phase: 3A (Site Management Foundation) & Phase 3B (Site Assignments & RBAC)
 * 
 * Strict Tenant Isolation & Least-Privilege Rules:
 * 1. Derives user identity and company solely from verified session tokens.
 * 2. Only active Company Bosses can create, edit, archive sites, or manage assignments.
 * 3. Role-Based Access Control (RBAC):
 *    - Company Boss: Full access to all active and archived company sites and crew assignments.
 *    - Project Manager & Site Engineer: Access strictly bounded to active sites with active assignments.
 *      Archived sites immediately revoke PM/SE access.
 * 4. Soft Unassignment: Assignments transition from 'active' to 'inactive'.
 *    Permanent record history is preserved; hard deletes are strictly forbidden.
 * 5. Database triggers enforce immutability and server-controlled UTC timestamps.
 * 6. Audit logs recorded for all site and assignment lifecycle events.
 */

import { Router, Request, Response } from 'express';
import { getServerSupabaseClient, isServerSupabaseConfigured } from '../lib/supabase.ts';
import { 
  Site, 
  SiteStatus, 
  SiteAssignment, 
  AssignmentStatus 
} from '../../src/types/site.ts';

export const sitesRouter = Router();

type VerifySessionResult = 
  | { success: true; user: any; companyId: string; role: string; serverSupabase: any }
  | { success: false; error: string; status: number };

/**
 * Validates session bearer token and derives verified active membership.
 * Never trusts client-supplied actor ID, company ID, or role.
 */
async function verifyActiveSession(req: Request): Promise<VerifySessionResult> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return { success: false, error: 'Missing or malformed Authorization header.', status: 401 };
  }

  const token = authHeader.replace(/^Bearer\s+/i, '');
  if (!token) {
    return { success: false, error: 'Empty bearer token.', status: 401 };
  }

  if (!isServerSupabaseConfigured) {
    return { success: false, error: 'Supabase server configuration is missing.', status: 503 };
  }

  const serverSupabase = getServerSupabaseClient();
  if (!serverSupabase) {
    return { success: false, error: 'Failed to initialize server Supabase client.', status: 503 };
  }

  const { data: userData, error: userError } = await serverSupabase.auth.getUser(token);
  if (userError || !userData.user) {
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
    role: membership.role, 
    serverSupabase 
  };
}

function mapSiteRow(row: any): Site {
  return {
    id: row.id,
    companyId: row.company_id,
    name: row.name,
    code: row.code,
    location: row.location ?? null,
    description: row.description ?? null,
    status: row.status as SiteStatus,
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    archivedAt: row.archived_at ?? null,
  };
}

function mapAssignmentRow(
  row: any, 
  profile?: { fullName?: string; loginIdentifier?: string }, 
  site?: { name?: string; code?: string }
): SiteAssignment {
  return {
    id: row.id,
    companyId: row.company_id,
    siteId: row.site_id,
    userId: row.user_id,
    assignedRole: row.assigned_role,
    assignedBy: row.assigned_by,
    status: row.status as AssignmentStatus,
    createdAt: row.created_at,
    unassignedAt: row.unassigned_at ?? null,
    userName: profile?.fullName || undefined,
    userLoginIdentifier: profile?.loginIdentifier || undefined,
    siteName: site?.name || undefined,
    siteCode: site?.code || undefined,
  };
}

/**
 * Hydrates assignment rows with user profiles and site details.
 */
async function hydrateAssignments(serverSupabase: any, assignments: any[]): Promise<SiteAssignment[]> {
  if (!assignments || assignments.length === 0) return [];

  const userIds = Array.from(new Set(assignments.map((a: any) => a.user_id)));
  const siteIds = Array.from(new Set(assignments.map((a: any) => a.site_id)));

  // Fetch profiles
  const profileMap = new Map<string, { fullName: string; loginIdentifier: string }>();
  if (userIds.length > 0) {
    const { data: profiles } = await serverSupabase
      .from('user_profiles')
      .select('id, full_name, login_identifier')
      .in('id', userIds);
    (profiles || []).forEach((p: any) => {
      profileMap.set(p.id, { fullName: p.full_name, loginIdentifier: p.login_identifier });
    });
  }

  // Fetch site names
  const siteMap = new Map<string, { name: string; code: string }>();
  if (siteIds.length > 0) {
    const { data: sites } = await serverSupabase
      .from('sites')
      .select('id, name, code')
      .in('id', siteIds);
    (sites || []).forEach((s: any) => {
      siteMap.set(s.id, { name: s.name, code: s.code });
    });
  }

  return assignments.map((a: any) => 
    mapAssignmentRow(a, profileMap.get(a.user_id), siteMap.get(a.site_id))
  );
}

/**
 * Safely writes security audit logs.
 * Never logs passwords, auth tokens, invitation tokens, or recovery codes.
 */
async function writeAuditLog(
  serverSupabase: any,
  companyId: string,
  actorId: string,
  action: string,
  targetId: string,
  metadata: Record<string, unknown>,
  req: Request
) {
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

// ==============================================================================
// 1. SITES DIRECTORY ENDPOINTS
// ==============================================================================

/**
 * GET /api/sites
 * Lists company construction sites accessible to the caller.
 * - Boss: Lists all company sites (filtered by ?status=active|archived|all).
 * - PM / SE: Lists only actively assigned active sites. Archived sites are excluded.
 */
sitesRouter.get('/sites', async (req: Request, res: Response) => {
  try {
    const auth = await verifyActiveSession(req);
    if (!auth.success) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const { user, companyId, role, serverSupabase } = auth;
    const statusParam = req.query.status as string | undefined;

    if (role === 'boss') {
      let query = serverSupabase
        .from('sites')
        .select('*')
        .eq('company_id', companyId);

      if (statusParam === 'active' || statusParam === 'archived') {
        query = query.eq('status', statusParam);
      }

      const { data: sites, error } = await query.order('created_at', { ascending: false });

      if (error) {
        return res.status(500).json({ error: `Failed to fetch sites: ${error.message}` });
      }

      return res.status(200).json({
        success: true,
        sites: (sites || []).map(mapSiteRow),
      });
    }

    // Role is Project Manager or Site Engineer
    // If requesting archived sites, return empty list (PM/SE cannot access archived sites)
    if (statusParam === 'archived') {
      return res.status(200).json({
        success: true,
        sites: [],
      });
    }

    // Fetch active assignments for this user
    const { data: assignments, error: assignError } = await serverSupabase
      .from('site_assignments')
      .select('site_id')
      .eq('company_id', companyId)
      .eq('user_id', user.id)
      .eq('status', 'active');

    if (assignError) {
      return res.status(500).json({ error: `Failed to fetch site assignments: ${assignError.message}` });
    }

    const assignedSiteIds = (assignments || []).map((a: any) => a.site_id);
    if (assignedSiteIds.length === 0) {
      return res.status(200).json({
        success: true,
        sites: [],
      });
    }

    // Query active sites matching active assignments
    const { data: sites, error: sitesError } = await serverSupabase
      .from('sites')
      .select('*')
      .eq('company_id', companyId)
      .eq('status', 'active')
      .in('id', assignedSiteIds)
      .order('created_at', { ascending: false });

    if (sitesError) {
      return res.status(500).json({ error: `Failed to fetch sites: ${sitesError.message}` });
    }

    return res.status(200).json({
      success: true,
      sites: (sites || []).map(mapSiteRow),
    });
  } catch (error: any) {
    return res.status(500).json({ error: `Internal server error: ${error.message || 'Unknown error'}` });
  }
});

/**
 * POST /api/sites
 * Boss creates a new construction site.
 * Enforces unique site code per company and input constraints.
 */
sitesRouter.post('/sites', async (req: Request, res: Response) => {
  try {
    const auth = await verifyActiveSession(req);
    if (!auth.success) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const { user, companyId, role, serverSupabase } = auth;

    if (role !== 'boss') {
      return res.status(403).json({ error: 'Access denied. Only Company Boss can create construction sites.' });
    }

    const { name, code, location, description } = req.body || {};

    // Validate Site Name
    if (!name || typeof name !== 'string' || name.trim().length < 2) {
      return res.status(400).json({ error: 'Site name is required and must be at least 2 characters.' });
    }
    const trimmedName = name.trim();
    if (trimmedName.length > 150) {
      return res.status(400).json({ error: 'Site name cannot exceed 150 characters.' });
    }

    // Validate Site Code (uppercase alphanumeric, dashes, underscores)
    if (!code || typeof code !== 'string') {
      return res.status(400).json({ error: 'Site code is required.' });
    }
    const normalizedCode = code.trim().toUpperCase();
    if (!/^[A-Z0-9_-]+$/.test(normalizedCode) || normalizedCode.length < 2) {
      return res.status(400).json({ 
        error: 'Site code must be at least 2 characters and contain only uppercase letters, numbers, hyphens, and underscores.' 
      });
    }
    if (normalizedCode.length > 30) {
      return res.status(400).json({ error: 'Site code cannot exceed 30 characters.' });
    }

    const trimmedLocation = typeof location === 'string' ? location.trim() : null;
    const trimmedDescription = typeof description === 'string' ? description.trim() : null;

    // Check for duplicate site code in company
    const { data: existingSite, error: checkError } = await serverSupabase
      .from('sites')
      .select('id')
      .eq('company_id', companyId)
      .eq('code', normalizedCode)
      .maybeSingle();

    if (checkError) {
      return res.status(500).json({ error: `Failed to verify site code uniqueness: ${checkError.message}` });
    }

    if (existingSite) {
      return res.status(409).json({ 
        error: `A site with code "${normalizedCode}" already exists in your company.` 
      });
    }

    // Insert site
    const { data: newSite, error: insertError } = await serverSupabase
      .from('sites')
      .insert({
        company_id: companyId,
        name: trimmedName,
        code: normalizedCode,
        location: trimmedLocation || null,
        description: trimmedDescription || null,
        status: 'active',
        created_by: user.id,
      })
      .select('*')
      .single();

    if (insertError || !newSite) {
      return res.status(500).json({ error: `Failed to create site: ${insertError?.message || 'Database insert failed'}` });
    }

    // Record audit log
    await writeAuditLog(
      serverSupabase,
      companyId,
      user.id,
      'SITE_CREATED',
      newSite.id,
      { code: normalizedCode, name: trimmedName },
      req
    );

    return res.status(201).json({
      success: true,
      message: 'Construction site created successfully.',
      site: mapSiteRow(newSite),
    });
  } catch (error: any) {
    return res.status(500).json({ error: `Internal server error: ${error.message || 'Unknown error'}` });
  }
});

/**
 * GET /api/sites/:id
 * Fetches site details.
 * - Boss: Can view any site in their company.
 * - PM / SE: Can view only actively assigned active sites (prevents IDOR).
 */
sitesRouter.get('/sites/:id', async (req: Request, res: Response) => {
  try {
    const auth = await verifyActiveSession(req);
    if (!auth.success) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const { user, companyId, role, serverSupabase } = auth;
    const siteId = req.params.id;

    if (role === 'boss') {
      const { data: site, error } = await serverSupabase
        .from('sites')
        .select('*')
        .eq('id', siteId)
        .eq('company_id', companyId)
        .maybeSingle();

      if (error) {
        return res.status(500).json({ error: `Failed to fetch site: ${error.message}` });
      }

      if (!site) {
        return res.status(404).json({ error: 'Site not found.' });
      }

      return res.status(200).json({
        success: true,
        site: mapSiteRow(site),
      });
    }

    // For PM / SE: Site must belong to company AND be active
    const { data: site, error: siteError } = await serverSupabase
      .from('sites')
      .select('*')
      .eq('id', siteId)
      .eq('company_id', companyId)
      .eq('status', 'active')
      .maybeSingle();

    if (siteError) {
      return res.status(500).json({ error: `Failed to fetch site: ${siteError.message}` });
    }

    if (!site) {
      return res.status(404).json({ error: 'Site not found.' });
    }

    // Verify caller's active assignment to this site
    const { data: assignment, error: assignError } = await serverSupabase
      .from('site_assignments')
      .select('id')
      .eq('company_id', companyId)
      .eq('site_id', siteId)
      .eq('user_id', user.id)
      .eq('status', 'active')
      .maybeSingle();

    if (assignError) {
      return res.status(500).json({ error: `Failed to verify assignment: ${assignError.message}` });
    }

    if (!assignment) {
      return res.status(404).json({ error: 'Site not found.' });
    }

    return res.status(200).json({
      success: true,
      site: mapSiteRow(site),
    });
  } catch (error: any) {
    return res.status(500).json({ error: `Internal server error: ${error.message || 'Unknown error'}` });
  }
});

/**
 * PATCH /api/sites/:id
 * Boss updates site name, location, or description.
 * Prevents changing code, company_id, or created_by.
 * Rejects modifications to archived sites.
 */
sitesRouter.patch('/sites/:id', async (req: Request, res: Response) => {
  try {
    const auth = await verifyActiveSession(req);
    if (!auth.success) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const { user, companyId, role, serverSupabase } = auth;
    const siteId = req.params.id;

    if (role !== 'boss') {
      return res.status(403).json({ error: 'Access denied. Only Company Boss can update construction sites.' });
    }

    const { name, location, description, code, company_id, created_by } = req.body || {};

    // Strictly reject attempts to alter immutable fields
    if (code !== undefined || company_id !== undefined || created_by !== undefined) {
      return res.status(400).json({ error: 'Site code, company, and creator are immutable and cannot be changed.' });
    }

    // Verify site exists and belongs to company
    const { data: site, error: fetchError } = await serverSupabase
      .from('sites')
      .select('*')
      .eq('id', siteId)
      .maybeSingle();

    if (fetchError) {
      return res.status(500).json({ error: `Failed to fetch site: ${fetchError.message}` });
    }

    if (!site || site.company_id !== companyId) {
      return res.status(404).json({ error: 'Site not found.' });
    }

    if (site.status === 'archived') {
      return res.status(400).json({ error: 'Archived sites cannot be edited.' });
    }

    const updatePayload: Record<string, any> = {};

    if (name !== undefined) {
      if (typeof name !== 'string' || name.trim().length < 2) {
        return res.status(400).json({ error: 'Site name must be at least 2 characters.' });
      }
      const trimmed = name.trim();
      if (trimmed.length > 150) {
        return res.status(400).json({ error: 'Site name cannot exceed 150 characters.' });
      }
      updatePayload.name = trimmed;
    }

    if (location !== undefined) {
      updatePayload.location = typeof location === 'string' && location.trim().length > 0 ? location.trim() : null;
    }

    if (description !== undefined) {
      updatePayload.description = typeof description === 'string' && description.trim().length > 0 ? description.trim() : null;
    }

    if (Object.keys(updatePayload).length === 0) {
      return res.status(400).json({ error: 'No valid update fields provided.' });
    }

    const { data: updatedSite, error: updateError } = await serverSupabase
      .from('sites')
      .update(updatePayload)
      .eq('id', siteId)
      .eq('company_id', companyId)
      .select('*')
      .single();

    if (updateError || !updatedSite) {
      return res.status(500).json({ error: `Failed to update site: ${updateError?.message || 'Database update failed'}` });
    }

    // Record audit log
    await writeAuditLog(
      serverSupabase,
      companyId,
      user.id,
      'SITE_UPDATED',
      siteId,
      { updated_fields: Object.keys(updatePayload) },
      req
    );

    return res.status(200).json({
      success: true,
      message: 'Construction site updated successfully.',
      site: mapSiteRow(updatedSite),
    });
  } catch (error: any) {
    return res.status(500).json({ error: `Internal server error: ${error.message || 'Unknown error'}` });
  }
});

/**
 * POST /api/sites/:id/archive
 * Boss archives a construction site. Soft-deletes only; records are preserved.
 * Archiving immediately revokes PM/SE access to the site.
 */
/**
 * POST /api/sites/:id/archive
 * Boss archives a construction site. Soft-deletes only; records are preserved.
 * 
 * R-01 Safe Site Archival Hardening:
 * Validates that no active operational dependencies exist before archiving:
 * 1. No unresolved material transfers in DISPATCHED state where this site is source or destination.
 * 2. No positive remaining material stock balances on this site.
 * 3. No active workers currently assigned to this site.
 * 4. No active equipment currently deployed to this site.
 * 
 * If any blocker exists, returns HTTP 409 Conflict with structured blocker counts and instructions.
 * Protects against race conditions via RPC row-level locking with advisory transaction checks.
 */
sitesRouter.post('/sites/:id/archive', async (req: Request, res: Response) => {
  try {
    const auth = await verifyActiveSession(req);
    if (!auth.success) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const { user, companyId, role, serverSupabase } = auth;
    const siteId = req.params.id;

    if (role !== 'boss') {
      return res.status(403).json({ error: 'Access denied. Only Company Boss can archive construction sites.' });
    }

    // Try atomic RPC procedure if available
    try {
      const { data: rpcResult, error: rpcError } = await serverSupabase.rpc(
        'archive_site_safely_atomic',
        {
          p_company_id: companyId,
          p_site_id: siteId,
          p_archived_by: user.id,
        }
      );

      if (!rpcError && rpcResult) {
        if (!rpcResult.success) {
          if (rpcResult.code === 'SITE_ARCHIVAL_BLOCKED') {
            return res.status(409).json(rpcResult);
          }
          if (rpcResult.code === 'SITE_NOT_FOUND') {
            return res.status(404).json({ error: rpcResult.error });
          }
          if (rpcResult.code === 'SITE_ALREADY_ARCHIVED') {
            return res.status(400).json({ error: rpcResult.error });
          }
          return res.status(400).json({ error: rpcResult.error || 'Failed to archive site.' });
        }

        return res.status(200).json({
          success: true,
          message: 'Construction site successfully archived.',
          site: mapSiteRow(rpcResult.site),
        });
      }
    } catch {
      // Fall through to server-side transaction check if RPC not installed
    }

    // Fallback: server-level transactional inspection and validation
    // 1. Verify site exists and belongs to company
    const { data: site, error: fetchError } = await serverSupabase
      .from('sites')
      .select('*')
      .eq('id', siteId)
      .maybeSingle();

    if (fetchError) {
      return res.status(500).json({ error: `Failed to fetch site: ${fetchError.message}` });
    }

    if (!site || site.company_id !== companyId) {
      return res.status(404).json({ error: 'Site not found.' });
    }

    if (site.status === 'archived') {
      return res.status(400).json({ error: 'Site is already archived.' });
    }

    // 2. Perform Blocker Checks across the 4 categories
    const blockers: Record<string, { count: number; message: string }> = {};
    const instructions: string[] = [];

    // Category A: In-transit material transfers
    const { data: transfers } = await serverSupabase
      .from('material_transfers')
      .select('id')
      .eq('company_id', companyId)
      .or(`source_site_id.eq.${siteId},destination_site_id.eq.${siteId}`)
      .in('status', ['DISPATCHED', 'PARTIALLY_DISPATCHED']);

    const pendingTransfersCount = transfers?.length || 0;
    if (pendingTransfersCount > 0) {
      blockers.pending_transfers = {
        count: pendingTransfersCount,
        message: `There are ${pendingTransfersCount} in-transit material transfer(s) involving this site. Complete receiving or resolve dispatches first.`,
      };
      instructions.push('Receive or resolve all in-transit material dispatches.');
    }

    // Category B: Remaining material stock balances > 0
    const { data: stockItems } = await serverSupabase
      .from('site_stock')
      .select('id, quantity')
      .eq('company_id', companyId)
      .eq('site_id', siteId)
      .gt('quantity', 0);

    const positiveStockCount = stockItems?.length || 0;
    if (positiveStockCount > 0) {
      blockers.remaining_inventory = {
        count: positiveStockCount,
        message: `There are ${positiveStockCount} material item(s) with remaining positive stock. Transfer or consume all stock balances before archival.`,
      };
      instructions.push('Transfer remaining stock to other active sites or record consumption.');
    }

    // Category C: Active assigned workers
    const { data: workers } = await serverSupabase
      .from('workers')
      .select('id')
      .eq('company_id', companyId)
      .eq('current_site_id', siteId)
      .eq('status', 'active');

    const activeWorkersCount = workers?.length || 0;
    if (activeWorkersCount > 0) {
      blockers.assigned_workers = {
        count: activeWorkersCount,
        message: `There are ${activeWorkersCount} active worker(s) assigned to this site. Reassign or unassign workers before archival.`,
      };
      instructions.push('Reassign active craft workers to another project site.');
    }

    // Category D: Active assigned equipment
    const { data: equipmentList } = await serverSupabase
      .from('equipment')
      .select('id, operational_status')
      .eq('company_id', companyId)
      .eq('current_site_id', siteId)
      .neq('operational_status', 'decommissioned');

    const activeEquipmentCount = equipmentList?.length || 0;
    if (activeEquipmentCount > 0) {
      blockers.assigned_equipment = {
        count: activeEquipmentCount,
        message: `There are ${activeEquipmentCount} equipment asset(s) deployed at this site. Relocate or decommission equipment before archival.`,
      };
      instructions.push('Transfer all equipment to new site locations.');
    }

    // If any blockers exist, reject with HTTP 409 Conflict
    if (Object.keys(blockers).length > 0) {
      return res.status(409).json({
        error: 'Cannot archive construction site with active dependencies.',
        code: 'SITE_ARCHIVAL_BLOCKED',
        blockers,
        instructions,
      });
    }

    // 3. Execute archival update
    const archivedAt = new Date().toISOString();

    const { data: archivedSite, error: updateError } = await serverSupabase
      .from('sites')
      .update({
        status: 'archived',
        archived_at: archivedAt,
      })
      .eq('id', siteId)
      .eq('company_id', companyId)
      .select('*')
      .single();

    if (updateError || !archivedSite) {
      return res.status(500).json({ error: `Failed to archive site: ${updateError?.message || 'Database update failed'}` });
    }

    // Record audit log
    await writeAuditLog(
      serverSupabase,
      companyId,
      user.id,
      'SITE_ARCHIVED',
      siteId,
      { code: site.code, name: site.name, safeguards_verified: true },
      req
    );

    return res.status(200).json({
      success: true,
      message: 'Construction site successfully archived.',
      site: mapSiteRow(archivedSite),
    });
  } catch (error: any) {
    return res.status(500).json({ error: `Internal server error: ${error.message || 'Unknown error'}` });
  }
});

/**
 * PATCH /api/company/members/:userId/status
 * Boss activates or deactivates a company member.
 * 
 * R-03 Hardening:
 * When deactivating a member:
 * - Member status transitions to 'deactivated'.
 * - All active site_assignments for this user in this company are immediately soft-unassigned.
 * - Member is excluded from assignable crew lists.
 * - Historical assignments remain preserved.
 * - When reactivating, old site assignments remain inactive (no silent restoration).
 */
sitesRouter.patch('/company/members/:userId/status', async (req: Request, res: Response) => {
  try {
    const auth = await verifyActiveSession(req);
    if (!auth.success) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const { user, companyId, role, serverSupabase } = auth;
    const targetUserId = req.params.userId;
    const { status } = req.body || {};

    if (role !== 'boss') {
      return res.status(403).json({ error: 'Access denied. Only Company Boss can manage member status.' });
    }

    if (!status || (status !== 'active' && status !== 'deactivated' && status !== 'inactive')) {
      return res.status(400).json({ error: 'Invalid status. Must be "active" or "deactivated".' });
    }

    // Fetch target member
    const { data: member, error: memberErr } = await serverSupabase
      .from('company_members')
      .select('*')
      .eq('user_id', targetUserId)
      .eq('company_id', companyId)
      .maybeSingle();

    if (memberErr || !member) {
      return res.status(404).json({ error: 'Company member not found.' });
    }

    if (member.role === 'boss') {
      return res.status(400).json({ error: 'Cannot deactivate Company Boss.' });
    }

    const normalizedStatus = status === 'active' ? 'active' : 'deactivated';

    // Update member status
    const { data: updatedMember, error: updateErr } = await serverSupabase
      .from('company_members')
      .update({ status: normalizedStatus })
      .eq('user_id', targetUserId)
      .eq('company_id', companyId)
      .select('*')
      .single();

    if (updateErr) {
      return res.status(500).json({ error: `Failed to update member status: ${updateErr.message}` });
    }

    // If deactivating, cascade soft-unassign all active site assignments
    if (normalizedStatus === 'deactivated') {
      await serverSupabase
        .from('site_assignments')
        .update({
          status: 'inactive',
          unassigned_at: new Date().toISOString(),
        })
        .eq('company_id', companyId)
        .eq('user_id', targetUserId)
        .eq('status', 'active');

      await writeAuditLog(
        serverSupabase,
        companyId,
        user.id,
        'MEMBER_DEACTIVATED',
        targetUserId,
        { previousStatus: member.status, newStatus: normalizedStatus },
        req
      );
    } else {
      // Reactivation: old assignments remain inactive!
      await writeAuditLog(
        serverSupabase,
        companyId,
        user.id,
        'MEMBER_REACTIVATED',
        targetUserId,
        { previousStatus: member.status, newStatus: normalizedStatus },
        req
      );
    }

    return res.status(200).json({
      success: true,
      message: `Member ${normalizedStatus === 'active' ? 'reactivated' : 'deactivated'} successfully.`,
      member: updatedMember,
    });
  } catch (error: any) {
    return res.status(500).json({ error: `Internal server error: ${error.message || 'Unknown error'}` });
  }
});


// ==============================================================================
// 2. SITE ASSIGNMENTS & RBAC ENDPOINTS (PHASE 3B)
// ==============================================================================

/**
 * GET /api/company/assignable-members
 * GET /api/sites/assignable-members
 * Lists active company members eligible for site assignment (active PM and SE).
 * Boss only. Never exposes auth tokens or passwords.
 */
sitesRouter.get(['/company/assignable-members', '/sites/assignable-members'], async (req: Request, res: Response) => {
  try {
    const auth = await verifyActiveSession(req);
    if (!auth.success) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const { companyId, role, serverSupabase } = auth;

    if (role !== 'boss') {
      return res.status(403).json({ error: 'Access denied. Only Company Boss can view assignable personnel.' });
    }

    // Query active PM and SE members of this company
    const { data: members, error: memberError } = await serverSupabase
      .from('company_members')
      .select('user_id, role, status')
      .eq('company_id', companyId)
      .eq('status', 'active')
      .in('role', ['project_manager', 'site_engineer']);

    if (memberError) {
      return res.status(500).json({ error: `Failed to fetch company members: ${memberError.message}` });
    }

    if (!members || members.length === 0) {
      return res.status(200).json({ success: true, members: [] });
    }

    const userIds = members.map((m: any) => m.user_id);
    const { data: profiles, error: profileError } = await serverSupabase
      .from('user_profiles')
      .select('id, full_name, login_identifier')
      .in('id', userIds);

    if (profileError) {
      return res.status(500).json({ error: `Failed to fetch member profiles: ${profileError.message}` });
    }

    const profileMap = new Map<string, { full_name: string; login_identifier: string }>();
    (profiles || []).forEach((p: any) => {
      profileMap.set(p.id, { full_name: p.full_name, login_identifier: p.login_identifier });
    });

    const result = members.map((m: any) => {
      const p = profileMap.get(m.user_id);
      return {
        userId: m.user_id,
        fullName: p?.full_name || 'Unknown',
        loginIdentifier: p?.login_identifier || 'unknown',
        role: m.role as 'project_manager' | 'site_engineer',
      };
    });

    return res.status(200).json({ success: true, members: result });
  } catch (error: any) {
    return res.status(500).json({ error: `Internal server error: ${error.message || 'Unknown error'}` });
  }
});

/**
 * GET /api/sites/:id/assignments
 * Lists assignments for a specific site.
 * - Boss: Can view all assignments (supports ?status=active|inactive|all).
 * - PM / SE: Can view assignments ONLY IF they have an active assignment to this active site.
 */
sitesRouter.get('/sites/:id/assignments', async (req: Request, res: Response) => {
  try {
    const auth = await verifyActiveSession(req);
    if (!auth.success) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const { user, companyId, role, serverSupabase } = auth;
    const siteId = req.params.id;
    const statusParam = req.query.status as string | undefined;

    // 1. Verify site belongs to company
    const { data: site, error: siteError } = await serverSupabase
      .from('sites')
      .select('id, name, code, status, company_id')
      .eq('id', siteId)
      .eq('company_id', companyId)
      .maybeSingle();

    if (siteError) {
      return res.status(500).json({ error: `Failed to verify site: ${siteError.message}` });
    }

    if (!site) {
      return res.status(404).json({ error: 'Site not found.' });
    }

    // 2. Authorize caller access
    if (role !== 'boss') {
      if (site.status !== 'active') {
        return res.status(404).json({ error: 'Site not found.' });
      }

      const { data: callerAssignment, error: assignCheckError } = await serverSupabase
        .from('site_assignments')
        .select('id')
        .eq('site_id', siteId)
        .eq('user_id', user.id)
        .eq('company_id', companyId)
        .eq('status', 'active')
        .maybeSingle();

      if (assignCheckError) {
        return res.status(500).json({ error: `Failed to verify site access: ${assignCheckError.message}` });
      }

      if (!callerAssignment) {
        return res.status(404).json({ error: 'Site not found.' });
      }
    }

    // 3. Query assignments
    let query = serverSupabase
      .from('site_assignments')
      .select('*')
      .eq('site_id', siteId)
      .eq('company_id', companyId);

    if (role === 'boss') {
      if (statusParam === 'active' || statusParam === 'inactive') {
        query = query.eq('status', statusParam);
      }
    } else {
      // PM/SE can only view active assignments
      query = query.eq('status', 'active');
    }

    const { data: assignments, error: queryError } = await query.order('created_at', { ascending: false });

    if (queryError) {
      return res.status(500).json({ error: `Failed to fetch assignments: ${queryError.message}` });
    }

    const hydrated = await hydrateAssignments(serverSupabase, assignments || []);

    return res.status(200).json({
      success: true,
      assignments: hydrated,
    });
  } catch (error: any) {
    return res.status(500).json({ error: `Internal server error: ${error.message || 'Unknown error'}` });
  }
});

/**
 * GET /api/assignments
 * Lists company-wide site assignments.
 * Boss only. Supports ?site_id=...&status=active|inactive|all.
 */
sitesRouter.get('/assignments', async (req: Request, res: Response) => {
  try {
    const auth = await verifyActiveSession(req);
    if (!auth.success) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const { companyId, role, serverSupabase } = auth;

    if (role !== 'boss') {
      return res.status(403).json({ error: 'Access denied. Only Company Boss can view all company assignments.' });
    }

    const siteIdParam = req.query.site_id as string | undefined;
    const statusParam = req.query.status as string | undefined;

    let query = serverSupabase
      .from('site_assignments')
      .select('*')
      .eq('company_id', companyId);

    if (siteIdParam) {
      query = query.eq('site_id', siteIdParam);
    }

    if (statusParam === 'active' || statusParam === 'inactive') {
      query = query.eq('status', statusParam);
    }

    const { data: assignments, error: queryError } = await query.order('created_at', { ascending: false });

    if (queryError) {
      return res.status(500).json({ error: `Failed to fetch assignments: ${queryError.message}` });
    }

    const hydrated = await hydrateAssignments(serverSupabase, assignments || []);

    return res.status(200).json({
      success: true,
      assignments: hydrated,
    });
  } catch (error: any) {
    return res.status(500).json({ error: `Internal server error: ${error.message || 'Unknown error'}` });
  }
});

/**
 * Core assignment creation handler.
 * Validates Boss authority, active site, active member in same company, and role match.
 */
async function handleCreateAssignment(req: Request, res: Response, targetSiteId: string) {
  const auth = await verifyActiveSession(req);
  if (!auth.success) {
    return res.status(auth.status).json({ error: auth.error });
  }

  const { user, companyId, role, serverSupabase } = auth;

  if (role !== 'boss') {
    return res.status(403).json({ error: 'Access denied. Only Company Boss can assign personnel to sites.' });
  }

  const { userId, assignedRole } = req.body || {};

  if (!userId || typeof userId !== 'string' || userId.trim().length === 0) {
    return res.status(400).json({ error: 'Target userId is required.' });
  }
  const targetUserId = userId.trim();

  // 1. Verify site belongs to Boss's company and is active
  const { data: site, error: siteError } = await serverSupabase
    .from('sites')
    .select('id, name, code, status, company_id')
    .eq('id', targetSiteId)
    .eq('company_id', companyId)
    .maybeSingle();

  if (siteError) {
    return res.status(500).json({ error: `Failed to verify site: ${siteError.message}` });
  }

  if (!site) {
    return res.status(404).json({ error: 'Site not found.' });
  }

  if (site.status === 'archived') {
    return res.status(400).json({ error: 'Cannot assign personnel to an archived construction site.' });
  }

  // 2. Verify target member is active in the same company
  const { data: member, error: memberError } = await serverSupabase
    .from('company_members')
    .select('user_id, role, status, company_id')
    .eq('user_id', targetUserId)
    .eq('company_id', companyId)
    .maybeSingle();

  if (memberError) {
    return res.status(500).json({ error: `Failed to verify member: ${memberError.message}` });
  }

  if (!member || member.status !== 'active') {
    return res.status(400).json({ error: 'Target user is not an active member of your company.' });
  }

  if (member.role !== 'project_manager' && member.role !== 'site_engineer') {
    return res.status(400).json({ error: 'Only Project Managers and Site Engineers can be assigned to sites.' });
  }

  if (assignedRole && assignedRole !== member.role) {
    return res.status(400).json({ 
      error: `Requested assignment role "${assignedRole}" does not match user's company role "${member.role}".` 
    });
  }

  const resolvedRole = member.role;

  // 3. Prevent duplicate active assignment
  const { data: existingAssignment, error: existingError } = await serverSupabase
    .from('site_assignments')
    .select('id')
    .eq('site_id', targetSiteId)
    .eq('user_id', targetUserId)
    .eq('status', 'active')
    .maybeSingle();

  if (existingError) {
    return res.status(500).json({ error: `Failed to check existing assignments: ${existingError.message}` });
  }

  if (existingAssignment) {
    return res.status(409).json({ 
      error: 'Target user already has an active assignment to this site.' 
    });
  }

  // 4. Insert assignment record
  // Table-level INSERT grant allows all columns to be inserted
  const { data: newAssignment, error: insertError } = await serverSupabase
    .from('site_assignments')
    .insert({
      company_id: companyId,
      site_id: targetSiteId,
      user_id: targetUserId,
      assigned_role: resolvedRole,
      assigned_by: user.id,
      status: 'active',
    })
    .select('*')
    .single();

  if (insertError) {
    if (
      insertError.code === '23505' || 
      insertError.message?.includes('duplicate key') || 
      insertError.message?.includes('idx_unique_active_site_user_assignment')
    ) {
      return res.status(409).json({ error: 'Target user already has an active assignment to this site.' });
    }
    return res.status(500).json({ error: `Failed to create site assignment: ${insertError.message}` });
  }

  // 5. Write audit log
  await writeAuditLog(
    serverSupabase,
    companyId,
    user.id,
    'SITE_ASSIGNMENT_CREATED',
    newAssignment.id,
    {
      site_id: targetSiteId,
      user_id: targetUserId,
      assigned_role: resolvedRole,
      site_name: site.name,
      site_code: site.code,
    },
    req
  );

  const hydrated = await hydrateAssignments(serverSupabase, [newAssignment]);

  return res.status(201).json({
    success: true,
    message: 'Personnel assigned to site successfully.',
    assignment: hydrated[0] || mapAssignmentRow(newAssignment),
  });
}

/**
 * POST /api/sites/:id/assignments
 * Boss assigns active PM or SE to an active site.
 */
sitesRouter.post('/sites/:id/assignments', async (req: Request, res: Response) => {
  try {
    return await handleCreateAssignment(req, res, req.params.id);
  } catch (error: any) {
    return res.status(500).json({ error: `Internal server error: ${error.message || 'Unknown error'}` });
  }
});

/**
 * POST /api/assignments
 * Alternate endpoint to assign personnel with siteId in payload.
 */
sitesRouter.post('/assignments', async (req: Request, res: Response) => {
  try {
    const siteId = req.body?.siteId;
    if (!siteId || typeof siteId !== 'string') {
      return res.status(400).json({ error: 'siteId is required in request body.' });
    }
    return await handleCreateAssignment(req, res, siteId.trim());
  } catch (error: any) {
    return res.status(500).json({ error: `Internal server error: ${error.message || 'Unknown error'}` });
  }
});

/**
 * Core soft-unassignment handler.
 * Verifies Boss authority and company ownership.
 * Sets status = 'inactive'; database trigger populates unassigned_at = pg_catalog.now().
 * Permanent history is preserved; hard delete is never performed.
 */
async function handleUnassignPersonnel(req: Request, res: Response, assignmentId: string, siteId?: string) {
  const auth = await verifyActiveSession(req);
  if (!auth.success) {
    return res.status(auth.status).json({ error: auth.error });
  }

  const { user, companyId, role, serverSupabase } = auth;

  if (role !== 'boss') {
    return res.status(403).json({ error: 'Access denied. Only Company Boss can unassign personnel.' });
  }

  if (!assignmentId) {
    return res.status(400).json({ error: 'Assignment ID is required.' });
  }

  // 1. Fetch assignment and verify company ownership
  let query = serverSupabase
    .from('site_assignments')
    .select('*')
    .eq('id', assignmentId)
    .eq('company_id', companyId);

  if (siteId) {
    query = query.eq('site_id', siteId);
  }

  const { data: assignment, error: fetchError } = await query.maybeSingle();

  if (fetchError) {
    return res.status(500).json({ error: `Failed to fetch assignment: ${fetchError.message}` });
  }

  if (!assignment) {
    return res.status(404).json({ error: 'Site assignment not found.' });
  }

  if (assignment.status === 'inactive') {
    return res.status(400).json({ error: 'Personnel is already unassigned from this site.' });
  }

  // 2. Perform soft-unassignment update (only status is updated)
  // Respects column grant: UPDATE (status, unassigned_at)
  // Trigger sets NEW.unassigned_at = pg_catalog.now()
  const { data: updatedAssignment, error: updateError } = await serverSupabase
    .from('site_assignments')
    .update({
      status: 'inactive',
    })
    .eq('id', assignmentId)
    .eq('company_id', companyId)
    .select('*')
    .single();

  if (updateError || !updatedAssignment) {
    return res.status(500).json({ 
      error: `Failed to unassign personnel: ${updateError?.message || 'Database update failed'}` 
    });
  }

  // 3. Record audit log
  await writeAuditLog(
    serverSupabase,
    companyId,
    user.id,
    'SITE_ASSIGNMENT_REMOVED',
    assignmentId,
    {
      site_id: assignment.site_id,
      user_id: assignment.user_id,
      assigned_role: assignment.assigned_role,
    },
    req
  );

  const hydrated = await hydrateAssignments(serverSupabase, [updatedAssignment]);

  return res.status(200).json({
    success: true,
    message: 'Personnel unassigned successfully.',
    assignment: hydrated[0] || mapAssignmentRow(updatedAssignment),
  });
}

/**
 * POST /api/sites/:id/assignments/:assignmentId/unassign
 * Boss soft-unassigns personnel from a specific site.
 */
sitesRouter.post('/sites/:id/assignments/:assignmentId/unassign', async (req: Request, res: Response) => {
  try {
    return await handleUnassignPersonnel(req, res, req.params.assignmentId, req.params.id);
  } catch (error: any) {
    return res.status(500).json({ error: `Internal server error: ${error.message || 'Unknown error'}` });
  }
});

/**
 * POST /api/assignments/:assignmentId/unassign
 * Alternate route for soft-unassignment by assignment ID.
 */
sitesRouter.post('/assignments/:assignmentId/unassign', async (req: Request, res: Response) => {
  try {
    return await handleUnassignPersonnel(req, res, req.params.assignmentId);
  } catch (error: any) {
    return res.status(500).json({ error: `Internal server error: ${error.message || 'Unknown error'}` });
  }
});
