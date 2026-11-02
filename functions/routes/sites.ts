/**
 * SITEPOINT 2.0 — Construction Site Management & Assignments Route Handler (Hono)
 * Phase: Cloudflare Pages Migration
 */

import { Hono } from 'hono';
import { AppEnv } from '../lib/types.ts';
import { verifyActiveSession, writeAuditLog } from '../lib/auth-middleware.ts';
import { Site, SiteStatus, SiteAssignment, AssignmentStatus } from '../../src/types/site.ts';

export const sitesRoute = new Hono<AppEnv>();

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

async function hydrateAssignments(serverSupabase: any, assignments: any[]): Promise<SiteAssignment[]> {
  if (!assignments || assignments.length === 0) return [];

  const userIds = Array.from(new Set(assignments.map((a: any) => a.user_id)));
  const siteIds = Array.from(new Set(assignments.map((a: any) => a.site_id)));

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
 * GET /api/sites
 */
sitesRoute.get('/sites', async (c) => {
  try {
    const auth = await verifyActiveSession(c);
    if (!auth.success) {
      return c.json({ error: auth.error }, auth.status);
    }

    const { user, companyId, role, serverSupabase } = auth;
    const statusParam = c.req.query('status');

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
        return c.json({ error: `Failed to fetch sites: ${error.message}` }, 500);
      }

      return c.json({
        success: true,
        sites: (sites || []).map(mapSiteRow),
      }, 200);
    }

    // Role is PM or SE
    if (statusParam === 'archived') {
      return c.json({ success: true, sites: [] }, 200);
    }

    const { data: assignments, error: assignError } = await serverSupabase
      .from('site_assignments')
      .select('site_id')
      .eq('company_id', companyId)
      .eq('user_id', user.id)
      .eq('status', 'active');

    if (assignError) {
      return c.json({ error: `Failed to fetch site assignments: ${assignError.message}` }, 500);
    }

    if (!assignments || assignments.length === 0) {
      return c.json({ success: true, sites: [] }, 200);
    }

    const siteIds = assignments.map((a: any) => a.site_id);
    const { data: sites, error: sitesError } = await serverSupabase
      .from('sites')
      .select('*')
      .eq('company_id', companyId)
      .eq('status', 'active')
      .in('id', siteIds)
      .order('created_at', { ascending: false });

    if (sitesError) {
      return c.json({ error: `Failed to fetch sites: ${sitesError.message}` }, 500);
    }

    return c.json({
      success: true,
      sites: (sites || []).map(mapSiteRow),
    }, 200);
  } catch (error: any) {
    return c.json({ error: `Internal server error: ${error.message || 'Unknown error'}` }, 500);
  }
});

/**
 * POST /api/sites
 */
sitesRoute.post('/sites', async (c) => {
  try {
    const auth = await verifyActiveSession(c);
    if (!auth.success) {
      return c.json({ error: auth.error }, auth.status);
    }

    const { user, companyId, role, serverSupabase } = auth;

    if (role !== 'boss') {
      return c.json({ error: 'Access denied. Only Company Boss can create construction sites.' }, 403);
    }

    const body = await c.req.json().catch(() => ({}));
    const { name, code, location, description } = body;

    if (!name || typeof name !== 'string' || name.trim().length < 2) {
      return c.json({ error: 'Site name must be at least 2 characters.' }, 400);
    }

    if (!code || typeof code !== 'string' || code.trim().length < 2 || code.trim().length > 20) {
      return c.json({ error: 'Site code must be between 2 and 20 characters.' }, 400);
    }

    const cleanCode = code.trim().toUpperCase();
    if (!/^[A-Z0-9_-]+$/.test(cleanCode)) {
      return c.json({ error: 'Site code may only contain uppercase letters, numbers, hyphens, and underscores.' }, 400);
    }

    const { data: existingCode } = await serverSupabase
      .from('sites')
      .select('id')
      .eq('company_id', companyId)
      .eq('code', cleanCode)
      .maybeSingle();

    if (existingCode) {
      return c.json({ error: `A site with code '${cleanCode}' already exists in your company.` }, 409);
    }

    const { data: newSite, error: insertError } = await serverSupabase
      .from('sites')
      .insert({
        company_id: companyId,
        name: name.trim(),
        code: cleanCode,
        location: location ? String(location).trim() : null,
        description: description ? String(description).trim() : null,
        created_by: user.id,
        status: 'active',
      })
      .select('*')
      .single();

    if (insertError || !newSite) {
      return c.json({ error: `Failed to create site: ${insertError?.message || 'Database error'}` }, 500);
    }

    await writeAuditLog(
      serverSupabase,
      companyId,
      user.id,
      'SITE_CREATED',
      newSite.id,
      { code: cleanCode, name: name.trim() },
      c
    );

    return c.json({
      success: true,
      message: 'Construction site created successfully.',
      site: mapSiteRow(newSite),
    }, 201);
  } catch (error: any) {
    return c.json({ error: `Internal server error: ${error.message || 'Unknown error'}` }, 500);
  }
});

/**
 * GET /api/sites/:id
 */
sitesRoute.get('/sites/:id', async (c) => {
  try {
    const auth = await verifyActiveSession(c);
    if (!auth.success) {
      return c.json({ error: auth.error }, auth.status);
    }

    const { user, companyId, role, serverSupabase } = auth;
    const siteId = c.req.param('id');

    if (role === 'boss') {
      const { data: site, error } = await serverSupabase
        .from('sites')
        .select('*')
        .eq('id', siteId)
        .eq('company_id', companyId)
        .maybeSingle();

      if (error) {
        return c.json({ error: `Failed to fetch site: ${error.message}` }, 500);
      }

      if (!site) {
        return c.json({ error: 'Site not found.' }, 404);
      }

      return c.json({
        success: true,
        site: mapSiteRow(site),
      }, 200);
    }

    // For PM / SE
    const { data: site, error: siteError } = await serverSupabase
      .from('sites')
      .select('*')
      .eq('id', siteId)
      .eq('company_id', companyId)
      .eq('status', 'active')
      .maybeSingle();

    if (siteError) {
      return c.json({ error: `Failed to fetch site: ${siteError.message}` }, 500);
    }

    if (!site) {
      return c.json({ error: 'Site not found.' }, 404);
    }

    const { data: assignment, error: assignError } = await serverSupabase
      .from('site_assignments')
      .select('id')
      .eq('company_id', companyId)
      .eq('site_id', siteId)
      .eq('user_id', user.id)
      .eq('status', 'active')
      .maybeSingle();

    if (assignError) {
      return c.json({ error: `Failed to verify assignment: ${assignError.message}` }, 500);
    }

    if (!assignment) {
      return c.json({ error: 'Site not found.' }, 404);
    }

    return c.json({
      success: true,
      site: mapSiteRow(site),
    }, 200);
  } catch (error: any) {
    return c.json({ error: `Internal server error: ${error.message || 'Unknown error'}` }, 500);
  }
});

/**
 * PATCH /api/sites/:id
 */
sitesRoute.patch('/sites/:id', async (c) => {
  try {
    const auth = await verifyActiveSession(c);
    if (!auth.success) {
      return c.json({ error: auth.error }, auth.status);
    }

    const { user, companyId, role, serverSupabase } = auth;
    const siteId = c.req.param('id');

    if (role !== 'boss') {
      return c.json({ error: 'Access denied. Only Company Boss can update construction sites.' }, 403);
    }

    const body = await c.req.json().catch(() => ({}));
    const { name, location, description, code, company_id, created_by } = body;

    if (code !== undefined || company_id !== undefined || created_by !== undefined) {
      return c.json({ error: 'Site code, company, and creator are immutable and cannot be changed.' }, 400);
    }

    const { data: site, error: fetchError } = await serverSupabase
      .from('sites')
      .select('*')
      .eq('id', siteId)
      .maybeSingle();

    if (fetchError) {
      return c.json({ error: `Failed to fetch site: ${fetchError.message}` }, 500);
    }

    if (!site || site.company_id !== companyId) {
      return c.json({ error: 'Site not found.' }, 404);
    }

    if (site.status === 'archived') {
      return c.json({ error: 'Archived sites cannot be edited.' }, 400);
    }

    const updatePayload: Record<string, any> = {};

    if (name !== undefined) {
      if (typeof name !== 'string' || name.trim().length < 2) {
        return c.json({ error: 'Site name must be at least 2 characters.' }, 400);
      }
      updatePayload.name = name.trim();
    }

    if (location !== undefined) {
      updatePayload.location = location ? String(location).trim() : null;
    }

    if (description !== undefined) {
      updatePayload.description = description ? String(description).trim() : null;
    }

    if (Object.keys(updatePayload).length === 0) {
      return c.json({ error: 'No valid fields provided for update.' }, 400);
    }

    const { data: updatedSite, error: updateError } = await serverSupabase
      .from('sites')
      .update(updatePayload)
      .eq('id', siteId)
      .eq('company_id', companyId)
      .select('*')
      .single();

    if (updateError || !updatedSite) {
      return c.json({ error: `Failed to update site: ${updateError?.message || 'Database update failed'}` }, 500);
    }

    await writeAuditLog(
      serverSupabase,
      companyId,
      user.id,
      'SITE_UPDATED',
      siteId,
      { updated_fields: Object.keys(updatePayload) },
      c
    );

    return c.json({
      success: true,
      message: 'Construction site updated successfully.',
      site: mapSiteRow(updatedSite),
    }, 200);
  } catch (error: any) {
    return c.json({ error: `Internal server error: ${error.message || 'Unknown error'}` }, 500);
  }
});

/**
 * POST /api/sites/:id/archive (R-01 Safe Site Archival)
 */
sitesRoute.post('/sites/:id/archive', async (c) => {
  try {
    const auth = await verifyActiveSession(c);
    if (!auth.success) {
      return c.json({ error: auth.error }, auth.status);
    }

    const { user, companyId, role, serverSupabase } = auth;
    const siteId = c.req.param('id');

    if (role !== 'boss') {
      return c.json({ error: 'Access denied. Only Company Boss can archive construction sites.' }, 403);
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
            return c.json(rpcResult, 409);
          }
          if (rpcResult.code === 'SITE_NOT_FOUND') {
            return c.json({ error: rpcResult.error }, 404);
          }
          if (rpcResult.code === 'SITE_ALREADY_ARCHIVED') {
            return c.json({ error: rpcResult.error }, 400);
          }
          return c.json({ error: rpcResult.error || 'Failed to archive site.' }, 400);
        }

        return c.json({
          success: true,
          message: 'Construction site successfully archived.',
          site: mapSiteRow(rpcResult.site),
        }, 200);
      }
    } catch {
      // Fall through to server-side check
    }

    // Fallback: server-level transactional inspection
    const { data: site, error: fetchError } = await serverSupabase
      .from('sites')
      .select('*')
      .eq('id', siteId)
      .maybeSingle();

    if (fetchError) {
      return c.json({ error: `Failed to fetch site: ${fetchError.message}` }, 500);
    }

    if (!site || site.company_id !== companyId) {
      return c.json({ error: 'Site not found.' }, 404);
    }

    if (site.status === 'archived') {
      return c.json({ error: 'Site is already archived.' }, 400);
    }

    const blockers: Record<string, { count: number; message: string }> = {};
    const instructions: string[] = [];

    // Category A: In-transit transfers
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

    // Category B: Positive remaining inventory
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

    // Category D: Active deployed equipment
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

    if (Object.keys(blockers).length > 0) {
      return c.json({
        error: 'Cannot archive construction site with active dependencies.',
        code: 'SITE_ARCHIVAL_BLOCKED',
        blockers,
        instructions,
      }, 409);
    }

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
      return c.json({ error: `Failed to archive site: ${updateError?.message || 'Database update failed'}` }, 500);
    }

    await writeAuditLog(
      serverSupabase,
      companyId,
      user.id,
      'SITE_ARCHIVED',
      siteId,
      { code: site.code, name: site.name, safeguards_verified: true },
      c
    );

    return c.json({
      success: true,
      message: 'Construction site successfully archived.',
      site: mapSiteRow(archivedSite),
    }, 200);
  } catch (error: any) {
    return c.json({ error: `Internal server error: ${error.message || 'Unknown error'}` }, 500);
  }
});

/**
 * PATCH /api/company/members/:userId/status (R-03)
 */
sitesRoute.patch('/company/members/:userId/status', async (c) => {
  try {
    const auth = await verifyActiveSession(c);
    if (!auth.success) {
      return c.json({ error: auth.error }, auth.status);
    }

    const { user, companyId, role, serverSupabase } = auth;
    const targetUserId = c.req.param('userId');
    const body = await c.req.json().catch(() => ({}));
    const { status } = body;

    if (role !== 'boss') {
      return c.json({ error: 'Access denied. Only Company Boss can manage member status.' }, 403);
    }

    if (!status || (status !== 'active' && status !== 'deactivated' && status !== 'inactive')) {
      return c.json({ error: 'Invalid status. Must be "active" or "deactivated".' }, 400);
    }

    const { data: member, error: memberErr } = await serverSupabase
      .from('company_members')
      .select('*')
      .eq('user_id', targetUserId)
      .eq('company_id', companyId)
      .maybeSingle();

    if (memberErr || !member) {
      return c.json({ error: 'Company member not found.' }, 404);
    }

    if (member.role === 'boss') {
      return c.json({ error: 'Cannot deactivate Company Boss.' }, 400);
    }

    const normalizedStatus = status === 'active' ? 'active' : 'deactivated';

    const { data: updatedMember, error: updateErr } = await serverSupabase
      .from('company_members')
      .update({ status: normalizedStatus })
      .eq('user_id', targetUserId)
      .eq('company_id', companyId)
      .select('*')
      .single();

    if (updateErr) {
      return c.json({ error: `Failed to update member status: ${updateErr.message}` }, 500);
    }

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
        c
      );
    } else {
      await writeAuditLog(
        serverSupabase,
        companyId,
        user.id,
        'MEMBER_REACTIVATED',
        targetUserId,
        { previousStatus: member.status, newStatus: normalizedStatus },
        c
      );
    }

    return c.json({
      success: true,
      message: `Member ${normalizedStatus === 'active' ? 'reactivated' : 'deactivated'} successfully.`,
      member: updatedMember,
    }, 200);
  } catch (error: any) {
    return c.json({ error: `Internal server error: ${error.message || 'Unknown error'}` }, 500);
  }
});

/**
 * Assignable members list
 */
const getAssignableMembersHandler = async (c: any) => {
  try {
    const auth = await verifyActiveSession(c);
    if (!auth.success) {
      return c.json({ error: auth.error }, auth.status);
    }

    const { companyId, role, serverSupabase } = auth;

    if (role !== 'boss') {
      return c.json({ error: 'Access denied. Only Company Boss can view assignable personnel.' }, 403);
    }

    const { data: members, error: memberError } = await serverSupabase
      .from('company_members')
      .select('user_id, role, status')
      .eq('company_id', companyId)
      .eq('status', 'active')
      .in('role', ['project_manager', 'site_engineer']);

    if (memberError) {
      return c.json({ error: `Failed to fetch company members: ${memberError.message}` }, 500);
    }

    if (!members || members.length === 0) {
      return c.json({ success: true, members: [] }, 200);
    }

    const userIds = members.map((m: any) => m.user_id);
    const { data: profiles, error: profileError } = await serverSupabase
      .from('user_profiles')
      .select('id, full_name, login_identifier')
      .in('id', userIds);

    if (profileError) {
      return c.json({ error: `Failed to fetch member profiles: ${profileError.message}` }, 500);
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

    return c.json({ success: true, members: result }, 200);
  } catch (error: any) {
    return c.json({ error: `Internal server error: ${error.message || 'Unknown error'}` }, 500);
  }
};

sitesRoute.get('/company/assignable-members', getAssignableMembersHandler);
sitesRoute.get('/sites/assignable-members', getAssignableMembersHandler);

/**
 * GET /api/sites/:id/assignments
 */
sitesRoute.get('/sites/:id/assignments', async (c) => {
  try {
    const auth = await verifyActiveSession(c);
    if (!auth.success) {
      return c.json({ error: auth.error }, auth.status);
    }

    const { user, companyId, role, serverSupabase } = auth;
    const siteId = c.req.param('id');
    const statusParam = c.req.query('status');

    const { data: site, error: siteError } = await serverSupabase
      .from('sites')
      .select('id, name, code, status, company_id')
      .eq('id', siteId)
      .eq('company_id', companyId)
      .maybeSingle();

    if (siteError) {
      return c.json({ error: `Failed to verify site: ${siteError.message}` }, 500);
    }

    if (!site) {
      return c.json({ error: 'Site not found.' }, 404);
    }

    if (role !== 'boss') {
      if (site.status !== 'active') {
        return c.json({ error: 'Site not found.' }, 404);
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
        return c.json({ error: `Failed to verify site access: ${assignCheckError.message}` }, 500);
      }

      if (!callerAssignment) {
        return c.json({ error: 'Site not found.' }, 404);
      }
    }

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
      query = query.eq('status', 'active');
    }

    const { data: assignments, error: queryError } = await query.order('created_at', { ascending: false });

    if (queryError) {
      return c.json({ error: `Failed to fetch assignments: ${queryError.message}` }, 500);
    }

    const hydrated = await hydrateAssignments(serverSupabase, assignments || []);

    return c.json({
      success: true,
      assignments: hydrated,
    }, 200);
  } catch (error: any) {
    return c.json({ error: `Internal server error: ${error.message || 'Unknown error'}` }, 500);
  }
});

/**
 * GET /api/assignments
 */
sitesRoute.get('/assignments', async (c) => {
  try {
    const auth = await verifyActiveSession(c);
    if (!auth.success) {
      return c.json({ error: auth.error }, auth.status);
    }

    const { companyId, role, serverSupabase } = auth;

    if (role !== 'boss') {
      return c.json({ error: 'Access denied. Only Company Boss can view all company assignments.' }, 403);
    }

    const siteIdParam = c.req.query('site_id');
    const statusParam = c.req.query('status');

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
      return c.json({ error: `Failed to fetch assignments: ${queryError.message}` }, 500);
    }

    const hydrated = await hydrateAssignments(serverSupabase, assignments || []);

    return c.json({
      success: true,
      assignments: hydrated,
    }, 200);
  } catch (error: any) {
    return c.json({ error: `Internal server error: ${error.message || 'Unknown error'}` }, 500);
  }
});

async function handleCreateAssignmentHono(c: any, targetSiteId: string) {
  const auth = await verifyActiveSession(c);
  if (!auth.success) {
    return c.json({ error: auth.error }, auth.status);
  }

  const { user, companyId, role, serverSupabase } = auth;

  if (role !== 'boss') {
    return c.json({ error: 'Access denied. Only Company Boss can assign personnel to sites.' }, 403);
  }

  const body = await c.req.json().catch(() => ({}));
  const { userId, assignedRole } = body;

  if (!userId || typeof userId !== 'string' || userId.trim().length === 0) {
    return c.json({ error: 'Target userId is required.' }, 400);
  }
  const targetUserId = userId.trim();

  const { data: site, error: siteError } = await serverSupabase
    .from('sites')
    .select('id, name, code, status, company_id')
    .eq('id', targetSiteId)
    .eq('company_id', companyId)
    .maybeSingle();

  if (siteError) {
    return c.json({ error: `Failed to verify site: ${siteError.message}` }, 500);
  }

  if (!site) {
    return c.json({ error: 'Site not found.' }, 404);
  }

  if (site.status === 'archived') {
    return c.json({ error: 'Cannot assign personnel to an archived construction site.' }, 400);
  }

  const { data: member, error: memberError } = await serverSupabase
    .from('company_members')
    .select('user_id, role, status, company_id')
    .eq('user_id', targetUserId)
    .eq('company_id', companyId)
    .maybeSingle();

  if (memberError) {
    return c.json({ error: `Failed to verify member: ${memberError.message}` }, 500);
  }

  if (!member || member.status !== 'active') {
    return c.json({ error: 'Target user is not an active member of your company.' }, 400);
  }

  if (member.role !== 'project_manager' && member.role !== 'site_engineer') {
    return c.json({ error: 'Only Project Managers and Site Engineers can be assigned to sites.' }, 400);
  }

  if (assignedRole && assignedRole !== member.role) {
    return c.json({ 
      error: `Requested assignment role "${assignedRole}" does not match user's company role "${member.role}".`,
    }, 400);
  }

  const resolvedRole = member.role;

  const { data: existingAssignment, error: existingError } = await serverSupabase
    .from('site_assignments')
    .select('id')
    .eq('site_id', targetSiteId)
    .eq('user_id', targetUserId)
    .eq('status', 'active')
    .maybeSingle();

  if (existingError) {
    return c.json({ error: `Failed to check existing assignments: ${existingError.message}` }, 500);
  }

  if (existingAssignment) {
    return c.json({ 
      error: 'Target user already has an active assignment to this site.',
    }, 409);
  }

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
      return c.json({ error: 'Target user already has an active assignment to this site.' }, 409);
    }
    return c.json({ error: `Failed to create site assignment: ${insertError.message}` }, 500);
  }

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
    c
  );

  const hydrated = await hydrateAssignments(serverSupabase, [newAssignment]);

  return c.json({
    success: true,
    message: 'Personnel assigned to site successfully.',
    assignment: hydrated[0] || mapAssignmentRow(newAssignment),
  }, 201);
}

sitesRoute.post('/sites/:id/assignments', async (c) => {
  return handleCreateAssignmentHono(c, c.req.param('id'));
});

sitesRoute.post('/assignments', async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const siteId = body?.siteId;
  if (!siteId || typeof siteId !== 'string') {
    return c.json({ error: 'siteId is required in request body.' }, 400);
  }
  return handleCreateAssignmentHono(c, siteId.trim());
});

async function handleUnassignPersonnelHono(c: any, assignmentId: string, siteId?: string) {
  const auth = await verifyActiveSession(c);
  if (!auth.success) {
    return c.json({ error: auth.error }, auth.status);
  }

  const { user, companyId, role, serverSupabase } = auth;

  if (role !== 'boss') {
    return c.json({ error: 'Access denied. Only Company Boss can unassign personnel.' }, 403);
  }

  if (!assignmentId) {
    return c.json({ error: 'Assignment ID is required.' }, 400);
  }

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
    return c.json({ error: `Failed to fetch assignment: ${fetchError.message}` }, 500);
  }

  if (!assignment) {
    return c.json({ error: 'Site assignment not found.' }, 404);
  }

  if (assignment.status === 'inactive') {
    return c.json({ error: 'Personnel is already unassigned from this site.' }, 400);
  }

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
    return c.json({ 
      error: `Failed to unassign personnel: ${updateError?.message || 'Database update failed'}`,
    }, 500);
  }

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
    c
  );

  const hydrated = await hydrateAssignments(serverSupabase, [updatedAssignment]);

  return c.json({
    success: true,
    message: 'Personnel unassigned successfully.',
    assignment: hydrated[0] || mapAssignmentRow(updatedAssignment),
  }, 200);
}

sitesRoute.post('/sites/:id/assignments/:assignmentId/unassign', async (c) => {
  return handleUnassignPersonnelHono(c, c.req.param('assignmentId'), c.req.param('id'));
});

sitesRoute.post('/assignments/:assignmentId/unassign', async (c) => {
  return handleUnassignPersonnelHono(c, c.req.param('assignmentId'));
});
