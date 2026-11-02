/**
 * SITEPOINT — Phase 5B: Materials Management Foundation Route Handler (Hono on Cloudflare)
 * (Material Requests, Multi-Truck Transfers, Dispatch, Partial Receipts & Staged Evidence)
 */

import { Hono } from 'hono';
import { AppEnv } from '../lib/types.ts';
import { 
  verifyActiveSession, 
  writeAuditLog, 
  verifyCallerSiteAccess 
} from '../lib/auth-middleware.ts';
import { 
  dispatchNotifications, 
  getCompanyBosses, 
  getSiteProjectManagers, 
  getSiteAssignedCrew 
} from '../lib/notificationService.ts';

export const materialsLogisticsRoute = new Hono<AppEnv>();

// ==============================================================================
// 1. MATERIAL REQUESTS
// ==============================================================================

/**
 * GET /api/materials/requests
 * Lists material requisitions for the caller's company.
 */
materialsLogisticsRoute.get('/materials/requests', async (c) => {
  try {
    const auth = await verifyActiveSession(c);
    if (!auth.success) {
      return c.json({ error: auth.error }, auth.status as any);
    }

    const { user, companyId, role, serverSupabase } = auth;
    const siteId = c.req.query('siteId');
    const status = c.req.query('status');
    const page = c.req.query('page') || '1';
    const limit = c.req.query('limit') || '50';

    const parsedLimit = Math.min(Math.max(parseInt(limit as string, 10) || 50, 1), 100);
    const parsedPage = Math.max(parseInt(page as string, 10) || 1, 1);
    const offset = (parsedPage - 1) * parsedLimit;

    if (siteId && typeof siteId === 'string') {
      const access = await verifyCallerSiteAccess(serverSupabase, companyId, user.id, role, siteId);
      if (!access.hasAccess) {
        return c.json({ error: access.error }, access.statusCode as any);
      }
    } else if (role !== 'boss') {
      const { data: assignments } = await serverSupabase
        .from('site_assignments')
        .select('site_id')
        .eq('company_id', companyId)
        .eq('user_id', user.id)
        .eq('status', 'active');

      const assignedSiteIds = (assignments || []).map((a: any) => a.site_id);
      if (assignedSiteIds.length === 0) {
        return c.json({ success: true, requests: [], total: 0 }, 200);
      }
    }

    let query = serverSupabase
      .from('material_requests')
      .select(`
        id,
        company_id,
        request_number,
        site_id,
        status,
        urgency,
        required_by_date,
        notes,
        created_by,
        submitted_at,
        approved_by,
        approved_at,
        rejected_by,
        rejected_at,
        rejection_reason,
        archived_at,
        archived_by,
        created_at,
        updated_at,
        sites:site_id (
          id,
          name,
          code
        ),
        material_request_items (
          id,
          company_id,
          request_id,
          material_item_id,
          requested_quantity,
          approved_quantity,
          reserved_in_flight_quantity,
          fulfilled_quantity,
          created_at,
          updated_at,
          material_items:material_item_id (
            id,
            material_code,
            name,
            unit,
            category
          )
        )
      `, { count: 'exact' })
      .eq('company_id', companyId)
      .order('created_at', { ascending: false })
      .range(offset, offset + parsedLimit - 1);

    if (siteId && typeof siteId === 'string') {
      query = query.eq('site_id', siteId);
    } else if (role !== 'boss') {
      const { data: assignments } = await serverSupabase
        .from('site_assignments')
        .select('site_id')
        .eq('company_id', companyId)
        .eq('user_id', user.id)
        .eq('status', 'active');

      const assignedSiteIds = (assignments || []).map((a: any) => a.site_id);
      query = query.in('site_id', assignedSiteIds);
    }

    if (status && typeof status === 'string' && status !== 'ALL') {
      query = query.eq('status', status);
    }

    const { data: rows, count, error } = await query;
    if (error) {
      return c.json({ error: `Failed to load material requests: ${error.message}` }, 500);
    }

    return c.json({
      success: true,
      requests: rows || [],
      total: count || 0,
      page: parsedPage,
      limit: parsedLimit,
    }, 200);
  } catch (error: any) {
    return c.json({ error: `Internal server error: ${error.message || 'Unknown error'}` }, 500);
  }
});

/**
 * GET /api/materials/requests/:id
 * Retrieves full details for a single material request.
 */
materialsLogisticsRoute.get('/materials/requests/:id', async (c) => {
  try {
    const auth = await verifyActiveSession(c);
    if (!auth.success) {
      return c.json({ error: auth.error }, auth.status as any);
    }

    const { user, companyId, role, serverSupabase } = auth;
    const id = c.req.param('id');

    const { data: request, error } = await serverSupabase
      .from('material_requests')
      .select(`
        *,
        sites:site_id (id, name, code),
        material_request_items (
          *,
          material_items:material_item_id (*)
        ),
        material_request_activity_log (
          *
        )
      `)
      .eq('id', id)
      .eq('company_id', companyId)
      .maybeSingle();

    if (error || !request) {
      return c.json({ error: 'Material request not found.' }, 404);
    }

    const access = await verifyCallerSiteAccess(serverSupabase, companyId, user.id, role, request.site_id);
    if (!access.hasAccess) {
      return c.json({ error: access.error }, access.statusCode as any);
    }

    return c.json({ success: true, request }, 200);
  } catch (error: any) {
    return c.json({ error: `Internal server error: ${error.message || 'Unknown error'}` }, 500);
  }
});

/**
 * POST /api/materials/requests
 * Creates a material request in DRAFT status via atomic database RPC.
 */
materialsLogisticsRoute.post('/materials/requests', async (c) => {
  try {
    const auth = await verifyActiveSession(c);
    if (!auth.success) {
      return c.json({ error: auth.error }, auth.status as any);
    }

    const { user, companyId, role, serverSupabase } = auth;
    const body = await c.req.json().catch(() => ({}));
    const { siteId, requiredByDate, urgency = 'ROUTINE', notes, items, idempotencyKey } = body;

    if (!siteId || typeof siteId !== 'string') {
      return c.json({ error: 'siteId is required.' }, 400);
    }

    if (!requiredByDate || typeof requiredByDate !== 'string') {
      return c.json({ error: 'requiredByDate is required (YYYY-MM-DD).' }, 400);
    }

    if (!['LOW', 'ROUTINE', 'URGENT', 'CRITICAL'].includes(urgency)) {
      return c.json({ error: 'Urgency must be LOW, ROUTINE, URGENT, or CRITICAL.' }, 400);
    }

    if (!items || !Array.isArray(items) || items.length === 0) {
      return c.json({ error: 'At least one material line item is required.' }, 400);
    }

    if (!idempotencyKey || typeof idempotencyKey !== 'string') {
      return c.json({ error: 'idempotencyKey is required.' }, 400);
    }

    const formattedItems = [];
    for (const item of items) {
      const { materialItemId, requestedQuantity } = item;
      const qty = typeof requestedQuantity === 'number' ? requestedQuantity : parseFloat(requestedQuantity);
      if (!materialItemId || isNaN(qty) || qty <= 0) {
        return c.json({ error: 'Each item must have a valid materialItemId and quantity > 0.' }, 400);
      }
      formattedItems.push({
        material_item_id: materialItemId,
        quantity: qty,
      });
    }

    const access = await verifyCallerSiteAccess(serverSupabase, companyId, user.id, role, siteId);
    if (!access.hasAccess) {
      return c.json({ error: access.error }, access.statusCode as any);
    }

    if (access.site?.status === 'archived') {
      return c.json({ error: 'Cannot create material request for an archived site.' }, 400);
    }

    const { data: rpcResult, error: rpcError } = await serverSupabase.rpc(
      'create_material_request_atomic',
      {
        p_company_id: companyId,
        p_site_id: siteId,
        p_required_by_date: requiredByDate,
        p_urgency: urgency,
        p_notes: notes?.trim() || null,
        p_items: formattedItems,
        p_idempotency_key: idempotencyKey.trim(),
        p_actor_id: user.id,
      }
    );

    if (rpcError) {
      const msg = rpcError.message;
      const status = msg.includes('IDEMPOTENCY_KEY_CONFLICT') ? 409
        : (msg.includes('FORBIDDEN') ? 403 : (msg.includes('MATERIAL_NOT_FOUND') ? 404 : 400));
      return c.json({ error: `Failed to create material request: ${msg}` }, status as any);
    }

    await writeAuditLog(
      serverSupabase,
      companyId,
      user.id,
      'MATERIAL_REQUEST_CREATED',
      rpcResult.request_id,
      { siteId, requestNumber: rpcResult.request_number, itemCount: formattedItems.length },
      c
    );

    return c.json({
      success: true,
      request: rpcResult,
    }, 201);
  } catch (error: any) {
    return c.json({ error: `Internal server error: ${error.message || 'Unknown error'}` }, 500);
  }
});

/**
 * POST /api/materials/requests/:id/submit
 * Submits a draft material request for manager review.
 */
materialsLogisticsRoute.post('/materials/requests/:id/submit', async (c) => {
  try {
    const auth = await verifyActiveSession(c);
    if (!auth.success) {
      return c.json({ error: auth.error }, auth.status as any);
    }

    const { user, companyId, role, serverSupabase } = auth;
    const id = c.req.param('id');
    const body = await c.req.json().catch(() => ({}));
    const { idempotencyKey, notes } = body;

    if (!idempotencyKey || typeof idempotencyKey !== 'string') {
      return c.json({ error: 'idempotencyKey is required.' }, 400);
    }

    const { data: existing, error: fetchError } = await serverSupabase
      .from('material_requests')
      .select('id, site_id, status, company_id, request_number, created_by')
      .eq('id', id)
      .eq('company_id', companyId)
      .maybeSingle();

    if (fetchError || !existing) {
      return c.json({ error: 'Material request not found.' }, 404);
    }

    const access = await verifyCallerSiteAccess(serverSupabase, companyId, user.id, role, existing.site_id);
    if (!access.hasAccess) {
      return c.json({ error: access.error }, access.statusCode as any);
    }

    const { data: rpcResult, error: rpcError } = await serverSupabase.rpc(
      'submit_material_request_atomic',
      {
        p_company_id: companyId,
        p_request_id: id,
        p_idempotency_key: idempotencyKey.trim(),
        p_notes: notes?.trim() || null,
        p_actor_id: user.id,
      }
    );

    if (rpcError) {
      const msg = rpcError.message;
      const status = msg.includes('IDEMPOTENCY_KEY_CONFLICT') ? 409
        : (msg.includes('FORBIDDEN') ? 403 : 400);
      return c.json({ error: `Failed to submit material request: ${msg}` }, status as any);
    }

    await writeAuditLog(
      serverSupabase,
      companyId,
      user.id,
      'MATERIAL_REQUEST_SUBMITTED',
      id,
      { siteId: existing.site_id },
      c
    );

    return c.json({ success: true, request: rpcResult }, 200);
  } catch (error: any) {
    return c.json({ error: `Internal server error: ${error.message || 'Unknown error'}` }, 500);
  }
});

/**
 * POST /api/materials/requests/:id/approve
 * Approves (or partially approves) a submitted material request.
 */
materialsLogisticsRoute.post('/materials/requests/:id/approve', async (c) => {
  try {
    const auth = await verifyActiveSession(c);
    if (!auth.success) {
      return c.json({ error: auth.error }, auth.status as any);
    }

    const { user, companyId, role, serverSupabase } = auth;
    const id = c.req.param('id');
    const body = await c.req.json().catch(() => ({}));
    const { idempotencyKey, approvedItems } = body;

    if (role !== 'boss' && role !== 'project_manager') {
      return c.json({ 
        error: 'Access denied. Only Company Boss and Project Managers can approve material requests.' 
      }, 403);
    }

    if (!idempotencyKey || typeof idempotencyKey !== 'string') {
      return c.json({ error: 'idempotencyKey is required.' }, 400);
    }

    if (!approvedItems || !Array.isArray(approvedItems) || approvedItems.length === 0) {
      return c.json({ error: 'approvedItems array is required.' }, 400);
    }

    const formattedApproved = [];
    for (const item of approvedItems) {
      const { request_item_id, requestItemId, approved_quantity, approvedQuantity } = item;
      const itemId = request_item_id || requestItemId;
      const qty = typeof approved_quantity === 'number' ? approved_quantity : (
        typeof approvedQuantity === 'number' ? approvedQuantity : parseFloat(approved_quantity || approvedQuantity)
      );

      if (!itemId || isNaN(qty) || qty < 0) {
        return c.json({ error: 'Each approved item must have a valid request_item_id and approved_quantity >= 0.' }, 400);
      }

      formattedApproved.push({
        request_item_id: itemId,
        approved_quantity: qty,
      });
    }

    const { data: existing, error: fetchError } = await serverSupabase
      .from('material_requests')
      .select('id, site_id, status, company_id, request_number, created_by')
      .eq('id', id)
      .eq('company_id', companyId)
      .maybeSingle();

    if (fetchError || !existing) {
      return c.json({ error: 'Material request not found.' }, 404);
    }

    const access = await verifyCallerSiteAccess(serverSupabase, companyId, user.id, role, existing.site_id);
    if (!access.hasAccess) {
      return c.json({ error: access.error }, access.statusCode as any);
    }

    const { data: rpcResult, error: rpcError } = await serverSupabase.rpc(
      'approve_material_request_atomic',
      {
        p_company_id: companyId,
        p_request_id: id,
        p_idempotency_key: idempotencyKey.trim(),
        p_approved_items: formattedApproved,
        p_actor_id: user.id,
      }
    );

    if (rpcError) {
      const msg = rpcError.message;
      const status = msg.includes('IDEMPOTENCY_KEY_CONFLICT') ? 409
        : (msg.includes('FORBIDDEN') ? 403 : 400);
      return c.json({ error: `Failed to approve material request: ${msg}` }, status as any);
    }

    await writeAuditLog(
      serverSupabase,
      companyId,
      user.id,
      'MATERIAL_REQUEST_APPROVED',
      id,
      { siteId: existing.site_id, approvedStatus: rpcResult?.status },
      c
    );

    const reqNum = existing.request_number || rpcResult?.request_number || 'Req';
    await dispatchNotifications({
      serverSupabase,
      companyId,
      siteId: existing.site_id,
      eventType: 'MATERIAL_REQUEST_APPROVED',
      title: `Material Request Approved: ${reqNum}`,
      message: `Request ${reqNum} was approved.`,
      entityType: 'material_request',
      entityId: id,
      targetRoute: `/materials?tab=requests&id=${id}`,
      recipientUserIds: [existing.created_by],
      actorId: user.id,
      dedupKeyPrefix: `MATERIAL_REQUEST_APPROVED:${id}`,
    }).catch(console.warn);

    return c.json({ success: true, request: rpcResult }, 200);
  } catch (error: any) {
    return c.json({ error: `Internal server error: ${error.message || 'Unknown error'}` }, 500);
  }
});

/**
 * POST /api/materials/requests/:id/reject
 * Rejects a submitted material request.
 */
materialsLogisticsRoute.post('/materials/requests/:id/reject', async (c) => {
  try {
    const auth = await verifyActiveSession(c);
    if (!auth.success) {
      return c.json({ error: auth.error }, auth.status as any);
    }

    const { user, companyId, role, serverSupabase } = auth;
    const id = c.req.param('id');
    const body = await c.req.json().catch(() => ({}));
    const { idempotencyKey, rejectionReason } = body;

    if (role !== 'boss' && role !== 'project_manager') {
      return c.json({ 
        error: 'Access denied. Only Company Boss and Project Managers can reject material requests.' 
      }, 403);
    }

    if (!idempotencyKey || typeof idempotencyKey !== 'string') {
      return c.json({ error: 'idempotencyKey is required.' }, 400);
    }

    if (!rejectionReason || typeof rejectionReason !== 'string' || rejectionReason.trim().length < 2) {
      return c.json({ error: 'A valid rejectionReason is required (min 2 characters).' }, 400);
    }

    const { data: existing, error: fetchError } = await serverSupabase
      .from('material_requests')
      .select('id, site_id, status, company_id, request_number, created_by')
      .eq('id', id)
      .eq('company_id', companyId)
      .maybeSingle();

    if (fetchError || !existing) {
      return c.json({ error: 'Material request not found.' }, 404);
    }

    const access = await verifyCallerSiteAccess(serverSupabase, companyId, user.id, role, existing.site_id);
    if (!access.hasAccess) {
      return c.json({ error: access.error }, access.statusCode as any);
    }

    const { data: rpcResult, error: rpcError } = await serverSupabase.rpc(
      'reject_material_request_atomic',
      {
        p_company_id: companyId,
        p_request_id: id,
        p_idempotency_key: idempotencyKey.trim(),
        p_rejection_reason: rejectionReason.trim(),
        p_actor_id: user.id,
      }
    );

    if (rpcError) {
      const msg = rpcError.message;
      const status = msg.includes('IDEMPOTENCY_KEY_CONFLICT') ? 409
        : (msg.includes('FORBIDDEN') ? 403 : 400);
      return c.json({ error: `Failed to reject material request: ${msg}` }, status as any);
    }

    await writeAuditLog(
      serverSupabase,
      companyId,
      user.id,
      'MATERIAL_REQUEST_REJECTED',
      id,
      { siteId: existing.site_id, reason: rejectionReason.trim() },
      c
    );

    const reqNum = existing.request_number || rpcResult?.request_number || 'Req';
    await dispatchNotifications({
      serverSupabase,
      companyId,
      siteId: existing.site_id,
      eventType: 'MATERIAL_REQUEST_REJECTED',
      title: `Material Request Rejected: ${reqNum}`,
      message: `Request ${reqNum} was rejected: ${rejectionReason.trim()}`,
      entityType: 'material_request',
      entityId: id,
      targetRoute: `/materials?tab=requests&id=${id}`,
      recipientUserIds: [existing.created_by],
      actorId: user.id,
      dedupKeyPrefix: `MATERIAL_REQUEST_REJECTED:${id}`,
    }).catch(console.warn);

    return c.json({ success: true, request: rpcResult }, 200);
  } catch (error: any) {
    return c.json({ error: `Internal server error: ${error.message || 'Unknown error'}` }, 500);
  }
});

/**
 * POST /api/materials/requests/:id/restore
 * Restores an archived or cancelled draft request.
 */
materialsLogisticsRoute.post('/materials/requests/:id/restore', async (c) => {
  try {
    const auth = await verifyActiveSession(c);
    if (!auth.success) {
      return c.json({ error: auth.error }, auth.status as any);
    }

    const { user, companyId, role, serverSupabase } = auth;
    const id = c.req.param('id');
    const body = await c.req.json().catch(() => ({}));
    const { idempotencyKey, reason } = body;

    if (!idempotencyKey || typeof idempotencyKey !== 'string') {
      return c.json({ error: 'idempotencyKey is required.' }, 400);
    }

    const { data: existing, error: fetchError } = await serverSupabase
      .from('material_requests')
      .select('id, site_id, status, company_id')
      .eq('id', id)
      .eq('company_id', companyId)
      .maybeSingle();

    if (fetchError || !existing) {
      return c.json({ error: 'Material request not found.' }, 404);
    }

    const access = await verifyCallerSiteAccess(serverSupabase, companyId, user.id, role, existing.site_id);
    if (!access.hasAccess) {
      return c.json({ error: access.error }, access.statusCode as any);
    }

    const { data: rpcResult, error: rpcError } = await serverSupabase.rpc(
      'restore_material_request_atomic',
      {
        p_company_id: companyId,
        p_request_id: id,
        p_idempotency_key: idempotencyKey.trim(),
        p_reason: reason?.trim() || null,
        p_actor_id: user.id,
      }
    );

    if (rpcError) {
      return c.json({ error: `Failed to restore material request: ${rpcError.message}` }, 400);
    }

    return c.json({ success: true, request: rpcResult }, 200);
  } catch (error: any) {
    return c.json({ error: `Internal server error: ${error.message || 'Unknown error'}` }, 500);
  }
});

/**
 * POST /api/materials/requests/archive-drafts
 * Archives stale draft requests.
 */
materialsLogisticsRoute.post('/materials/requests/archive-drafts', async (c) => {
  try {
    const auth = await verifyActiveSession(c);
    if (!auth.success) {
      return c.json({ error: auth.error }, auth.status as any);
    }

    const { user, companyId, role, serverSupabase } = auth;
    const body = await c.req.json().catch(() => ({}));
    const { siteId, daysThreshold = 30 } = body;

    if (role !== 'boss' && role !== 'project_manager') {
      return c.json({ error: 'Access denied.' }, 403);
    }

    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - (parseInt(daysThreshold, 10) || 30));

    let query = serverSupabase
      .from('material_requests')
      .update({
        status: 'ARCHIVED',
        archived_at: new Date().toISOString(),
        archived_by: user.id,
      })
      .eq('company_id', companyId)
      .eq('status', 'DRAFT')
      .lt('updated_at', cutoff.toISOString());

    if (siteId) {
      query = query.eq('site_id', siteId);
    }

    const { data: archived, error } = await query.select('id');
    if (error) {
      return c.json({ error: `Failed to archive drafts: ${error.message}` }, 500);
    }

    return c.json({ success: true, archivedCount: archived ? archived.length : 0 }, 200);
  } catch (error: any) {
    return c.json({ error: `Internal server error: ${error.message || 'Unknown error'}` }, 500);
  }
});

// ==============================================================================
// 2. MATERIAL TRANSFERS
// ==============================================================================

/**
 * GET /api/materials/transfers
 * Lists inter-site transfers with filtering.
 */
materialsLogisticsRoute.get('/materials/transfers', async (c) => {
  try {
    const auth = await verifyActiveSession(c);
    if (!auth.success) {
      return c.json({ error: auth.error }, auth.status as any);
    }

    const { user, companyId, role, serverSupabase } = auth;
    const sourceSiteId = c.req.query('sourceSiteId');
    const destinationSiteId = c.req.query('destinationSiteId');
    const status = c.req.query('status');
    const page = c.req.query('page') || '1';
    const limit = c.req.query('limit') || '50';

    const parsedLimit = Math.min(Math.max(parseInt(limit as string, 10) || 50, 1), 100);
    const parsedPage = Math.max(parseInt(page as string, 10) || 1, 1);
    const offset = (parsedPage - 1) * parsedLimit;

    let query = serverSupabase
      .from('material_transfers')
      .select(`
        *,
        source_site:source_site_id (id, name, code),
        destination_site:destination_site_id (id, name, code),
        material_transfer_items (
          *,
          material_items:material_item_id (*)
        ),
        material_transfer_trucks (
          *,
          material_transfer_truck_items (*)
        )
      `, { count: 'exact' })
      .eq('company_id', companyId)
      .order('created_at', { ascending: false })
      .range(offset, offset + parsedLimit - 1);

    if (sourceSiteId && typeof sourceSiteId === 'string') {
      query = query.eq('source_site_id', sourceSiteId);
    }
    if (destinationSiteId && typeof destinationSiteId === 'string') {
      query = query.eq('destination_site_id', destinationSiteId);
    }
    if (status && typeof status === 'string' && status !== 'ALL') {
      query = query.eq('status', status);
    }

    if (role !== 'boss') {
      const { data: assignments } = await serverSupabase
        .from('site_assignments')
        .select('site_id')
        .eq('company_id', companyId)
        .eq('user_id', user.id)
        .eq('status', 'active');

      const assignedSiteIds = (assignments || []).map((a: any) => a.site_id);
      if (assignedSiteIds.length === 0) {
        return c.json({ success: true, transfers: [], total: 0 }, 200);
      }

      query = query.or(`source_site_id.in.(${assignedSiteIds.join(',')}),destination_site_id.in.(${assignedSiteIds.join(',')})`);
    }

    const { data: rows, count, error } = await query;
    if (error) {
      return c.json({ error: `Failed to load material transfers: ${error.message}` }, 500);
    }

    return c.json({
      success: true,
      transfers: rows || [],
      total: count || 0,
      page: parsedPage,
      limit: parsedLimit,
    }, 200);
  } catch (error: any) {
    return c.json({ error: `Internal server error: ${error.message || 'Unknown error'}` }, 500);
  }
});

/**
 * GET /api/materials/transfers/:id
 * Retrieves a single transfer.
 */
materialsLogisticsRoute.get('/materials/transfers/:id', async (c) => {
  try {
    const auth = await verifyActiveSession(c);
    if (!auth.success) {
      return c.json({ error: auth.error }, auth.status as any);
    }

    const { user, companyId, role, serverSupabase } = auth;
    const id = c.req.param('id');

    const { data: transfer, error } = await serverSupabase
      .from('material_transfers')
      .select(`
        *,
        source_site:source_site_id (id, name, code),
        destination_site:destination_site_id (id, name, code),
        material_transfer_items (
          *,
          material_items:material_item_id (*)
        ),
        material_transfer_trucks (
          *,
          material_transfer_truck_items (*),
          material_transfer_truck_receipt_events (*)
        ),
        material_transfer_activity_log (*)
      `)
      .eq('id', id)
      .eq('company_id', companyId)
      .maybeSingle();

    if (error || !transfer) {
      return c.json({ error: 'Material transfer not found.' }, 404);
    }

    if (role !== 'boss') {
      const srcAccess = await verifyCallerSiteAccess(serverSupabase, companyId, user.id, role, transfer.source_site_id);
      const dstAccess = await verifyCallerSiteAccess(serverSupabase, companyId, user.id, role, transfer.destination_site_id);
      if (!srcAccess.hasAccess && !dstAccess.hasAccess) {
        return c.json({ error: 'Access denied. You are not assigned to either transfer site.' }, 403);
      }
    }

    return c.json({ success: true, transfer }, 200);
  } catch (error: any) {
    return c.json({ error: `Internal server error: ${error.message || 'Unknown error'}` }, 500);
  }
});

/**
 * POST /api/materials/transfers
 * Creates a material transfer in DRAFT status.
 */
materialsLogisticsRoute.post('/materials/transfers', async (c) => {
  try {
    const auth = await verifyActiveSession(c);
    if (!auth.success) {
      return c.json({ error: auth.error }, auth.status as any);
    }

    const { user, companyId, role, serverSupabase } = auth;
    const body = await c.req.json().catch(() => ({}));
    const { sourceSiteId, destinationSiteId, sourceRequestId, notes, items, idempotencyKey } = body;

    if (role === 'site_engineer') {
      return c.json({ 
        error: 'Access denied. Site Engineers are not authorized to create or authorize material transfers.' 
      }, 403);
    }

    if (!sourceSiteId || !destinationSiteId || typeof sourceSiteId !== 'string' || typeof destinationSiteId !== 'string') {
      return c.json({ error: 'sourceSiteId and destinationSiteId are required.' }, 400);
    }

    if (sourceSiteId === destinationSiteId) {
      return c.json({ error: 'Source and destination sites must be different.' }, 400);
    }

    if (!items || !Array.isArray(items) || items.length === 0) {
      return c.json({ error: 'At least one material transfer item is required.' }, 400);
    }

    if (!idempotencyKey || typeof idempotencyKey !== 'string') {
      return c.json({ error: 'idempotencyKey is required.' }, 400);
    }

    if (role === 'project_manager') {
      const srcAccess = await verifyCallerSiteAccess(serverSupabase, companyId, user.id, role, sourceSiteId);
      const dstAccess = await verifyCallerSiteAccess(serverSupabase, companyId, user.id, role, destinationSiteId);
      if (!srcAccess.hasAccess || !dstAccess.hasAccess) {
        return c.json({ 
          error: 'Access denied. Project Manager must be actively assigned to both source and destination sites.' 
        }, 403);
      }
    }

    const formattedItems = [];
    for (const item of items) {
      const { materialItemId, plannedQuantity } = item;
      const qty = typeof plannedQuantity === 'number' ? plannedQuantity : parseFloat(plannedQuantity);
      if (!materialItemId || isNaN(qty) || qty <= 0) {
        return c.json({ error: 'Each transfer item must have a valid materialItemId and quantity > 0.' }, 400);
      }
      formattedItems.push({
        material_item_id: materialItemId,
        quantity: qty,
      });
    }

    const { data: rpcResult, error: rpcError } = await serverSupabase.rpc(
      'create_material_transfer_atomic',
      {
        p_company_id: companyId,
        p_source_site_id: sourceSiteId,
        p_destination_site_id: destinationSiteId,
        p_source_request_id: sourceRequestId || null,
        p_notes: notes?.trim() || null,
        p_items: formattedItems,
        p_idempotency_key: idempotencyKey.trim(),
        p_actor_id: user.id,
      }
    );

    if (rpcError) {
      return c.json({ error: `Failed to create material transfer: ${rpcError.message}` }, 400);
    }

    await writeAuditLog(
      serverSupabase,
      companyId,
      user.id,
      'MATERIAL_TRANSFER_CREATED',
      rpcResult.transfer_id,
      { sourceSiteId, destinationSiteId, itemCount: formattedItems.length },
      c
    );

    return c.json({ success: true, transfer: rpcResult }, 201);
  } catch (error: any) {
    return c.json({ error: `Internal server error: ${error.message || 'Unknown error'}` }, 500);
  }
});

/**
 * POST /api/materials/transfers/:id/dispatch
 * Dispatches one or more vehicles carrying transfer line items.
 */
materialsLogisticsRoute.post('/materials/transfers/:id/dispatch', async (c) => {
  try {
    const auth = await verifyActiveSession(c);
    if (!auth.success) {
      return c.json({ error: auth.error }, auth.status as any);
    }

    const { user, companyId, role, serverSupabase } = auth;
    const id = c.req.param('id');
    const body = await c.req.json().catch(() => ({}));
    const { idempotencyKey, trucks } = body;

    if (role === 'site_engineer') {
      return c.json({ 
        error: 'Access denied. Site Engineers are not authorized to dispatch transfers.' 
      }, 403);
    }

    if (!idempotencyKey || typeof idempotencyKey !== 'string') {
      return c.json({ error: 'idempotencyKey is required.' }, 400);
    }

    if (!trucks || !Array.isArray(trucks) || trucks.length === 0) {
      return c.json({ error: 'trucks array is required and must contain at least one truck.' }, 400);
    }

    const formattedTrucks = [];
    for (const t of trucks) {
      const { truckNumber, truck_number, driverName, driver_name, driverContact, driver_contact, waybillEvidenceId, waybill_evidence_id, items } = t;
      const tNum = (truckNumber || truck_number || '').trim();
      const dName = (driverName || driver_name || '').trim();

      if (tNum.length < 2) {
        return c.json({ error: 'Truck number is mandatory and must be at least 2 characters.' }, 400);
      }

      if (dName.length < 2) {
        return c.json({ error: 'Driver name is mandatory and must be at least 2 characters.' }, 400);
      }

      if (!items || !Array.isArray(items) || items.length === 0) {
        return c.json({ error: `Truck '${tNum}' must carry at least one dispatched line item.` }, 400);
      }

      const formattedTruckItems = [];
      for (const item of items) {
        const { transferItemId, transfer_item_id, dispatchedQuantity, dispatched_quantity } = item;
        const itemId = transferItemId || transfer_item_id;
        const qty = typeof dispatchedQuantity === 'number' ? dispatchedQuantity : (
          typeof dispatched_quantity === 'number' ? dispatched_quantity : parseFloat(dispatchedQuantity || dispatched_quantity)
        );

        if (!itemId || isNaN(qty) || qty <= 0) {
          return c.json({ error: `Item on truck '${tNum}' must have a valid transferItemId and quantity > 0.` }, 400);
        }

        formattedTruckItems.push({
          transfer_item_id: itemId,
          dispatched_quantity: qty,
        });
      }

      formattedTrucks.push({
        truck_number: tNum,
        driver_name: dName,
        driver_contact: (driverContact || driver_contact)?.trim() || null,
        waybill_evidence_id: waybillEvidenceId || waybill_evidence_id || null,
        items: formattedTruckItems,
      });
    }

    const { data: transfer, error: fetchError } = await serverSupabase
      .from('material_transfers')
      .select('id, source_site_id, destination_site_id, status, company_id, transfer_number, created_by')
      .eq('id', id)
      .eq('company_id', companyId)
      .maybeSingle();

    if (fetchError || !transfer) {
      return c.json({ error: 'Material transfer not found.' }, 404);
    }

    if (role === 'project_manager') {
      const srcAccess = await verifyCallerSiteAccess(serverSupabase, companyId, user.id, role, transfer.source_site_id);
      const dstAccess = await verifyCallerSiteAccess(serverSupabase, companyId, user.id, role, transfer.destination_site_id);
      if (!srcAccess.hasAccess || !dstAccess.hasAccess) {
        return c.json({ 
          error: 'Access denied. Project Manager must be actively assigned to both source and destination sites.' 
        }, 403);
      }
    }

    const { data: rpcResult, error: rpcError } = await serverSupabase.rpc(
      'dispatch_material_transfer_atomic',
      {
        p_company_id: companyId,
        p_transfer_id: id,
        p_idempotency_key: idempotencyKey.trim(),
        p_trucks: formattedTrucks,
        p_actor_id: user.id,
      }
    );

    if (rpcError) {
      const msg = rpcError.message;
      const status = msg.includes('IDEMPOTENCY_KEY_CONFLICT') ? 409
        : (msg.includes('FORBIDDEN') ? 403 : (msg.includes('INSUFFICIENT_SOURCE_STOCK') ? 400 : 400));
      return c.json({ error: `Failed to dispatch transfer: ${msg}` }, status as any);
    }

    await writeAuditLog(
      serverSupabase,
      companyId,
      user.id,
      'MATERIAL_TRANSFER_DISPATCHED',
      id,
      { truckCount: formattedTrucks.length, newStatus: rpcResult?.status },
      c
    );

    const destCrew = await getSiteAssignedCrew(serverSupabase, companyId, transfer.destination_site_id);
    const tfNum = transfer.transfer_number || rpcResult?.transfer_number || 'Transfer';
    await dispatchNotifications({
      serverSupabase,
      companyId,
      siteId: transfer.destination_site_id,
      eventType: 'TRANSFER_DISPATCHED',
      title: `Material Transfer Dispatched: ${tfNum}`,
      message: `Transfer ${tfNum} has been dispatched to your site.`,
      entityType: 'material_transfer',
      entityId: id,
      targetRoute: `/materials?tab=transfers&id=${id}`,
      recipientUserIds: destCrew,
      actorId: user.id,
      dedupKeyPrefix: `TRANSFER_DISPATCHED:${id}`,
    }).catch(console.warn);

    return c.json({ success: true, dispatch: rpcResult }, 200);
  } catch (error: any) {
    return c.json({ error: `Internal server error: ${error.message || 'Unknown error'}` }, 500);
  }
});

/**
 * POST /api/materials/transfers/:id/receive
 * Processes full or partial receipt for a specific truck.
 */
materialsLogisticsRoute.post('/materials/transfers/:id/receive', async (c) => {
  try {
    const auth = await verifyActiveSession(c);
    if (!auth.success) {
      return c.json({ error: auth.error }, auth.status as any);
    }

    const { user, companyId, role, serverSupabase } = auth;
    const id = c.req.param('id');
    const body = await c.req.json().catch(() => ({}));
    const { truckId, idempotencyKey, receiptItems, evidenceIds = [], recipientNotes } = body;

    if (!truckId || typeof truckId !== 'string') {
      return c.json({ error: 'truckId is required.' }, 400);
    }

    if (!idempotencyKey || typeof idempotencyKey !== 'string') {
      return c.json({ error: 'idempotencyKey is required.' }, 400);
    }

    if (!receiptItems || !Array.isArray(receiptItems) || receiptItems.length === 0) {
      return c.json({ error: 'receiptItems array is required.' }, 400);
    }

    const { data: transfer, error: fetchError } = await serverSupabase
      .from('material_transfers')
      .select('id, destination_site_id, source_site_id, status, company_id, transfer_number, created_by')
      .eq('id', id)
      .eq('company_id', companyId)
      .maybeSingle();

    if (fetchError || !transfer) {
      return c.json({ error: 'Material transfer not found.' }, 404);
    }

    const destAccess = await verifyCallerSiteAccess(serverSupabase, companyId, user.id, role, transfer.destination_site_id);
    if (!destAccess.hasAccess) {
      return c.json({ 
        error: 'Access denied. You must be assigned to the destination site to receive shipments.' 
      }, destAccess.statusCode as any);
    }

    const formattedReceiptItems = [];
    let hasReturns = false;

    for (const item of receiptItems) {
      const { transferItemId, transfer_item_id, receivedQuantity, received_qty, varianceQuantity, variance_qty, returnedQuantity, returned_qty, varianceReason, variance_reason } = item;
      const itemId = transferItemId || transfer_item_id;

      const recv = typeof receivedQuantity === 'number' ? receivedQuantity : (
        typeof received_qty === 'number' ? received_qty : parseFloat(receivedQuantity || received_qty || 0)
      );
      const variance = typeof varianceQuantity === 'number' ? varianceQuantity : (
        typeof variance_qty === 'number' ? variance_qty : parseFloat(varianceQuantity || variance_qty || 0)
      );
      const ret = typeof returnedQuantity === 'number' ? returnedQuantity : (
        typeof returned_qty === 'number' ? returned_qty : parseFloat(returnedQuantity || returned_qty || 0)
      );

      if (!itemId) {
        return c.json({ error: 'Each receipt item must specify a transferItemId.' }, 400);
      }

      if (recv < 0 || variance < 0 || ret < 0) {
        return c.json({ error: 'Receipt quantities cannot be negative.' }, 400);
      }

      if (recv + variance + ret === 0) {
        return c.json({ error: `Receipt item ${itemId} specifies zero total movement.` }, 400);
      }

      if (ret > 0) {
        hasReturns = true;
      }

      formattedReceiptItems.push({
        transfer_item_id: itemId,
        received_qty: recv,
        variance_qty: variance,
        returned_qty: ret,
        variance_reason: (varianceReason || variance_reason)?.trim() || null,
      });
    }

    if (hasReturns && role !== 'boss' && role !== 'project_manager') {
      return c.json({ 
        error: 'Access denied. Only Company Boss or Project Manager can authorize transfer returns to source site.' 
      }, 403);
    }

    const { data: rpcResult, error: rpcError } = await serverSupabase.rpc(
      'receive_material_transfer_truck_atomic_v2',
      {
        p_company_id: companyId,
        p_transfer_id: id,
        p_truck_id: truckId,
        p_idempotency_key: idempotencyKey.trim(),
        p_receipt_items: formattedReceiptItems,
        p_evidence_ids: Array.isArray(evidenceIds) ? evidenceIds : [],
        p_recipient_notes: recipientNotes?.trim() || null,
        p_actor_id: user.id,
      }
    );

    if (rpcError) {
      const msg = rpcError.message;
      const status = msg.includes('IDEMPOTENCY_KEY_CONFLICT') ? 409
        : (msg.includes('FORBIDDEN') ? 403 : 400);
      return c.json({ error: `Failed to receive truck shipment: ${msg}` }, status as any);
    }

    await writeAuditLog(
      serverSupabase,
      companyId,
      user.id,
      'MATERIAL_TRANSFER_TRUCK_RECEIVED',
      id,
      { truckId, isFinalForTruck: rpcResult?.is_final_for_truck, transferStatus: rpcResult?.transfer_status },
      c
    );

    const tfNum = transfer.transfer_number || rpcResult?.transfer_number || 'Transfer';
    const hasDiscrepancy = Boolean(hasReturns || formattedReceiptItems.some((it: any) => (it.variance_qty && it.variance_qty > 0) || (it.returned_qty && it.returned_qty > 0)));
    if (hasDiscrepancy) {
      const [bossIds, srcPmIds] = await Promise.all([
        getCompanyBosses(serverSupabase, companyId),
        getSiteProjectManagers(serverSupabase, companyId, transfer.source_site_id),
      ]);
      await dispatchNotifications({
        serverSupabase,
        companyId,
        siteId: transfer.destination_site_id,
        eventType: 'TRANSFER_DISCREPANCY',
        title: `Transfer Discrepancy: ${tfNum}`,
        message: `Shipment received with quantity discrepancy or damage.`,
        entityType: 'material_transfer',
        entityId: id,
        targetRoute: `/materials?tab=transfers&id=${id}`,
        recipientUserIds: [...bossIds, ...srcPmIds],
        actorId: user.id,
        dedupKeyPrefix: `TRANSFER_DISCREPANCY:${id}:${truckId}`,
      }).catch(console.warn);
    } else {
      const srcPmIds = await getSiteProjectManagers(serverSupabase, companyId, transfer.source_site_id);
      const recipientIds = [...srcPmIds, transfer.created_by];
      await dispatchNotifications({
        serverSupabase,
        companyId,
        siteId: transfer.source_site_id,
        eventType: 'TRANSFER_RECEIVED',
        title: `Transfer Received: ${tfNum}`,
        message: `Transfer ${tfNum} has been received at destination.`,
        entityType: 'material_transfer',
        entityId: id,
        targetRoute: `/materials?tab=transfers&id=${id}`,
        recipientUserIds: recipientIds,
        actorId: user.id,
        dedupKeyPrefix: `TRANSFER_RECEIVED:${id}:${truckId}`,
      }).catch(console.warn);
    }

    return c.json({ success: true, receipt: rpcResult }, 200);
  } catch (error: any) {
    return c.json({ error: `Internal server error: ${error.message || 'Unknown error'}` }, 500);
  }
});

// ==============================================================================
// 3. R2 STAGED EVIDENCE MANAGEMENT
// ==============================================================================

/**
 * POST /api/materials/evidence/stage
 * Registers an uploaded evidence object into R2 staging.
 */
materialsLogisticsRoute.post('/materials/evidence/stage', async (c) => {
  try {
    const auth = await verifyActiveSession(c);
    if (!auth.success) {
      return c.json({ error: auth.error }, auth.status as any);
    }

    const { user, companyId, serverSupabase } = auth;
    const body = await c.req.json().catch(() => ({}));
    const { objectKey, originalFilename, mimeType, fileSizeBytes, sha256Checksum } = body;

    if (!objectKey || typeof objectKey !== 'string') {
      return c.json({ error: 'objectKey is required.' }, 400);
    }

    if (!originalFilename || typeof originalFilename !== 'string') {
      return c.json({ error: 'originalFilename is required.' }, 400);
    }

    if (!mimeType || typeof mimeType !== 'string') {
      return c.json({ error: 'mimeType is required.' }, 400);
    }

    const size = typeof fileSizeBytes === 'number' ? fileSizeBytes : parseInt(fileSizeBytes, 10);
    if (isNaN(size) || size <= 0) {
      return c.json({ error: 'fileSizeBytes must be a positive integer.' }, 400);
    }

    if (!sha256Checksum || typeof sha256Checksum !== 'string' || sha256Checksum.length !== 64) {
      return c.json({ error: 'sha256Checksum must be a 64-character hex string.' }, 400);
    }

    const { data: staged, error: insertError } = await serverSupabase
      .from('r2_staged_uploads')
      .insert({
        company_id: companyId,
        uploaded_by: user.id,
        object_key: objectKey.trim(),
        original_filename: originalFilename.trim(),
        mime_type: mimeType.trim(),
        file_size_bytes: size,
        sha256_checksum: sha256Checksum.trim(),
        validation_status: 'VALIDATED',
        is_committed: false,
      })
      .select('*')
      .single();

    if (insertError || !staged) {
      return c.json({ error: `Failed to register staged upload: ${insertError?.message || 'Database error'}` }, 500);
    }

    return c.json({ success: true, uploadId: staged.id, staged }, 201);
  } catch (error: any) {
    return c.json({ error: `Internal server error: ${error.message || 'Unknown error'}` }, 500);
  }
});

/**
 * GET /api/materials/evidence/:id
 * Retrieves evidence metadata for a staged upload.
 * Strictly Company Boss can view/download protected evidence.
 * PM and SE users are strictly forbidden (403).
 */
materialsLogisticsRoute.get('/materials/evidence/:id', async (c) => {
  try {
    const auth = await verifyActiveSession(c);
    if (!auth.success) {
      return c.json({ error: auth.error }, auth.status as any);
    }

    const { companyId, role, serverSupabase } = auth;
    const id = c.req.param('id');

    if (role !== 'boss') {
      return c.json({ 
        error: 'Access denied. Protected evidence viewing is restricted exclusively to Company Boss.' 
      }, 403);
    }

    const { data: upload, error } = await serverSupabase
      .from('r2_staged_uploads')
      .select('*')
      .eq('id', id)
      .eq('company_id', companyId)
      .maybeSingle();

    if (error || !upload) {
      return c.json({ error: 'Evidence record not found.' }, 404);
    }

    if (upload.company_id !== companyId) {
      return c.json({ 
        error: 'Access denied. Evidence belongs to a different company.' 
      }, 403);
    }

    return c.json({
      success: true,
      evidence: upload,
    }, 200);
  } catch (error: any) {
    return c.json({ error: `Internal server error: ${error.message || 'Unknown error'}` }, 500);
  }
});
