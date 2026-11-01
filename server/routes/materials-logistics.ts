/**
 * SITEPOINT — Phase 5B: Materials Management Foundation Route Handler
 * (Material Requests, Multi-Truck Transfers, Dispatch, Partial Receipts & Evidence)
 * 
 * Strict Tenant Isolation & Least-Privilege Rules:
 * 1. Derives actor identity and company strictly from verified session tokens.
 * 2. Role-Based Access Control (RBAC):
 *    - Company Boss: Full company-wide authority over requests, transfers, approvals, and evidence.
 *    - Project Manager: Can approve requests on assigned sites; can authorize transfers ONLY when
 *      actively assigned to BOTH source and destination sites; can receive stock and authorize returns.
 *    - Site Engineer: Can create and submit requests on assigned sites; can receive shipments on assigned
 *      destination sites; CANNOT approve requests; CANNOT create or dispatch transfers; CANNOT authorize returns.
 * 3. Evidence Protection:
 *    - PMs and SEs may submit evidence into staging, but only Company Boss can view protected evidence.
 * 4. Append-Only Ledgers & Immutability:
 *    - Receipt events and transfer activity logs are strictly append-only.
 * 5. Atomic Database Operations:
 *    - Every state change executes via tested, concurrency-safe PostgreSQL SECURITY DEFINER RPCs.
 */

import { Router, Request, Response } from 'express';
import { 
  verifyActiveSession, 
  writeAuditLog, 
  verifyCallerSiteAccess 
} from '../lib/auth-middleware.ts';
import { 
  MaterialRequest,
  MaterialRequestItem,
  MaterialTransfer,
  MaterialTransferItem,
  MaterialTransferTruck,
  MaterialTransferTruckItem,
  MaterialTransferTruckReceiptEvent
} from '../../src/types/material.ts';
import { 
  dispatchNotifications, 
  getCompanyBosses, 
  getSiteProjectManagers, 
  getSiteAssignedCrew 
} from '../services/notificationService.ts';

export const materialsLogisticsRouter = Router();

// ==============================================================================
// 1. MATERIAL REQUESTS
// ==============================================================================

/**
 * GET /api/materials/requests
 * Lists material requisitions for the caller's company with optional site and status filters.
 */
materialsLogisticsRouter.get('/materials/requests', async (req: Request, res: Response) => {
  try {
    const auth = await verifyActiveSession(req);
    if (!auth.success) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const { user, companyId, role, serverSupabase } = auth;
    const { siteId, status, page = '1', limit = '50' } = req.query;

    const parsedLimit = Math.min(Math.max(parseInt(limit as string, 10) || 50, 1), 100);
    const parsedPage = Math.max(parseInt(page as string, 10) || 1, 1);
    const offset = (parsedPage - 1) * parsedLimit;

    // Site authorization
    if (siteId && typeof siteId === 'string') {
      const access = await verifyCallerSiteAccess(serverSupabase, companyId, user.id, role, siteId);
      if (!access.hasAccess) {
        return res.status(access.statusCode).json({ error: access.error });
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
        return res.status(200).json({ success: true, requests: [], total: 0 });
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
      return res.status(500).json({ error: `Failed to load material requests: ${error.message}` });
    }

    // Hydrate creator and approver profiles
    const userIds = new Set<string>();
    rows?.forEach((r: any) => {
      if (r.created_by) userIds.add(r.created_by);
      if (r.approved_by) userIds.add(r.approved_by);
      if (r.rejected_by) userIds.add(r.rejected_by);
    });

    const userMap = new Map<string, string>();
    if (userIds.size > 0) {
      const { data: profiles } = await serverSupabase
        .from('user_profiles')
        .select('id, full_name')
        .in('id', Array.from(userIds));

      profiles?.forEach((p: any) => userMap.set(p.id, p.full_name));
    }

    const formatted: MaterialRequest[] = (rows || []).map((r: any) => ({
      id: r.id,
      companyId: r.company_id,
      requestNumber: r.request_number,
      siteId: r.site_id,
      status: r.status,
      urgency: r.urgency,
      requiredByDate: r.required_by_date,
      notes: r.notes,
      createdBy: r.created_by,
      creatorName: userMap.get(r.created_by) || 'Unknown',
      submittedAt: r.submitted_at,
      approvedBy: r.approved_by,
      approverName: r.approved_by ? userMap.get(r.approved_by) : undefined,
      approvedAt: r.approved_at,
      rejectedBy: r.rejected_by,
      rejectedAt: r.rejected_at,
      rejectionReason: r.rejection_reason,
      archivedAt: r.archived_at,
      archivedBy: r.archived_by,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      siteName: r.sites?.name,
      siteCode: r.sites?.code,
      items: (r.material_request_items || []).map((item: any) => ({
        id: item.id,
        companyId: item.company_id,
        requestId: item.request_id,
        materialItemId: item.material_item_id,
        requestedQuantity: parseFloat(item.requested_quantity) || 0,
        approvedQuantity: parseFloat(item.approved_quantity) || 0,
        reservedInFlightQuantity: parseFloat(item.reserved_in_flight_quantity) || 0,
        fulfilledQuantity: parseFloat(item.fulfilled_quantity) || 0,
        createdAt: item.created_at,
        updatedAt: item.updated_at,
        material: item.material_items ? {
          id: item.material_items.id,
          companyId: r.company_id,
          materialCode: item.material_items.material_code,
          name: item.material_items.name,
          category: item.material_items.category,
          unit: item.material_items.unit,
          description: null,
          status: 'active',
          createdBy: '',
          createdAt: '',
          updatedAt: '',
        } : undefined,
      })),
    }));

    return res.status(200).json({
      success: true,
      requests: formatted,
      total: count || 0,
      page: parsedPage,
      limit: parsedLimit,
    });
  } catch (error: any) {
    return res.status(500).json({ error: `Internal server error: ${error.message || 'Unknown error'}` });
  }
});

/**
 * GET /api/materials/requests/:id
 * Retrieves full request details including line items, material data, and activity log.
 */
materialsLogisticsRouter.get('/materials/requests/:id', async (req: Request, res: Response) => {
  try {
    const auth = await verifyActiveSession(req);
    if (!auth.success) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const { user, companyId, role, serverSupabase } = auth;
    const { id } = req.params;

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
      return res.status(404).json({ error: 'Material request not found.' });
    }

    // Verify caller site access
    const access = await verifyCallerSiteAccess(serverSupabase, companyId, user.id, role, request.site_id);
    if (!access.hasAccess) {
      return res.status(access.statusCode).json({ error: access.error });
    }

    return res.status(200).json({ success: true, request });
  } catch (error: any) {
    return res.status(500).json({ error: `Internal server error: ${error.message || 'Unknown error'}` });
  }
});

/**
 * POST /api/materials/requests
 * Creates a material request in DRAFT status via atomic database RPC.
 */
materialsLogisticsRouter.post('/materials/requests', async (req: Request, res: Response) => {
  try {
    const auth = await verifyActiveSession(req);
    if (!auth.success) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const { user, companyId, role, serverSupabase } = auth;
    const { siteId, requiredByDate, urgency = 'ROUTINE', notes, items, idempotencyKey } = req.body;

    if (!siteId || typeof siteId !== 'string') {
      return res.status(400).json({ error: 'siteId is required.' });
    }

    if (!requiredByDate || typeof requiredByDate !== 'string') {
      return res.status(400).json({ error: 'requiredByDate is required (YYYY-MM-DD).' });
    }

    if (!['LOW', 'ROUTINE', 'URGENT', 'CRITICAL'].includes(urgency)) {
      return res.status(400).json({ error: 'Urgency must be LOW, ROUTINE, URGENT, or CRITICAL.' });
    }

    if (!items || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'At least one material line item is required.' });
    }

    if (!idempotencyKey || typeof idempotencyKey !== 'string') {
      return res.status(400).json({ error: 'idempotencyKey is required.' });
    }

    // Validate each item
    const formattedItems = [];
    for (const item of items) {
      const { materialItemId, requestedQuantity } = item;
      const qty = typeof requestedQuantity === 'number' ? requestedQuantity : parseFloat(requestedQuantity);
      if (!materialItemId || isNaN(qty) || qty <= 0) {
        return res.status(400).json({ error: 'Each item must have a valid materialItemId and quantity > 0.' });
      }
      formattedItems.push({
        material_item_id: materialItemId,
        quantity: qty,
      });
    }

    // Verify site access
    const access = await verifyCallerSiteAccess(serverSupabase, companyId, user.id, role, siteId);
    if (!access.hasAccess) {
      return res.status(access.statusCode).json({ error: access.error });
    }

    if (access.site?.status === 'archived') {
      return res.status(400).json({ error: 'Cannot create material request for an archived site.' });
    }

    // Call atomic RPC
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
      return res.status(status).json({ error: `Failed to create material request: ${msg}` });
    }

    await writeAuditLog(
      serverSupabase,
      companyId,
      user.id,
      'MATERIAL_REQUEST_CREATED',
      rpcResult.request_id,
      { siteId, requestNumber: rpcResult.request_number, itemCount: formattedItems.length },
      req
    );

    return res.status(201).json({
      success: true,
      request: rpcResult,
    });
  } catch (error: any) {
    return res.status(500).json({ error: `Internal server error: ${error.message || 'Unknown error'}` });
  }
});

/**
 * POST /api/materials/requests/:id/submit
 * Submits a draft material request for manager review.
 */
materialsLogisticsRouter.post('/materials/requests/:id/submit', async (req: Request, res: Response) => {
  try {
    const auth = await verifyActiveSession(req);
    if (!auth.success) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const { user, companyId, role, serverSupabase } = auth;
    const { id } = req.params;
    const { idempotencyKey, notes } = req.body;

    if (!idempotencyKey || typeof idempotencyKey !== 'string') {
      return res.status(400).json({ error: 'idempotencyKey is required.' });
    }

    // Verify request exists & caller has access
    const { data: existing, error: fetchError } = await serverSupabase
      .from('material_requests')
      .select('id, site_id, status, company_id, request_number, created_by')
      .eq('id', id)
      .eq('company_id', companyId)
      .maybeSingle();

    if (fetchError || !existing) {
      return res.status(404).json({ error: 'Material request not found.' });
    }

    const access = await verifyCallerSiteAccess(serverSupabase, companyId, user.id, role, existing.site_id);
    if (!access.hasAccess) {
      return res.status(access.statusCode).json({ error: access.error });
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
      return res.status(status).json({ error: `Failed to submit material request: ${msg}` });
    }

    await writeAuditLog(
      serverSupabase,
      companyId,
      user.id,
      'MATERIAL_REQUEST_SUBMITTED',
      id,
      { siteId: existing.site_id },
      req
    );

    // Non-blocking notification dispatch to Boss and Site PMs (actor excluded)
    (async () => {
      try {
        const [bossIds, pmIds] = await Promise.all([
          getCompanyBosses(serverSupabase, companyId),
          getSiteProjectManagers(serverSupabase, companyId, existing.site_id),
        ]);
        const recipientIds = [...bossIds, ...pmIds];
        const reqNum = existing.request_number || rpcResult?.request_number || 'Req';
        await dispatchNotifications({
          serverSupabase,
          companyId,
          siteId: existing.site_id,
          eventType: 'MATERIAL_REQUEST_SUBMITTED',
          title: `Material Request Submitted: ${reqNum}`,
          message: `Request ${reqNum} has been submitted for approval.`,
          entityType: 'material_request',
          entityId: id,
          targetRoute: `/materials?tab=requests&id=${id}`,
          recipientUserIds: recipientIds,
          actorId: user.id,
          dedupKeyPrefix: `MATERIAL_REQUEST_SUBMITTED:${id}`,
        });
      } catch (notifErr) {
        console.warn('[SITEPOINT_NOTIFICATION] Failed to dispatch submit notification:', notifErr);
      }
    })();

    return res.status(200).json({ success: true, request: rpcResult });
  } catch (error: any) {
    return res.status(500).json({ error: `Internal server error: ${error.message || 'Unknown error'}` });
  }
});

/**
 * POST /api/materials/requests/:id/approve
 * Approves (or partially approves) a submitted material request.
 * Allowed roles: Boss, Project Manager assigned to site. Site Engineers forbidden.
 */
materialsLogisticsRouter.post('/materials/requests/:id/approve', async (req: Request, res: Response) => {
  try {
    const auth = await verifyActiveSession(req);
    if (!auth.success) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const { user, companyId, role, serverSupabase } = auth;
    const { id } = req.params;
    const { idempotencyKey, approvedItems } = req.body;

    // RBAC: Boss or PM only
    if (role !== 'boss' && role !== 'project_manager') {
      return res.status(403).json({ 
        error: 'Access denied. Only Company Boss and Project Managers can approve material requests.' 
      });
    }

    if (!idempotencyKey || typeof idempotencyKey !== 'string') {
      return res.status(400).json({ error: 'idempotencyKey is required.' });
    }

    if (!approvedItems || !Array.isArray(approvedItems) || approvedItems.length === 0) {
      return res.status(400).json({ error: 'approvedItems array is required.' });
    }

    const formattedApproved = [];
    for (const item of approvedItems) {
      const { request_item_id, requestItemId, approved_quantity, approvedQuantity } = item;
      const itemId = request_item_id || requestItemId;
      const qty = typeof approved_quantity === 'number' ? approved_quantity : (
        typeof approvedQuantity === 'number' ? approvedQuantity : parseFloat(approved_quantity || approvedQuantity)
      );

      if (!itemId || isNaN(qty) || qty < 0) {
        return res.status(400).json({ error: 'Each approved item must have a valid request_item_id and approved_quantity >= 0.' });
      }

      formattedApproved.push({
        request_item_id: itemId,
        approved_quantity: qty,
      });
    }

    // Verify request & site
    const { data: existing, error: fetchError } = await serverSupabase
      .from('material_requests')
      .select('id, site_id, status, company_id, request_number, created_by')
      .eq('id', id)
      .eq('company_id', companyId)
      .maybeSingle();

    if (fetchError || !existing) {
      return res.status(404).json({ error: 'Material request not found.' });
    }

    const access = await verifyCallerSiteAccess(serverSupabase, companyId, user.id, role, existing.site_id);
    if (!access.hasAccess) {
      return res.status(access.statusCode).json({ error: access.error });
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
      return res.status(status).json({ error: `Failed to approve material request: ${msg}` });
    }

    await writeAuditLog(
      serverSupabase,
      companyId,
      user.id,
      'MATERIAL_REQUEST_APPROVED',
      id,
      { siteId: existing.site_id, approvedStatus: rpcResult?.status },
      req
    );

    // Non-blocking notification dispatch to requester (actor excluded)
    (async () => {
      try {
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
        });
      } catch (notifErr) {
        console.warn('[SITEPOINT_NOTIFICATION] Failed to dispatch approve notification:', notifErr);
      }
    })();

    return res.status(200).json({ success: true, request: rpcResult });
  } catch (error: any) {
    return res.status(500).json({ error: `Internal server error: ${error.message || 'Unknown error'}` });
  }
});

/**
 * POST /api/materials/requests/:id/reject
 * Rejects a submitted material request with mandatory reason.
 * Allowed roles: Boss, Project Manager assigned to site. Site Engineers forbidden.
 */
materialsLogisticsRouter.post('/materials/requests/:id/reject', async (req: Request, res: Response) => {
  try {
    const auth = await verifyActiveSession(req);
    if (!auth.success) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const { user, companyId, role, serverSupabase } = auth;
    const { id } = req.params;
    const { idempotencyKey, rejectionReason } = req.body;

    if (role !== 'boss' && role !== 'project_manager') {
      return res.status(403).json({ 
        error: 'Access denied. Only Company Boss and Project Managers can reject material requests.' 
      });
    }

    if (!idempotencyKey || typeof idempotencyKey !== 'string') {
      return res.status(400).json({ error: 'idempotencyKey is required.' });
    }

    if (!rejectionReason || typeof rejectionReason !== 'string' || rejectionReason.trim().length < 2) {
      return res.status(400).json({ error: 'A valid rejectionReason is required (min 2 characters).' });
    }

    const { data: existing, error: fetchError } = await serverSupabase
      .from('material_requests')
      .select('id, site_id, status, company_id, request_number, created_by')
      .eq('id', id)
      .eq('company_id', companyId)
      .maybeSingle();

    if (fetchError || !existing) {
      return res.status(404).json({ error: 'Material request not found.' });
    }

    const access = await verifyCallerSiteAccess(serverSupabase, companyId, user.id, role, existing.site_id);
    if (!access.hasAccess) {
      return res.status(access.statusCode).json({ error: access.error });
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
      return res.status(status).json({ error: `Failed to reject material request: ${msg}` });
    }

    await writeAuditLog(
      serverSupabase,
      companyId,
      user.id,
      'MATERIAL_REQUEST_REJECTED',
      id,
      { siteId: existing.site_id, reason: rejectionReason.trim() },
      req
    );

    // Non-blocking notification dispatch to requester (actor excluded)
    (async () => {
      try {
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
        });
      } catch (notifErr) {
        console.warn('[SITEPOINT_NOTIFICATION] Failed to dispatch reject notification:', notifErr);
      }
    })();

    return res.status(200).json({ success: true, request: rpcResult });
  } catch (error: any) {
    return res.status(500).json({ error: `Internal server error: ${error.message || 'Unknown error'}` });
  }
});

/**
 * POST /api/materials/requests/:id/restore
 * Restores an archived or cancelled draft request.
 */
materialsLogisticsRouter.post('/materials/requests/:id/restore', async (req: Request, res: Response) => {
  try {
    const auth = await verifyActiveSession(req);
    if (!auth.success) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const { user, companyId, role, serverSupabase } = auth;
    const { id } = req.params;
    const { idempotencyKey, reason } = req.body;

    if (!idempotencyKey || typeof idempotencyKey !== 'string') {
      return res.status(400).json({ error: 'idempotencyKey is required.' });
    }

    const { data: existing, error: fetchError } = await serverSupabase
      .from('material_requests')
      .select('id, site_id, status, company_id')
      .eq('id', id)
      .eq('company_id', companyId)
      .maybeSingle();

    if (fetchError || !existing) {
      return res.status(404).json({ error: 'Material request not found.' });
    }

    const access = await verifyCallerSiteAccess(serverSupabase, companyId, user.id, role, existing.site_id);
    if (!access.hasAccess) {
      return res.status(access.statusCode).json({ error: access.error });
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
      const msg = rpcError.message;
      const status = msg.includes('IDEMPOTENCY_KEY_CONFLICT') ? 409
        : (msg.includes('FORBIDDEN') ? 403 : 400);
      return res.status(status).json({ error: `Failed to restore material request: ${msg}` });
    }

    await writeAuditLog(
      serverSupabase,
      companyId,
      user.id,
      'MATERIAL_REQUEST_RESTORED',
      id,
      { siteId: existing.site_id, reason },
      req
    );

    return res.status(200).json({ success: true, request: rpcResult });
  } catch (error: any) {
    return res.status(500).json({ error: `Internal server error: ${error.message || 'Unknown error'}` });
  }
});

/**
 * POST /api/materials/requests/archive-drafts
 * Archives stale draft requests inactive for 30+ days.
 * Allowed roles: Boss only.
 */
materialsLogisticsRouter.post('/materials/requests/archive-drafts', async (req: Request, res: Response) => {
  try {
    const auth = await verifyActiveSession(req);
    if (!auth.success) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const { user, companyId, role, serverSupabase } = auth;

    if (role !== 'boss') {
      return res.status(403).json({ error: 'Access denied. Only Company Boss can trigger draft archival.' });
    }

    const { data: archivedCount, error: rpcError } = await serverSupabase.rpc(
      'archive_inactive_draft_material_requests',
      {
        p_company_id: companyId,
      }
    );

    if (rpcError) {
      return res.status(500).json({ error: `Failed to archive inactive drafts: ${rpcError.message}` });
    }

    await writeAuditLog(
      serverSupabase,
      companyId,
      user.id,
      'MATERIAL_REQUESTS_DRAFTS_ARCHIVED',
      companyId,
      { archivedCount },
      req
    );

    return res.status(200).json({ success: true, archivedCount: archivedCount || 0 });
  } catch (error: any) {
    return res.status(500).json({ error: `Internal server error: ${error.message || 'Unknown error'}` });
  }
});

// ==============================================================================
// 2. MATERIAL TRANSFERS & MULTI-TRUCK DISPATCH
// ==============================================================================

/**
 * GET /api/materials/transfers
 * Lists inter-site transfers with filtering.
 */
materialsLogisticsRouter.get('/materials/transfers', async (req: Request, res: Response) => {
  try {
    const auth = await verifyActiveSession(req);
    if (!auth.success) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const { user, companyId, role, serverSupabase } = auth;
    const { sourceSiteId, destinationSiteId, status, page = '1', limit = '50' } = req.query;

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

    // Role-based visibility
    if (role !== 'boss') {
      const { data: assignments } = await serverSupabase
        .from('site_assignments')
        .select('site_id')
        .eq('company_id', companyId)
        .eq('user_id', user.id)
        .eq('status', 'active');

      const assignedSiteIds = (assignments || []).map((a: any) => a.site_id);
      if (assignedSiteIds.length === 0) {
        return res.status(200).json({ success: true, transfers: [], total: 0 });
      }

      // Filter: user must be assigned to either source OR destination site
      query = query.or(`source_site_id.in.(${assignedSiteIds.join(',')}),destination_site_id.in.(${assignedSiteIds.join(',')})`);
    }

    const { data: rows, count, error } = await query;
    if (error) {
      return res.status(500).json({ error: `Failed to load material transfers: ${error.message}` });
    }

    return res.status(200).json({
      success: true,
      transfers: rows || [],
      total: count || 0,
      page: parsedPage,
      limit: parsedLimit,
    });
  } catch (error: any) {
    return res.status(500).json({ error: `Internal server error: ${error.message || 'Unknown error'}` });
  }
});

/**
 * GET /api/materials/transfers/:id
 * Retrieves a single transfer with items, trucks, receipt events, and activity log.
 */
materialsLogisticsRouter.get('/materials/transfers/:id', async (req: Request, res: Response) => {
  try {
    const auth = await verifyActiveSession(req);
    if (!auth.success) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const { user, companyId, role, serverSupabase } = auth;
    const { id } = req.params;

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
      return res.status(404).json({ error: 'Material transfer not found.' });
    }

    // Role check: non-boss must have access to either source or destination site
    if (role !== 'boss') {
      const srcAccess = await verifyCallerSiteAccess(serverSupabase, companyId, user.id, role, transfer.source_site_id);
      const dstAccess = await verifyCallerSiteAccess(serverSupabase, companyId, user.id, role, transfer.destination_site_id);
      if (!srcAccess.hasAccess && !dstAccess.hasAccess) {
        return res.status(403).json({ error: 'Access denied. You are not assigned to either transfer site.' });
      }
    }

    return res.status(200).json({ success: true, transfer });
  } catch (error: any) {
    return res.status(500).json({ error: `Internal server error: ${error.message || 'Unknown error'}` });
  }
});

/**
 * POST /api/materials/transfers
 * Creates a material transfer in DRAFT status.
 * Allowed roles: Boss, PM assigned to BOTH source and destination sites. SE forbidden (403).
 */
materialsLogisticsRouter.post('/materials/transfers', async (req: Request, res: Response) => {
  try {
    const auth = await verifyActiveSession(req);
    if (!auth.success) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const { user, companyId, role, serverSupabase } = auth;
    const { sourceSiteId, destinationSiteId, sourceRequestId, notes, items, idempotencyKey } = req.body;

    // RBAC: SE strictly forbidden
    if (role === 'site_engineer') {
      return res.status(403).json({ 
        error: 'Access denied. Site Engineers are not authorized to create or authorize material transfers.' 
      });
    }

    if (!sourceSiteId || !destinationSiteId || typeof sourceSiteId !== 'string' || typeof destinationSiteId !== 'string') {
      return res.status(400).json({ error: 'sourceSiteId and destinationSiteId are required.' });
    }

    if (sourceSiteId === destinationSiteId) {
      return res.status(400).json({ error: 'Source and destination sites must be different.' });
    }

    if (!items || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'At least one material transfer item is required.' });
    }

    if (!idempotencyKey || typeof idempotencyKey !== 'string') {
      return res.status(400).json({ error: 'idempotencyKey is required.' });
    }

    // Role check: PM must be assigned to BOTH source AND destination
    if (role === 'project_manager') {
      const srcAccess = await verifyCallerSiteAccess(serverSupabase, companyId, user.id, role, sourceSiteId);
      const dstAccess = await verifyCallerSiteAccess(serverSupabase, companyId, user.id, role, destinationSiteId);
      if (!srcAccess.hasAccess || !dstAccess.hasAccess) {
        return res.status(403).json({ 
          error: 'Access denied. Project Manager must be actively assigned to both source and destination sites.' 
        });
      }
    } else if (role === 'boss') {
      // Boss verification
      const srcAccess = await verifyCallerSiteAccess(serverSupabase, companyId, user.id, role, sourceSiteId);
      const dstAccess = await verifyCallerSiteAccess(serverSupabase, companyId, user.id, role, destinationSiteId);
      if (!srcAccess.hasAccess || !dstAccess.hasAccess) {
        return res.status(404).json({ error: 'One or both sites do not belong to your company.' });
      }
    }

    const formattedItems = [];
    for (const item of items) {
      const { materialItemId, requestedQuantity, requestItemId, request_item_id } = item;
      const qty = typeof requestedQuantity === 'number' ? requestedQuantity : parseFloat(requestedQuantity);
      if (!materialItemId || isNaN(qty) || qty <= 0) {
        return res.status(400).json({ error: 'Each transfer item must have a valid materialItemId and quantity > 0.' });
      }
      formattedItems.push({
        material_item_id: materialItemId,
        quantity: qty,
        request_item_id: requestItemId || request_item_id || null,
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
      const msg = rpcError.message;
      const status = msg.includes('IDEMPOTENCY_KEY_CONFLICT') ? 409
        : (msg.includes('FORBIDDEN') ? 403 : 400);
      return res.status(status).json({ error: `Failed to create transfer: ${msg}` });
    }

    await writeAuditLog(
      serverSupabase,
      companyId,
      user.id,
      'MATERIAL_TRANSFER_CREATED',
      rpcResult.transfer_id,
      { sourceSiteId, destinationSiteId, transferNumber: rpcResult.transfer_number },
      req
    );

    return res.status(201).json({ success: true, transfer: rpcResult });
  } catch (error: any) {
    return res.status(500).json({ error: `Internal server error: ${error.message || 'Unknown error'}` });
  }
});

/**
 * POST /api/materials/transfers/:id/dispatch
 * Dispatches one or more vehicles carrying transfer line items.
 * Allowed roles: Boss, PM assigned to both sites. SE forbidden (403).
 */
materialsLogisticsRouter.post('/materials/transfers/:id/dispatch', async (req: Request, res: Response) => {
  try {
    const auth = await verifyActiveSession(req);
    if (!auth.success) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const { user, companyId, role, serverSupabase } = auth;
    const { id } = req.params;
    const { idempotencyKey, trucks } = req.body;

    if (role === 'site_engineer') {
      return res.status(403).json({ 
        error: 'Access denied. Site Engineers are not authorized to dispatch transfers.' 
      });
    }

    if (!idempotencyKey || typeof idempotencyKey !== 'string') {
      return res.status(400).json({ error: 'idempotencyKey is required.' });
    }

    if (!trucks || !Array.isArray(trucks) || trucks.length === 0) {
      return res.status(400).json({ error: 'trucks array is required and must contain at least one truck.' });
    }

    // Validate each truck: truck_number and driver_name are mandatory (>= 2 chars)
    const formattedTrucks = [];
    for (const t of trucks) {
      const { truckNumber, truck_number, driverName, driver_name, driverContact, driver_contact, waybillEvidenceId, waybill_evidence_id, items } = t;
      const tNum = (truckNumber || truck_number || '').trim();
      const dName = (driverName || driver_name || '').trim();

      if (tNum.length < 2) {
        return res.status(400).json({ error: 'Truck number is mandatory and must be at least 2 characters.' });
      }

      if (dName.length < 2) {
        return res.status(400).json({ error: 'Driver name is mandatory and must be at least 2 characters.' });
      }

      if (!items || !Array.isArray(items) || items.length === 0) {
        return res.status(400).json({ error: `Truck '${tNum}' must carry at least one dispatched line item.` });
      }

      const formattedTruckItems = [];
      for (const item of items) {
        const { transferItemId, transfer_item_id, dispatchedQuantity, dispatched_quantity } = item;
        const itemId = transferItemId || transfer_item_id;
        const qty = typeof dispatchedQuantity === 'number' ? dispatchedQuantity : (
          typeof dispatched_quantity === 'number' ? dispatched_quantity : parseFloat(dispatchedQuantity || dispatched_quantity)
        );

        if (!itemId || isNaN(qty) || qty <= 0) {
          return res.status(400).json({ error: `Item on truck '${tNum}' must have a valid transferItemId and quantity > 0.` });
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

    // Check transfer
    const { data: transfer, error: fetchError } = await serverSupabase
      .from('material_transfers')
      .select('id, source_site_id, destination_site_id, status, company_id, transfer_number, created_by')
      .eq('id', id)
      .eq('company_id', companyId)
      .maybeSingle();

    if (fetchError || !transfer) {
      return res.status(404).json({ error: 'Material transfer not found.' });
    }

    if (role === 'project_manager') {
      const srcAccess = await verifyCallerSiteAccess(serverSupabase, companyId, user.id, role, transfer.source_site_id);
      const dstAccess = await verifyCallerSiteAccess(serverSupabase, companyId, user.id, role, transfer.destination_site_id);
      if (!srcAccess.hasAccess || !dstAccess.hasAccess) {
        return res.status(403).json({ 
          error: 'Access denied. Project Manager must be actively assigned to both source and destination sites.' 
        });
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
      return res.status(status).json({ error: `Failed to dispatch transfer: ${msg}` });
    }

    await writeAuditLog(
      serverSupabase,
      companyId,
      user.id,
      'MATERIAL_TRANSFER_DISPATCHED',
      id,
      { truckCount: formattedTrucks.length, newStatus: rpcResult?.status },
      req
    );

    // Non-blocking notification dispatch to destination PMs & SEs (actor excluded)
    (async () => {
      try {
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
        });
      } catch (notifErr) {
        console.warn('[SITEPOINT_NOTIFICATION] Failed to dispatch transfer dispatch notification:', notifErr);
      }
    })();

    return res.status(200).json({ success: true, dispatch: rpcResult });
  } catch (error: any) {
    return res.status(500).json({ error: `Internal server error: ${error.message || 'Unknown error'}` });
  }
});

// ==============================================================================
// 3. TRUCK RECEIVING & VARIANCE ACCOUNTING
// ==============================================================================

/**
 * POST /api/materials/transfers/:id/receive
 * Processes full or partial receipt for a specific truck under a transfer.
 * Allowed roles: Boss, PM or SE assigned to destination site.
 * If returnedQuantity > 0, requires Boss or PM authorization (SE forbidden: 403).
 */
materialsLogisticsRouter.post('/materials/transfers/:id/receive', async (req: Request, res: Response) => {
  try {
    const auth = await verifyActiveSession(req);
    if (!auth.success) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const { user, companyId, role, serverSupabase } = auth;
    const { id } = req.params;
    const { truckId, idempotencyKey, receiptItems, evidenceIds = [], recipientNotes } = req.body;

    if (!truckId || typeof truckId !== 'string') {
      return res.status(400).json({ error: 'truckId is required.' });
    }

    if (!idempotencyKey || typeof idempotencyKey !== 'string') {
      return res.status(400).json({ error: 'idempotencyKey is required.' });
    }

    if (!receiptItems || !Array.isArray(receiptItems) || receiptItems.length === 0) {
      return res.status(400).json({ error: 'receiptItems array is required.' });
    }

    // Verify transfer exists
    const { data: transfer, error: fetchError } = await serverSupabase
      .from('material_transfers')
      .select('id, destination_site_id, source_site_id, status, company_id, transfer_number, created_by')
      .eq('id', id)
      .eq('company_id', companyId)
      .maybeSingle();

    if (fetchError || !transfer) {
      return res.status(404).json({ error: 'Material transfer not found.' });
    }

    // Authorization: caller must have access to destination site
    const destAccess = await verifyCallerSiteAccess(serverSupabase, companyId, user.id, role, transfer.destination_site_id);
    if (!destAccess.hasAccess) {
      return res.status(destAccess.statusCode).json({ 
        error: 'Access denied. You must be assigned to the destination site to receive shipments.' 
      });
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
        return res.status(400).json({ error: 'Each receipt item must specify a transferItemId.' });
      }

      if (recv < 0 || variance < 0 || ret < 0) {
        return res.status(400).json({ error: 'Receipt quantities cannot be negative.' });
      }

      if (recv + variance + ret === 0) {
        return res.status(400).json({ error: `Receipt item ${itemId} specifies zero total movement.` });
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

    // Return to source authorization: Boss or PM only
    if (hasReturns && role !== 'boss' && role !== 'project_manager') {
      return res.status(403).json({ 
        error: 'Access denied. Only Company Boss or Project Manager can authorize transfer returns to source site.' 
      });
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
      return res.status(status).json({ error: `Failed to receive truck shipment: ${msg}` });
    }

    await writeAuditLog(
      serverSupabase,
      companyId,
      user.id,
      'MATERIAL_TRANSFER_TRUCK_RECEIVED',
      id,
      { truckId, isFinalForTruck: rpcResult?.is_final_for_truck, transferStatus: rpcResult?.transfer_status },
      req
    );

    // Non-blocking notification dispatch
    (async () => {
      try {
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
          });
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
          });
        }
      } catch (notifErr) {
        console.warn('[SITEPOINT_NOTIFICATION] Failed to dispatch receive notification:', notifErr);
      }
    })();

    return res.status(200).json({ success: true, receipt: rpcResult });
  } catch (error: any) {
    return res.status(500).json({ error: `Internal server error: ${error.message || 'Unknown error'}` });
  }
});

// ==============================================================================
// 4. R2 STAGED EVIDENCE MANAGEMENT
// ==============================================================================

/**
 * POST /api/materials/evidence/stage
 * Registers an uploaded evidence object into R2 staging.
 */
materialsLogisticsRouter.post('/materials/evidence/stage', async (req: Request, res: Response) => {
  try {
    const auth = await verifyActiveSession(req);
    if (!auth.success) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const { user, companyId, serverSupabase } = auth;
    const { objectKey, originalFilename, mimeType, fileSizeBytes, sha256Checksum } = req.body;

    if (!objectKey || typeof objectKey !== 'string') {
      return res.status(400).json({ error: 'objectKey is required.' });
    }

    if (!originalFilename || typeof originalFilename !== 'string') {
      return res.status(400).json({ error: 'originalFilename is required.' });
    }

    if (!mimeType || typeof mimeType !== 'string') {
      return res.status(400).json({ error: 'mimeType is required.' });
    }

    const size = typeof fileSizeBytes === 'number' ? fileSizeBytes : parseInt(fileSizeBytes, 10);
    if (isNaN(size) || size <= 0) {
      return res.status(400).json({ error: 'fileSizeBytes must be a positive integer.' });
    }

    if (!sha256Checksum || typeof sha256Checksum !== 'string' || sha256Checksum.length !== 64) {
      return res.status(400).json({ error: 'sha256Checksum must be a 64-character hex string.' });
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
      return res.status(500).json({ error: `Failed to register staged upload: ${insertError?.message || 'Database error'}` });
    }

    return res.status(201).json({ success: true, uploadId: staged.id, staged });
  } catch (error: any) {
    return res.status(500).json({ error: `Internal server error: ${error.message || 'Unknown error'}` });
  }
});

/**
 * GET /api/materials/evidence/:id
 * Retrieves evidence metadata for a staged upload.
 * Authorization Rule:
 * Strictly Company Boss can view/download protected evidence belonging to their company.
 * PM and SE users (including the original uploader) are strictly forbidden (403).
 */
materialsLogisticsRouter.get('/materials/evidence/:id', async (req: Request, res: Response) => {
  try {
    const auth = await verifyActiveSession(req);
    if (!auth.success) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const { user, companyId, role, serverSupabase } = auth;
    const { id } = req.params;

    // Strict Boss-only authorization: PM and SE (including original uploader) cannot view/download evidence
    if (role !== 'boss') {
      return res.status(403).json({ 
        error: 'Access denied. Protected evidence viewing is restricted exclusively to Company Boss.' 
      });
    }

    const { data: upload, error } = await serverSupabase
      .from('r2_staged_uploads')
      .select('*')
      .eq('id', id)
      .eq('company_id', companyId)
      .maybeSingle();

    if (error || !upload) {
      return res.status(404).json({ error: 'Evidence record not found.' });
    }

    // Explicit company ownership alignment check
    if (upload.company_id !== companyId) {
      return res.status(403).json({ 
        error: 'Access denied. Evidence belongs to a different company.' 
      });
    }

    return res.status(200).json({
      success: true,
      evidence: upload,
    });
  } catch (error: any) {
    return res.status(500).json({ error: `Internal server error: ${error.message || 'Unknown error'}` });
  }
});
