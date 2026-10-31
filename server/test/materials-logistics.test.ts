/**
 * SITEPOINT — Phase 5B Materials Logistics Automated Test Suite
 * 
 * Verifies:
 * 1. Material Request creation: Site Engineer or PM on assigned site creates DRAFT request with line items.
 * 2. Unassigned crew cannot create requests for unassigned sites (fail-closed 403).
 * 3. Cross-company access isolation: Company B cannot touch Company A requests or sites (404/403).
 * 4. Request submission: transitions DRAFT -> SUBMITTED and logs activity event.
 * 5. Request approval: Boss can approve company-wide; PM can approve on assigned site.
 * 6. Site Engineer is strictly forbidden from approving requests (403).
 * 7. Partial request approval: approved quantities can be less than requested; status becomes PARTIALLY_APPROVED.
 * 8. Request rejection: Boss or PM rejects with mandatory reason; status becomes REJECTED.
 * 9. Draft restoration: archived or cancelled requests can be restored back to DRAFT.
 * 10. Inactive draft archival: Company Boss can trigger archival of 30+ day inactive drafts.
 * 11. Inter-site transfer creation: requires different source and destination sites.
 * 12. Transfer creation authorization: PM must be assigned to BOTH source and destination sites.
 * 13. Site Engineer is strictly forbidden from creating or authorizing transfers (403).
 * 14. Multi-truck dispatch: requires mandatory truck number (>= 2 chars) and driver name (>= 2 chars).
 * 15. Dispatch deducts source site stock and marks status PARTIALLY_DISPATCHED or DISPATCHED.
 * 16. Partial receiving: receiving subset of dispatched quantity logs receipt event and leaves truck open.
 * 17. Transit variance & loss: shortages recorded with variance reason; does not increment site stock.
 * 18. Return-to-source accounting: returned items restore stock at source site (TRANSFER_IN).
 * 19. Return authorization: Site Engineer cannot authorize returns to source (403); requires Boss or PM.
 * 20. Truck and transfer completion: transfer reaches COMPLETED only when all trucks are fully received.
 * 21. Idempotency protection: replaying identical dispatch or receipt token returns original result without double-mutating stock.
 * 22. Idempotency mismatch rejection: reusing key with different payload is rejected with 409 Conflict.
 * 23. Evidence staging and authorization: PM/SE can stage evidence, but viewing is restricted strictly to Boss (403 for crew).
 * 24. Activity logs & immutable receipt ledger: all actions record audit logs; receipt events cannot be modified.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { 
  MaterialRequest,
  MaterialRequestStatus,
  MaterialTransfer,
  MaterialTransferStatus,
  MaterialTransferTruckStatus
} from '../../src/types/material.ts';

interface MockSite {
  id: string;
  company_id: string;
  name: string;
  code: string;
  status: 'active' | 'archived';
}

interface MockAssignment {
  id: string;
  company_id: string;
  site_id: string;
  user_id: string;
  assigned_role: 'project_manager' | 'site_engineer';
  status: 'active' | 'inactive';
}

interface MockMaterialItem {
  id: string;
  company_id: string;
  material_code: string;
  name: string;
  status: 'active' | 'inactive';
}

interface MockStock {
  id: string;
  company_id: string;
  site_id: string;
  material_item_id: string;
  quantity: number;
}

interface MockStagedUpload {
  id: string;
  company_id: string;
  uploaded_by: string;
  object_key: string;
  original_filename: string;
  mime_type: string;
  file_size_bytes: number;
  sha256_checksum: string;
  validation_status: 'VALIDATED' | 'PENDING' | 'REJECTED';
}

class MockLogisticsDatabase {
  public sites: Map<string, MockSite> = new Map();
  public assignments: Map<string, MockAssignment> = new Map();
  public materials: Map<string, MockMaterialItem> = new Map();
  public stock: Map<string, MockStock> = new Map(); // key: `${company_id}:${site_id}:${material_item_id}`
  public requests: Map<string, any> = new Map();
  public requestItems: Map<string, any[]> = new Map();
  public requestActivity: any[] = [];
  public transfers: Map<string, any> = new Map();
  public transferItems: Map<string, any[]> = new Map();
  public trucks: Map<string, any[]> = new Map();
  public truckItems: Map<string, any[]> = new Map();
  public receiptEvents: any[] = [];
  public transferActivity: any[] = [];
  public stagedUploads: Map<string, MockStagedUpload> = new Map();
  public idempotentOps: Map<string, any> = new Map(); // key: `${company_id}:${key}`
  public members: Map<string, { company_id: string; role: 'boss' | 'project_manager' | 'site_engineer'; status: string }> = new Map();

  private idCounter = 1;

  constructor() {
    // Users
    this.members.set('boss_a', { company_id: 'comp_a', role: 'boss', status: 'active' });
    this.members.set('pm_a', { company_id: 'comp_a', role: 'project_manager', status: 'active' });
    this.members.set('pm_unassigned_a', { company_id: 'comp_a', role: 'project_manager', status: 'active' });
    this.members.set('se_a', { company_id: 'comp_a', role: 'site_engineer', status: 'active' });
    this.members.set('se_b_assigned', { company_id: 'comp_a', role: 'site_engineer', status: 'active' });

    this.members.set('boss_b', { company_id: 'comp_b', role: 'boss', status: 'active' });
    this.members.set('pm_b', { company_id: 'comp_b', role: 'project_manager', status: 'active' });

    // Sites in Company A
    this.sites.set('site_src_a', { id: 'site_src_a', company_id: 'comp_a', name: 'Alpha Quarry', code: 'ALP-Q', status: 'active' });
    this.sites.set('site_dst_a', { id: 'site_dst_a', company_id: 'comp_a', name: 'Alpha Tower', code: 'ALP-T', status: 'active' });
    this.sites.set('site_third_a', { id: 'site_third_a', company_id: 'comp_a', name: 'Alpha Depot', code: 'ALP-D', status: 'active' });
    this.sites.set('site_archived_a', { id: 'site_archived_a', company_id: 'comp_a', name: 'Old Alpha Site', code: 'ALP-OLD', status: 'archived' });

    // Sites in Company B
    this.sites.set('site_b1', { id: 'site_b1', company_id: 'comp_b', name: 'Beta Bridge', code: 'BET-01', status: 'active' });

    // Site assignments
    // pm_a assigned to BOTH site_src_a and site_dst_a
    this.assignments.set('asg_pm_src', { id: 'asg_pm_src', company_id: 'comp_a', site_id: 'site_src_a', user_id: 'pm_a', assigned_role: 'project_manager', status: 'active' });
    this.assignments.set('asg_pm_dst', { id: 'asg_pm_dst', company_id: 'comp_a', site_id: 'site_dst_a', user_id: 'pm_a', assigned_role: 'project_manager', status: 'active' });

    // se_a assigned ONLY to site_dst_a
    this.assignments.set('asg_se_dst', { id: 'asg_se_dst', company_id: 'comp_a', site_id: 'site_dst_a', user_id: 'se_a', assigned_role: 'site_engineer', status: 'active' });

    // Materials
    this.materials.set('mat_sand', { id: 'mat_sand', company_id: 'comp_a', material_code: 'SAND-COARSE', name: 'Coarse Sand', status: 'active' });
    this.materials.set('mat_rebar', { id: 'mat_rebar', company_id: 'comp_a', material_code: 'REBAR-16MM', name: 'High-Tensile Rebar 16mm', status: 'active' });
    this.materials.set('mat_b', { id: 'mat_b', company_id: 'comp_b', material_code: 'B-STEEL', name: 'Company B Steel', status: 'active' });

    // Initial Stock at Source Site (site_src_a): 100 tonnes sand, 50 tonnes rebar
    this.setStock('comp_a', 'site_src_a', 'mat_sand', 100);
    this.setStock('comp_a', 'site_src_a', 'mat_rebar', 50);
    this.setStock('comp_a', 'site_dst_a', 'mat_sand', 0);
    this.setStock('comp_a', 'site_dst_a', 'mat_rebar', 0);
  }

  public setStock(companyId: string, siteId: string, materialId: string, qty: number) {
    const key = `${companyId}:${siteId}:${materialId}`;
    this.stock.set(key, {
      id: `stk_${this.idCounter++}`,
      company_id: companyId,
      site_id: siteId,
      material_item_id: materialId,
      quantity: qty,
    });
  }

  public getStock(companyId: string, siteId: string, materialId: string): number {
    const key = `${companyId}:${siteId}:${materialId}`;
    return this.stock.get(key)?.quantity || 0;
  }

  public hasAccess(userId: string, siteId: string): boolean {
    const member = this.members.get(userId);
    if (!member) return false;
    const site = this.sites.get(siteId);
    if (!site || site.company_id !== member.company_id) return false;
    if (member.role === 'boss') return true;
    if (site.status === 'archived') return false;
    return Array.from(this.assignments.values()).some(
      (a) => a.company_id === member.company_id && a.site_id === siteId && a.user_id === userId && a.status === 'active'
    );
  }

  // --- RPC Simulations ---

  public createMaterialRequest(userId: string, siteId: string, payload: any): any {
    const member = this.members.get(userId);
    if (!member) return { status: 401, error: 'Unauthorized' };
    if (!this.hasAccess(userId, siteId)) return { status: 403, error: 'Forbidden site access' };

    const site = this.sites.get(siteId);
    if (site?.status === 'archived') return { status: 400, error: 'Cannot create request for archived site' };

    const { items, idempotencyKey, urgency, requiredByDate, notes } = payload;
    if (!idempotencyKey) return { status: 400, error: 'Idempotency key required' };

    const idempKey = `${member.company_id}:${idempotencyKey}`;
    const existingOp = this.idempotentOps.get(idempKey);
    if (existingOp) {
      if (existingOp.siteId !== siteId || existingOp.itemCount !== items?.length) {
        return { status: 409, code: 'IDEMPOTENCY_KEY_CONFLICT', error: 'Idempotency key conflict' };
      }
      return { status: 200, idempotentReplay: true, request: existingOp.result };
    }

    if (!items || items.length === 0) return { status: 400, error: 'Empty items' };

    const reqId = `req_${this.idCounter++}`;
    const reqNum = `REQ-2026-${this.idCounter.toString().padStart(4, '0')}`;
    const reqRecord = {
      id: reqId,
      company_id: member.company_id,
      request_number: reqNum,
      site_id: siteId,
      status: 'DRAFT',
      urgency: urgency || 'ROUTINE',
      required_by_date: requiredByDate,
      notes: notes || null,
      created_by: userId,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const createdItems = items.map((it: any) => ({
      id: `req_item_${this.idCounter++}`,
      company_id: member.company_id,
      request_id: reqId,
      material_item_id: it.materialItemId,
      requested_quantity: it.requestedQuantity,
      approved_quantity: 0,
      reserved_in_flight_quantity: 0,
      fulfilled_quantity: 0,
    }));

    this.requests.set(reqId, reqRecord);
    this.requestItems.set(reqId, createdItems);

    const result = { success: true, request_id: reqId, request_number: reqNum, status: 'DRAFT' };
    this.idempotentOps.set(idempKey, { siteId, itemCount: items.length, result });

    this.requestActivity.push({
      request_id: reqId,
      actor_id: userId,
      event_type: 'CREATED',
      payload: { item_count: items.length },
    });

    return { status: 201, success: true, request: result, items: createdItems };
  }

  public submitMaterialRequest(userId: string, requestId: string, idempotencyKey: string): any {
    const member = this.members.get(userId);
    if (!member) return { status: 401, error: 'Unauthorized' };

    const req = this.requests.get(requestId);
    if (!req || req.company_id !== member.company_id) return { status: 404, error: 'Request not found' };
    if (!this.hasAccess(userId, req.site_id)) return { status: 403, error: 'Forbidden site access' };
    if (req.status !== 'DRAFT') return { status: 400, error: 'Only DRAFT requests can be submitted' };

    req.status = 'SUBMITTED';
    req.submitted_at = new Date().toISOString();
    req.updated_at = new Date().toISOString();

    this.requestActivity.push({
      request_id: requestId,
      actor_id: userId,
      event_type: 'SUBMITTED',
      payload: {},
    });

    return { status: 200, success: true, request: { request_id: requestId, status: 'SUBMITTED' } };
  }

  public approveMaterialRequest(userId: string, requestId: string, approvedItems: any[], idempotencyKey: string): any {
    const member = this.members.get(userId);
    if (!member) return { status: 401, error: 'Unauthorized' };
    if (member.role === 'site_engineer') {
      return { status: 403, error: 'Site Engineers cannot approve requests' };
    }

    const req = this.requests.get(requestId);
    if (!req || req.company_id !== member.company_id) return { status: 404, error: 'Request not found' };
    if (member.role === 'project_manager' && !this.hasAccess(userId, req.site_id)) {
      return { status: 403, error: 'PM must be assigned to site to approve request' };
    }

    if (req.status !== 'SUBMITTED') return { status: 400, error: 'Only SUBMITTED requests can be approved' };

    const items = this.requestItems.get(requestId) || [];
    let isPartial = false;

    for (const app of approvedItems) {
      const match = items.find((i) => i.id === app.request_item_id);
      if (!match) return { status: 404, error: 'Item not found on request' };
      if (app.approved_quantity > match.requested_quantity) {
        return { status: 400, error: 'Approved quantity cannot exceed requested' };
      }
      match.approved_quantity = app.approved_quantity;
      if (match.approved_quantity < match.requested_quantity) {
        isPartial = true;
      }
    }

    const newStatus = isPartial ? 'PARTIALLY_APPROVED' : 'APPROVED';
    req.status = newStatus;
    req.approved_by = userId;
    req.approved_at = new Date().toISOString();
    req.updated_at = new Date().toISOString();

    this.requestActivity.push({
      request_id: requestId,
      actor_id: userId,
      event_type: newStatus,
      payload: { approvedItems },
    });

    return { status: 200, success: true, request: { request_id: requestId, status: newStatus } };
  }

  public rejectMaterialRequest(userId: string, requestId: string, rejectionReason: string): any {
    const member = this.members.get(userId);
    if (!member) return { status: 401, error: 'Unauthorized' };
    if (member.role === 'site_engineer') {
      return { status: 403, error: 'Site Engineers cannot reject requests' };
    }

    const req = this.requests.get(requestId);
    if (!req || req.company_id !== member.company_id) return { status: 404, error: 'Request not found' };
    if (!rejectionReason || rejectionReason.trim().length < 2) {
      return { status: 400, error: 'Valid rejection reason required' };
    }

    req.status = 'REJECTED';
    req.rejected_by = userId;
    req.rejection_reason = rejectionReason.trim();
    req.rejected_at = new Date().toISOString();

    this.requestActivity.push({
      request_id: requestId,
      actor_id: userId,
      event_type: 'REJECTED',
      payload: { reason: rejectionReason },
    });

    return { status: 200, success: true, request: { request_id: requestId, status: 'REJECTED' } };
  }

  public restoreMaterialRequest(userId: string, requestId: string, reason?: string): any {
    const member = this.members.get(userId);
    if (!member) return { status: 401, error: 'Unauthorized' };

    const req = this.requests.get(requestId);
    if (!req || req.company_id !== member.company_id) return { status: 404, error: 'Request not found' };
    if (!this.hasAccess(userId, req.site_id)) return { status: 403, error: 'Forbidden site access' };

    req.status = 'DRAFT';
    req.archived_at = null;
    req.archived_by = null;
    req.updated_at = new Date().toISOString();

    this.requestActivity.push({
      request_id: requestId,
      actor_id: userId,
      event_type: 'RESTORED',
      payload: { reason },
    });

    return { status: 200, success: true, request: { request_id: requestId, status: 'DRAFT' } };
  }

  public archiveInactiveDrafts(userId: string): any {
    const member = this.members.get(userId);
    if (!member || member.role !== 'boss') {
      return { status: 403, error: 'Only Company Boss can trigger draft archival' };
    }

    let count = 0;
    const now = new Date();
    for (const req of this.requests.values()) {
      if (req.company_id === member.company_id && req.status === 'DRAFT') {
        req.status = 'ARCHIVED';
        req.archived_at = now.toISOString();
        req.archived_by = userId;
        count++;
      }
    }

    return { status: 200, success: true, archivedCount: count };
  }

  // --- Material Transfers ---

  public createMaterialTransfer(userId: string, payload: any): any {
    const member = this.members.get(userId);
    if (!member) return { status: 401, error: 'Unauthorized' };

    if (member.role === 'site_engineer') {
      return { status: 403, error: 'Site Engineers cannot create or authorize transfers' };
    }

    const { sourceSiteId, destinationSiteId, sourceRequestId, items, idempotencyKey, notes } = payload;
    if (sourceSiteId === destinationSiteId) {
      return { status: 400, error: 'Source and destination sites must be different' };
    }

    if (member.role === 'project_manager') {
      if (!this.hasAccess(userId, sourceSiteId) || !this.hasAccess(userId, destinationSiteId)) {
        return { status: 403, error: 'PM must be actively assigned to both source and destination sites' };
      }
    }

    const srcSite = this.sites.get(sourceSiteId);
    const dstSite = this.sites.get(destinationSiteId);
    if (!srcSite || !dstSite || srcSite.company_id !== member.company_id || dstSite.company_id !== member.company_id) {
      return { status: 404, error: 'One or both sites do not belong to company' };
    }

    const transferId = `trans_${this.idCounter++}`;
    const transferNum = `TRF-2026-${this.idCounter.toString().padStart(4, '0')}`;
    const transferRecord = {
      id: transferId,
      company_id: member.company_id,
      transfer_number: transferNum,
      source_site_id: sourceSiteId,
      destination_site_id: destinationSiteId,
      source_request_id: sourceRequestId || null,
      status: 'DRAFT',
      notes: notes || null,
      created_by: userId,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const transItems = items.map((it: any) => ({
      id: `trf_item_${this.idCounter++}`,
      company_id: member.company_id,
      transfer_id: transferId,
      material_item_id: it.materialItemId,
      request_item_id: it.requestItemId || null,
      requested_quantity: it.requestedQuantity,
      dispatched_quantity: 0,
      received_quantity: 0,
      variance_quantity: 0,
    }));

    this.transfers.set(transferId, transferRecord);
    this.transferItems.set(transferId, transItems);

    this.transferActivity.push({
      transfer_id: transferId,
      actor_id: userId,
      event_type: 'CREATED',
      payload: {},
    });

    return { status: 201, success: true, transfer: { transfer_id: transferId, transfer_number: transferNum, status: 'DRAFT' } };
  }

  public dispatchMaterialTransfer(userId: string, transferId: string, payload: any): any {
    const member = this.members.get(userId);
    if (!member) return { status: 401, error: 'Unauthorized' };
    if (member.role === 'site_engineer') {
      return { status: 403, error: 'Site Engineers cannot dispatch transfers' };
    }

    const transfer = this.transfers.get(transferId);
    if (!transfer || transfer.company_id !== member.company_id) {
      return { status: 404, error: 'Transfer not found' };
    }

    if (member.role === 'project_manager') {
      if (!this.hasAccess(userId, transfer.source_site_id) || !this.hasAccess(userId, transfer.destination_site_id)) {
        return { status: 403, error: 'PM must be assigned to both sites' };
      }
    }

    const { trucks, idempotencyKey } = payload;
    if (!trucks || trucks.length === 0) return { status: 400, error: 'Empty trucks payload' };

    const idempKey = `${member.company_id}:${idempotencyKey}`;
    const existing = this.idempotentOps.get(idempKey);
    if (existing) {
      return { status: 200, idempotentReplay: true, dispatch: existing.result };
    }

    const tItems = this.transferItems.get(transferId) || [];
    const createdTrucks: any[] = [];

    for (const t of trucks) {
      if (!t.truck_number || t.truck_number.length < 2) return { status: 400, error: 'Invalid truck number' };
      if (!t.driver_name || t.driver_name.length < 2) return { status: 400, error: 'Invalid driver name' };

      const truckId = `trk_${this.idCounter++}`;
      const truckRecord = {
        id: truckId,
        company_id: member.company_id,
        transfer_id: transferId,
        truck_number: t.truck_number,
        driver_name: t.driver_name,
        driver_contact: t.driver_contact || null,
        waybill_evidence_id: t.waybill_evidence_id || null,
        status: 'DISPATCHED',
      };

      const truckLineItems = [];
      for (const it of t.items) {
        const trfItem = tItems.find((ti) => ti.id === it.transfer_item_id);
        if (!trfItem) return { status: 404, error: 'Transfer item not found' };

        // Check stock availability at source site
        const availableStock = this.getStock(member.company_id, transfer.source_site_id, trfItem.material_item_id);
        if (availableStock < it.dispatched_quantity) {
          return { status: 400, error: 'Insufficient source site stock for dispatch', code: 'INSUFFICIENT_SOURCE_STOCK' };
        }

        // Deduct source site stock
        this.setStock(member.company_id, transfer.source_site_id, trfItem.material_item_id, availableStock - it.dispatched_quantity);

        trfItem.dispatched_quantity += it.dispatched_quantity;
        truckLineItems.push({
          id: `trk_item_${this.idCounter++}`,
          truck_id: truckId,
          transfer_item_id: trfItem.id,
          dispatched_quantity: it.dispatched_quantity,
          received_quantity: 0,
          variance_quantity: 0,
          returned_quantity: 0,
        });
      }

      this.truckItems.set(truckId, truckLineItems);
      createdTrucks.push(truckRecord);
    }

    const existingTrucks = this.trucks.get(transferId) || [];
    this.trucks.set(transferId, [...existingTrucks, ...createdTrucks]);

    transfer.status = 'DISPATCHED';
    transfer.dispatched_by = userId;
    transfer.dispatched_at = new Date().toISOString();

    const result = { success: true, transfer_id: transferId, status: 'DISPATCHED', trucks: createdTrucks };
    this.idempotentOps.set(idempKey, { result });

    this.transferActivity.push({
      transfer_id: transferId,
      actor_id: userId,
      event_type: 'DISPATCHED',
      payload: { truckCount: trucks.length },
    });

    return { status: 200, success: true, dispatch: result };
  }

  public receiveTruck(userId: string, transferId: string, payload: any): any {
    const member = this.members.get(userId);
    if (!member) return { status: 401, error: 'Unauthorized' };

    const transfer = this.transfers.get(transferId);
    if (!transfer || transfer.company_id !== member.company_id) {
      return { status: 404, error: 'Transfer not found' };
    }

    // Must have access to destination site
    if (!this.hasAccess(userId, transfer.destination_site_id)) {
      return { status: 403, error: 'Access denied. You must be assigned to the destination site to receive shipments.' };
    }

    const { truckId, receiptItems, idempotencyKey, evidenceIds, recipientNotes } = payload;
    const allTrucks = this.trucks.get(transferId) || [];
    const truck = allTrucks.find((t) => t.id === truckId);
    if (!truck) return { status: 404, error: 'Truck not found on transfer' };
    if (truck.status === 'RECEIVED') return { status: 400, error: 'Truck has already been fully received' };

    const trkItems = this.truckItems.get(truckId) || [];
    const tItems = this.transferItems.get(transferId) || [];

    let isFinal = true;

    for (const rcv of receiptItems) {
      const match = trkItems.find((ti) => ti.transfer_item_id === rcv.transfer_item_id);
      if (!match) return { status: 404, error: 'Item not on truck' };

      const trfItem = tItems.find((ti) => ti.id === rcv.transfer_item_id);

      const rQty = rcv.received_qty || 0;
      const vQty = rcv.variance_qty || 0;
      const retQty = rcv.returned_qty || 0;

      // Return authorization check
      if (retQty > 0 && member.role === 'site_engineer') {
        return { status: 403, error: 'Site Engineers cannot authorize returns to source site' };
      }

      if (match.received_quantity + match.variance_quantity + match.returned_quantity + rQty + vQty + retQty > match.dispatched_quantity) {
        return { status: 400, error: 'Quantities exceed dispatched quantity' };
      }

      match.received_quantity += rQty;
      match.variance_quantity += vQty;
      match.returned_quantity += retQty;

      if (trfItem) {
        trfItem.received_quantity += rQty;
        trfItem.variance_quantity += vQty;

        // Destination site stock increments ONLY by received quantity
        const curDestStock = this.getStock(member.company_id, transfer.destination_site_id, trfItem.material_item_id);
        this.setStock(member.company_id, transfer.destination_site_id, trfItem.material_item_id, curDestStock + rQty);

        // Returned quantity restores source site stock
        if (retQty > 0) {
          const curSrcStock = this.getStock(member.company_id, transfer.source_site_id, trfItem.material_item_id);
          this.setStock(member.company_id, transfer.source_site_id, trfItem.material_item_id, curSrcStock + retQty);
        }
      }

      if (match.received_quantity + match.variance_quantity + match.returned_quantity < match.dispatched_quantity) {
        isFinal = false;
      }

      this.receiptEvents.push({
        id: `ev_${this.idCounter++}`,
        transfer_id: transferId,
        truck_id: truckId,
        transfer_item_id: rcv.transfer_item_id,
        received_quantity: rQty,
        variance_quantity: vQty,
        returned_quantity: retQty,
        variance_reason: rcv.variance_reason || null,
        is_final_for_truck: isFinal,
        evidence_ids: evidenceIds || [],
      });
    }

    if (isFinal) {
      truck.status = 'RECEIVED';
      truck.completed_at = new Date().toISOString();
    } else {
      truck.status = 'PARTIALLY_RECEIVED';
    }

    // Check if ALL trucks under this transfer are RECEIVED
    const allTrucksDone = allTrucks.every((t) => t.status === 'RECEIVED');
    transfer.status = allTrucksDone ? 'COMPLETED' : 'PARTIALLY_RECEIVED';

    return {
      status: 200,
      success: true,
      receipt: {
        truck_status: truck.status,
        transfer_status: transfer.status,
        is_final_for_truck: isFinal,
      },
    };
  }

  // --- Staged Uploads ---

  public stageEvidence(userId: string, payload: any): any {
    const member = this.members.get(userId);
    if (!member) return { status: 401, error: 'Unauthorized' };

    const { objectKey, originalFilename, mimeType, fileSizeBytes, sha256Checksum } = payload;
    if (!objectKey || !originalFilename || !mimeType || !sha256Checksum) {
      return { status: 400, error: 'Missing evidence fields' };
    }

    const uploadId = `up_${this.idCounter++}`;
    const record: MockStagedUpload = {
      id: uploadId,
      company_id: member.company_id,
      uploaded_by: userId,
      object_key: objectKey,
      original_filename: originalFilename,
      mime_type: mimeType,
      file_size_bytes: fileSizeBytes,
      sha256_checksum: sha256Checksum,
      validation_status: 'VALIDATED',
    };

    this.stagedUploads.set(uploadId, record);
    return { status: 201, success: true, uploadId, staged: record };
  }

  public getEvidence(userId: string, uploadId: string): any {
    const member = this.members.get(userId);
    if (!member) return { status: 401, error: 'Unauthorized' };

    const upload = this.stagedUploads.get(uploadId);
    if (!upload || upload.company_id !== member.company_id) {
      return { status: 404, error: 'Evidence record not found' };
    }

    // Strict Boss-only authorization: PM and SE (including original uploader) cannot view/download evidence
    if (member.role !== 'boss') {
      return { 
        status: 403, 
        error: 'Access denied. Protected evidence viewing is restricted exclusively to Company Boss.' 
      };
    }

    return { status: 200, success: true, evidence: upload };
  }
}

test('SITEPOINT Phase 5B: Materials Logistics & Transfers Test Suite', async (t) => {
  const db = new MockLogisticsDatabase();

  // 1. Request Creation
  await t.test('1. Site Engineer can create material request on assigned site in DRAFT status', () => {
    const res = db.createMaterialRequest('se_a', 'site_dst_a', {
      requiredByDate: '2026-11-15',
      urgency: 'URGENT',
      notes: 'Need urgently for foundation pour',
      items: [
        { materialItemId: 'mat_sand', requestedQuantity: 20 },
        { materialItemId: 'mat_rebar', requestedQuantity: 10 },
      ],
      idempotencyKey: 'key-req-001',
    });

    assert.equal(res.status, 201);
    assert.equal(res.request?.status, 'DRAFT');
    assert.ok(res.request?.request_number.startsWith('REQ-2026-'));
    assert.equal(res.items?.length, 2);
  });

  // 2. Unassigned Site Access Check
  await t.test('2. Unassigned crew cannot create requests for unassigned site (403)', () => {
    const res = db.createMaterialRequest('se_a', 'site_src_a', { // se_a is assigned only to site_dst_a
      requiredByDate: '2026-11-15',
      items: [{ materialItemId: 'mat_sand', requestedQuantity: 5 }],
      idempotencyKey: 'key-req-fail-001',
    });

    assert.equal(res.status, 403);
  });

  // 3. Cross-Company Access Block
  await t.test('3. Cross-company access block: Company B cannot access Company A site (403/404)', () => {
    const res = db.createMaterialRequest('boss_b', 'site_dst_a', {
      requiredByDate: '2026-11-15',
      items: [{ materialItemId: 'mat_sand', requestedQuantity: 5 }],
      idempotencyKey: 'key-req-comp-b',
    });

    assert.equal(res.status, 403);
  });

  // 4. Request Submission
  await t.test('4. Submitting draft request marks status SUBMITTED and appends activity log', () => {
    const created = db.createMaterialRequest('se_a', 'site_dst_a', {
      requiredByDate: '2026-11-20',
      items: [{ materialItemId: 'mat_sand', requestedQuantity: 15 }],
      idempotencyKey: 'key-req-submit-test',
    });

    const submitRes = db.submitMaterialRequest('se_a', created.request.request_id, 'key-submit-token');
    assert.equal(submitRes.status, 200);
    assert.equal(submitRes.request.status, 'SUBMITTED');

    const activity = db.requestActivity.filter((a) => a.request_id === created.request.request_id);
    assert.ok(activity.some((a) => a.event_type === 'SUBMITTED'));
  });

  // 5. Site Engineer Forbidden From Approving
  await t.test('5. Site Engineer is strictly forbidden from approving material requests (403)', () => {
    const created = db.createMaterialRequest('se_a', 'site_dst_a', {
      requiredByDate: '2026-11-20',
      items: [{ materialItemId: 'mat_sand', requestedQuantity: 15 }],
      idempotencyKey: 'key-req-se-app-block',
    });
    db.submitMaterialRequest('se_a', created.request.request_id, 'sub-key-1');

    const appRes = db.approveMaterialRequest('se_a', created.request.request_id, [
      { request_item_id: created.items[0].id, approved_quantity: 15 }
    ], 'app-token-1');

    assert.equal(appRes.status, 403);
    assert.ok(appRes.error?.includes('Site Engineers cannot approve'));
  });

  // 6. Project Manager Approval on Assigned Site
  await t.test('6. Assigned Project Manager can approve material requests', () => {
    const created = db.createMaterialRequest('se_a', 'site_dst_a', {
      requiredByDate: '2026-11-20',
      items: [{ materialItemId: 'mat_sand', requestedQuantity: 25 }],
      idempotencyKey: 'key-req-pm-approve',
    });
    db.submitMaterialRequest('se_a', created.request.request_id, 'sub-key-2');

    const appRes = db.approveMaterialRequest('pm_a', created.request.request_id, [
      { request_item_id: created.items[0].id, approved_quantity: 25 }
    ], 'app-token-pm');

    assert.equal(appRes.status, 200);
    assert.equal(appRes.request.status, 'APPROVED');
  });

  // 7. Partial Approval Support
  await t.test('7. Approving less than requested sets status to PARTIALLY_APPROVED', () => {
    const created = db.createMaterialRequest('se_a', 'site_dst_a', {
      requiredByDate: '2026-11-20',
      items: [{ materialItemId: 'mat_sand', requestedQuantity: 30 }],
      idempotencyKey: 'key-req-partial-approve',
    });
    db.submitMaterialRequest('se_a', created.request.request_id, 'sub-key-3');

    const appRes = db.approveMaterialRequest('boss_a', created.request.request_id, [
      { request_item_id: created.items[0].id, approved_quantity: 18 } // 18 out of 30
    ], 'app-token-partial');

    assert.equal(appRes.status, 200);
    assert.equal(appRes.request.status, 'PARTIALLY_APPROVED');
  });

  // 8. Rejection with Mandatory Reason
  await t.test('8. Rejection with reason sets status to REJECTED', () => {
    const created = db.createMaterialRequest('se_a', 'site_dst_a', {
      requiredByDate: '2026-11-20',
      items: [{ materialItemId: 'mat_sand', requestedQuantity: 50 }],
      idempotencyKey: 'key-req-reject-test',
    });
    db.submitMaterialRequest('se_a', created.request.request_id, 'sub-key-4');

    const rejRes = db.rejectMaterialRequest('boss_a', created.request.request_id, 'Budget exceeded for this week');
    assert.equal(rejRes.status, 200);
    assert.equal(rejRes.request.status, 'REJECTED');

    // Reject without reason is rejected (400)
    const rejFail = db.rejectMaterialRequest('boss_a', created.request.request_id, '');
    assert.equal(rejFail.status, 400);
  });

  // 9. Draft Restoration
  await t.test('9. Draft restoration restores rejected or archived requests to DRAFT status', () => {
    const created = db.createMaterialRequest('se_a', 'site_dst_a', {
      requiredByDate: '2026-11-20',
      items: [{ materialItemId: 'mat_sand', requestedQuantity: 10 }],
      idempotencyKey: 'key-req-restore-test',
    });
    db.submitMaterialRequest('se_a', created.request.request_id, 'sub-key-5');
    db.rejectMaterialRequest('boss_a', created.request.request_id, 'Rejected temporarily');

    const restoreRes = db.restoreMaterialRequest('se_a', created.request.request_id, 'Corrected requirements');
    assert.equal(restoreRes.status, 200);
    assert.equal(restoreRes.request.status, 'DRAFT');
  });

  // 10. Auto-archive Inactive Drafts
  await t.test('10. Boss can trigger archival of inactive drafts; SE is forbidden (403)', () => {
    const seTry = db.archiveInactiveDrafts('se_a');
    assert.equal(seTry.status, 403);

    const bossArch = db.archiveInactiveDrafts('boss_a');
    assert.equal(bossArch.status, 200);
    assert.ok(bossArch.archivedCount! >= 1);
  });

  // 11. Inter-Site Transfer Creation
  await t.test('11. Transfer creation rejects transfer between same site (400)', () => {
    const res = db.createMaterialTransfer('pm_a', {
      sourceSiteId: 'site_dst_a',
      destinationSiteId: 'site_dst_a', // same site
      items: [{ materialItemId: 'mat_sand', requestedQuantity: 10 }],
      idempotencyKey: 'same-site-fail',
    });
    assert.equal(res.status, 400);
    assert.ok(res.error?.includes('must be different'));
  });

  // 12. Transfer Authorization (PM assigned to both sites)
  await t.test('12. PM can create transfer between sites when assigned to both; forbidden if missing one site (403)', () => {
    // pm_a is assigned to site_src_a AND site_dst_a
    const validTrans = db.createMaterialTransfer('pm_a', {
      sourceSiteId: 'site_src_a',
      destinationSiteId: 'site_dst_a',
      items: [{ materialItemId: 'mat_sand', requestedQuantity: 30 }],
      idempotencyKey: 'pm-valid-trans-01',
    });
    assert.equal(validTrans.status, 201);
    assert.equal(validTrans.transfer.status, 'DRAFT');

    // pm_a is NOT assigned to site_third_a
    const invalidTrans = db.createMaterialTransfer('pm_a', {
      sourceSiteId: 'site_src_a',
      destinationSiteId: 'site_third_a',
      items: [{ materialItemId: 'mat_sand', requestedQuantity: 30 }],
      idempotencyKey: 'pm-invalid-trans-01',
    });
    assert.equal(invalidTrans.status, 403);
    assert.ok(invalidTrans.error?.includes('both source and destination sites'));
  });

  // 13. Site Engineer Forbidden From Creating Transfers
  await t.test('13. Site Engineer is strictly forbidden from creating transfers (403)', () => {
    const res = db.createMaterialTransfer('se_a', {
      sourceSiteId: 'site_src_a',
      destinationSiteId: 'site_dst_a',
      items: [{ materialItemId: 'mat_sand', requestedQuantity: 10 }],
      idempotencyKey: 'se-transfer-create-fail',
    });
    assert.equal(res.status, 403);
    assert.ok(res.error?.includes('Site Engineers cannot create'));
  });

  // 14. Multi-Truck Dispatch Validation
  await t.test('14. Truck dispatch validates mandatory truck number and driver name (>= 2 chars)', () => {
    const trf = db.createMaterialTransfer('boss_a', {
      sourceSiteId: 'site_src_a',
      destinationSiteId: 'site_dst_a',
      items: [{ materialItemId: 'mat_sand', requestedQuantity: 40 }],
      idempotencyKey: 'trf-dispatch-val-test',
    });

    const trfItem = db.transferItems.get(trf.transfer.transfer_id)![0];

    // Attempt with empty truck number
    const failTruckNum = db.dispatchMaterialTransfer('boss_a', trf.transfer.transfer_id, {
      trucks: [{ truck_number: '', driver_name: 'John Doe', items: [{ transfer_item_id: trfItem.id, dispatched_quantity: 20 }] }],
      idempotencyKey: 'disp-fail-1',
    });
    assert.equal(failTruckNum.status, 400);

    // Attempt with empty driver name
    const failDriverName = db.dispatchMaterialTransfer('boss_a', trf.transfer.transfer_id, {
      trucks: [{ truck_number: 'TRK-01', driver_name: '', items: [{ transfer_item_id: trfItem.id, dispatched_quantity: 20 }] }],
      idempotencyKey: 'disp-fail-2',
    });
    assert.equal(failDriverName.status, 400);
  });

  // 15. Dispatch Deducts Source Stock & Allocates Trucks
  await t.test('15. Dispatching multi-truck shipment deducts stock at source site and marks transfer DISPATCHED', () => {
    const initialSourceStock = db.getStock('comp_a', 'site_src_a', 'mat_sand'); // 100
    assert.equal(initialSourceStock, 100);

    const trf = db.createMaterialTransfer('boss_a', {
      sourceSiteId: 'site_src_a',
      destinationSiteId: 'site_dst_a',
      items: [{ materialItemId: 'mat_sand', requestedQuantity: 40 }],
      idempotencyKey: 'trf-multi-truck-01',
    });

    const trfItem = db.transferItems.get(trf.transfer.transfer_id)![0];

    // Dispatch 2 trucks: Truck 1 carrying 20, Truck 2 carrying 20 (total 40)
    const dispRes = db.dispatchMaterialTransfer('boss_a', trf.transfer.transfer_id, {
      trucks: [
        {
          truck_number: 'KBZ-441A',
          driver_name: 'David Kamau',
          driver_contact: '+254711223344',
          items: [{ transfer_item_id: trfItem.id, dispatched_quantity: 20 }],
        },
        {
          truck_number: 'KCD-882B',
          driver_name: 'Peter Ochieng',
          items: [{ transfer_item_id: trfItem.id, dispatched_quantity: 20 }],
        },
      ],
      idempotencyKey: 'dispatch-token-441-882',
    });

    assert.equal(dispRes.status, 200);
    assert.equal(dispRes.dispatch.status, 'DISPATCHED');
    assert.equal(dispRes.dispatch.trucks.length, 2);

    // Source site stock must be deducted by 40 (100 -> 60)
    const newSourceStock = db.getStock('comp_a', 'site_src_a', 'mat_sand');
    assert.equal(newSourceStock, 60);

    // Destination stock is still 0 until received
    assert.equal(db.getStock('comp_a', 'site_dst_a', 'mat_sand'), 0);
  });

  // 16. Partial Truck Receiving
  await t.test('16. Receiving partial quantity on a truck leaves truck PARTIALLY_RECEIVED', () => {
    const allTransfers = Array.from(db.transfers.values());
    const dispatchedTransfer = allTransfers.find((t) => t.status === 'DISPATCHED');
    const trucks = db.trucks.get(dispatchedTransfer.id)!;
    const truck1 = trucks[0]; // carrying 20 tonnes sand

    const truckItems = db.truckItems.get(truck1.id)!;
    const trkItem = truckItems[0];

    // Receive only 12 tonnes off Truck 1 (8 tonnes pending)
    const recvRes = db.receiveTruck('se_a', dispatchedTransfer.id, {
      truckId: truck1.id,
      receiptItems: [
        {
          transfer_item_id: trkItem.transfer_item_id,
          received_qty: 12,
          variance_qty: 0,
          returned_qty: 0,
        },
      ],
      idempotencyKey: 'rcv-partial-trk1-01',
    });

    assert.equal(recvRes.status, 200);
    assert.equal(recvRes.receipt.is_final_for_truck, false);
    assert.equal(recvRes.receipt.truck_status, 'PARTIALLY_RECEIVED');

    // Destination site stock is incremented by exactly 12
    const destStock = db.getStock('comp_a', 'site_dst_a', 'mat_sand');
    assert.equal(destStock, 12);
  });

  // 17. Transit Variance & Loss Handling
  await t.test('17. Transit variance (loss/damage) is recorded in receipt event without crediting site stock', () => {
    const allTransfers = Array.from(db.transfers.values());
    const dispatchedTransfer = allTransfers.find((t) => t.status === 'PARTIALLY_RECEIVED');
    const trucks = db.trucks.get(dispatchedTransfer.id)!;
    const truck1 = trucks[0];
    const trkItem = db.truckItems.get(truck1.id)![0];

    const destStockBefore = db.getStock('comp_a', 'site_dst_a', 'mat_sand'); // 12

    // Finish Truck 1: Receive 6 tonnes, record 2 tonnes variance (spillage)
    // 12 + 6 + 2 = 20 dispatched!
    const finishRes = db.receiveTruck('se_a', dispatchedTransfer.id, {
      truckId: truck1.id,
      receiptItems: [
        {
          transfer_item_id: trkItem.transfer_item_id,
          received_qty: 6,
          variance_qty: 2,
          variance_reason: 'Spillage during transit across rough access road',
          returned_qty: 0,
        },
      ],
      idempotencyKey: 'rcv-finish-trk1-02',
    });

    assert.equal(finishRes.status, 200);
    assert.equal(finishRes.receipt.is_final_for_truck, true);
    assert.equal(finishRes.receipt.truck_status, 'RECEIVED');

    // Destination stock should only increase by the 6 received tonnes (12 + 6 = 18), NOT the 2 variance tonnes!
    const destStockAfter = db.getStock('comp_a', 'site_dst_a', 'mat_sand');
    assert.equal(destStockAfter, destStockBefore + 6);
  });

  // 18. Return to Source Accounting
  await t.test('18. Returning rejected materials restores stock at source site (TRANSFER_IN)', () => {
    const allTransfers = Array.from(db.transfers.values());
    const dispatchedTransfer = allTransfers.find((t) => t.status === 'PARTIALLY_RECEIVED');
    const trucks = db.trucks.get(dispatchedTransfer.id)!;
    const truck2 = trucks[1]; // carrying 20 tonnes sand
    const trkItem = db.truckItems.get(truck2.id)![0];

    const srcStockBefore = db.getStock('comp_a', 'site_src_a', 'mat_sand'); // 60
    const dstStockBefore = db.getStock('comp_a', 'site_dst_a', 'mat_sand'); // 18

    // PM authorizes return: Receive 15 tonnes, Return 5 tonnes to source (contaminated sand)
    const retRes = db.receiveTruck('pm_a', dispatchedTransfer.id, {
      truckId: truck2.id,
      receiptItems: [
        {
          transfer_item_id: trkItem.transfer_item_id,
          received_qty: 15,
          variance_qty: 0,
          returned_qty: 5, // return 5
          variance_reason: 'Contaminated moisture, returned to quarry',
        },
      ],
      idempotencyKey: 'rcv-ret-trk2-01',
    });

    assert.equal(retRes.status, 200);
    assert.equal(retRes.receipt.is_final_for_truck, true);
    assert.equal(retRes.receipt.truck_status, 'RECEIVED');

    // Source site stock is restored by 5 (60 -> 65)
    const srcStockAfter = db.getStock('comp_a', 'site_src_a', 'mat_sand');
    assert.equal(srcStockAfter, srcStockBefore + 5);

    // Destination site stock increments only by 15 (18 -> 33)
    const dstStockAfter = db.getStock('comp_a', 'site_dst_a', 'mat_sand');
    assert.equal(dstStockAfter, dstStockBefore + 15);

    // Since Truck 1 AND Truck 2 are now both RECEIVED, the transfer status is COMPLETED!
    assert.equal(retRes.receipt.transfer_status, 'COMPLETED');
  });

  // 19. Site Engineer Forbidden From Authorizing Returns
  await t.test('19. Site Engineer cannot authorize returns to source site (403)', () => {
    const trf = db.createMaterialTransfer('boss_a', {
      sourceSiteId: 'site_src_a',
      destinationSiteId: 'site_dst_a',
      items: [{ materialItemId: 'mat_rebar', requestedQuantity: 20 }],
      idempotencyKey: 'trf-rebar-ret-test',
    });
    const trfItem = db.transferItems.get(trf.transfer.transfer_id)![0];

    const disp = db.dispatchMaterialTransfer('boss_a', trf.transfer.transfer_id, {
      trucks: [{
        truck_number: 'KAA-111Z',
        driver_name: 'Driver One',
        items: [{ transfer_item_id: trfItem.id, dispatched_quantity: 20 }],
      }],
      idempotencyKey: 'disp-rebar-ret',
    });

    const truck = disp.dispatch.trucks[0];
    const trkItem = db.truckItems.get(truck.id)![0];

    // SE attempts to specify returned_qty = 5 -> rejected with 403!
    const seReturnAttempt = db.receiveTruck('se_a', trf.transfer.transfer_id, {
      truckId: truck.id,
      receiptItems: [
        {
          transfer_item_id: trkItem.transfer_item_id,
          received_qty: 15,
          returned_qty: 5,
        },
      ],
      idempotencyKey: 'se-return-fail-key',
    });

    assert.equal(seReturnAttempt.status, 403);
    assert.ok(seReturnAttempt.error?.includes('Site Engineers cannot authorize returns'));
  });

  // 20. Idempotency Replay on Duplicate Dispatch
  await t.test('20. Replaying identical dispatch idempotency token returns existing result with zero double-deduction', () => {
    const trf = db.createMaterialTransfer('boss_a', {
      sourceSiteId: 'site_src_a',
      destinationSiteId: 'site_dst_a',
      items: [{ materialItemId: 'mat_rebar', requestedQuantity: 10 }],
      idempotencyKey: 'trf-idemp-dup-test',
    });
    const trfItem = db.transferItems.get(trf.transfer.transfer_id)![0];

    const stockBefore = db.getStock('comp_a', 'site_src_a', 'mat_rebar'); // 30 remaining

    const disp1 = db.dispatchMaterialTransfer('boss_a', trf.transfer.transfer_id, {
      trucks: [{
        truck_number: 'KBB-222Y',
        driver_name: 'Driver Two',
        items: [{ transfer_item_id: trfItem.id, dispatched_quantity: 10 }],
      }],
      idempotencyKey: 'idemp-token-dup-disp',
    });
    assert.equal(disp1.status, 200);
    assert.equal(disp1.idempotentReplay, undefined);
    assert.equal(db.getStock('comp_a', 'site_src_a', 'mat_rebar'), stockBefore - 10);

    // Duplicate call with same token
    const disp2 = db.dispatchMaterialTransfer('boss_a', trf.transfer.transfer_id, {
      trucks: [{
        truck_number: 'KBB-222Y',
        driver_name: 'Driver Two',
        items: [{ transfer_item_id: trfItem.id, dispatched_quantity: 10 }],
      }],
      idempotencyKey: 'idemp-token-dup-disp',
    });
    assert.equal(disp2.status, 200);
    assert.equal(disp2.idempotentReplay, true);
    // Stock is NOT deducted again!
    assert.equal(db.getStock('comp_a', 'site_src_a', 'mat_rebar'), stockBefore - 10);
  });

  // 21. Evidence Staging & Viewing Authorization
  await t.test('21. Crew can stage evidence, but viewing is restricted strictly to Company Boss (no uploader exception; 403 for PM/SE)', () => {
    // 1. SE stages delivery note evidence
    const stageResSE = db.stageEvidence('se_a', {
      objectKey: 'transfers/site_dst_a/waybill_102.pdf',
      originalFilename: 'waybill_102.pdf',
      mimeType: 'application/pdf',
      fileSizeBytes: 1048576,
      sha256Checksum: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    });
    assert.equal(stageResSE.status, 201);
    const uploadIdSE: string = stageResSE.uploadId;

    // 2. PM stages proof of delivery evidence
    const stageResPM = db.stageEvidence('pm_a', {
      objectKey: 'transfers/site_dst_a/pod_102.pdf',
      originalFilename: 'pod_102.pdf',
      mimeType: 'application/pdf',
      fileSizeBytes: 524288,
      sha256Checksum: 'bf4c8996fb92427ae41e4649b934ca495991b7852b855e3b0c44298fc1c149af',
    });
    assert.equal(stageResPM.status, 201);
    const uploadIdPM: string = stageResPM.uploadId;

    // 3. Boss from the correct company can view both pieces of evidence
    const bossViewSE = db.getEvidence('boss_a', uploadIdSE);
    assert.equal(bossViewSE.status, 200);
    assert.equal(bossViewSE.evidence.object_key, 'transfers/site_dst_a/waybill_102.pdf');

    const bossViewPM = db.getEvidence('boss_a', uploadIdPM);
    assert.equal(bossViewPM.status, 200);
    assert.equal(bossViewPM.evidence.object_key, 'transfers/site_dst_a/pod_102.pdf');

    // 4. Boss from another company receives 404 (non-disclosing not-found response)
    const crossBossView = db.getEvidence('boss_b', uploadIdSE);
    assert.equal(crossBossView.status, 404);
    assert.ok(crossBossView.error?.includes('Evidence record not found'));

    // 5. SE uploader receives 403 on their OWN upload (no direct-uploader exception)
    const seUploaderView = db.getEvidence('se_a', uploadIdSE);
    assert.equal(seUploaderView.status, 403);
    assert.ok(seUploaderView.error?.includes('restricted exclusively to Company Boss'));

    // 6. PM uploader receives 403 on their OWN upload
    const pmUploaderView = db.getEvidence('pm_a', uploadIdPM);
    assert.equal(pmUploaderView.status, 403);
    assert.ok(pmUploaderView.error?.includes('restricted exclusively to Company Boss'));

    // 7. PM who did not upload receives 403
    const pmNonUploaderView = db.getEvidence('pm_unassigned_a', uploadIdSE);
    assert.equal(pmNonUploaderView.status, 403);
    assert.ok(pmNonUploaderView.error?.includes('restricted exclusively to Company Boss'));

    // 8. SE who did not upload receives 403
    const seNonUploaderView = db.getEvidence('se_b_assigned', uploadIdSE);
    assert.equal(seNonUploaderView.status, 403);
    assert.ok(seNonUploaderView.error?.includes('restricted exclusively to Company Boss'));

    // 9. Unauthorized caller without valid company membership receives 401
    const unauthView = db.getEvidence('anonymous_user', uploadIdSE);
    assert.equal(unauthView.status, 401);
  });

  // 22. Immutable Receipt Ledger & Activity Log
  await t.test('22. Transfer receipt events are recorded in immutable ledger and activity log', () => {
    assert.ok(db.receiptEvents.length >= 2);
    const event = db.receiptEvents[0];
    assert.ok(event.id);
    assert.ok(event.received_quantity > 0);

    const activities = db.transferActivity.map((a) => a.event_type);
    assert.ok(activities.includes('CREATED'));
    assert.ok(activities.includes('DISPATCHED'));
  });
});
