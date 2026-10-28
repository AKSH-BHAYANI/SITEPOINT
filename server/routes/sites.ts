/**
 * SITEPOINT — Construction Site Management Route Handler
 * Phase: 3A (Site Management Foundation)
 * 
 * Strict Tenant Isolation & Least-Privilege Rules:
 * 1. Derives user identity and company solely from verified session tokens.
 * 2. Only active Company Bosses can create, edit, or archive construction sites.
 * 3. Fail-Closed: Project Managers and Site Engineers receive empty site lists
 *    until site assignments are implemented in Phase 3B.
 * 4. Hard deletion is forbidden; sites transition to 'archived'.
 * 5. Immutable site codes, companies, and creators are strictly enforced.
 * 6. Audit logs are written for SITE_CREATED, SITE_UPDATED, and SITE_ARCHIVED.
 */

import { Router, Request, Response } from 'express';
import { getServerSupabaseClient, isServerSupabaseConfigured } from '../lib/supabase.ts';
import { Site, SiteStatus } from '../../src/types/site.ts';

export const sitesRouter = Router();

type VerifySessionResult = 
  | { success: true; user: any; companyId: string; role: string; serverSupabase: any }
  | { success: false; error: string; status: number };

/**
 * Validates session bearer token and derives verified active membership.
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

/**
 * Safely writes security audit logs.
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
    // Non-fatal, audit log failure does not drop transaction if tables missing
    console.error(`[SITEPOINT] Failed to record audit log ${action}:`, err);
  }
}

/**
 * GET /api/sites
 * Lists company construction sites for the authenticated user.
 * Supports ?status=active|archived|all (default: 'all').
 * Fail-Closed: PM and SE receive empty list [] in Phase 3A.
 */
sitesRouter.get('/sites', async (req: Request, res: Response) => {
  try {
    const auth = await verifyActiveSession(req);
    if (!auth.success) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const { companyId, role, serverSupabase } = auth;

    // Fail-Closed: Non-Boss members have no site assignments in Phase 3A
    if (role !== 'boss') {
      return res.status(200).json({
        success: true,
        sites: [],
        notice: 'No sites assigned. Site assignments will be available in Phase 3B.'
      });
    }

    const statusParam = req.query.status as string | undefined;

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
 * Tenant-isolated and fail-closed for PM/SE in Phase 3A.
 */
sitesRouter.get('/sites/:id', async (req: Request, res: Response) => {
  try {
    const auth = await verifyActiveSession(req);
    if (!auth.success) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const { companyId, role, serverSupabase } = auth;
    const siteId = req.params.id;

    if (role !== 'boss') {
      return res.status(403).json({ error: 'Access denied. Site assignments are not yet active in Phase 3A.' });
    }

    const { data: site, error } = await serverSupabase
      .from('sites')
      .select('*')
      .eq('id', siteId)
      .maybeSingle();

    if (error) {
      return res.status(500).json({ error: `Failed to fetch site: ${error.message}` });
    }

    if (!site || site.company_id !== companyId) {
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
      return res.status(400).json({ error: 'Site is already archived.' });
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
      return res.status(500).json({ error: `Failed to archive site: ${updateError?.message || 'Database update failed'}` });
    }

    // Record audit log
    await writeAuditLog(
      serverSupabase,
      companyId,
      user.id,
      'SITE_ARCHIVED',
      siteId,
      { code: site.code, name: site.name },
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
