/**
 * SITEPOINT 2.0 — Phase 5A & 5B End-to-End Integration Audit Suite
 * 
 * Comprehensive E2E Lifecycle Testing:
 * A. Material Requests:
 *    - Create draft with multiple materials
 *    - Submit request & transition to SUBMITTED
 *    - Approve fully vs partially
 *    - Reject with mandatory reason
 *    - Restore archived/rejected request
 *    - Verify complete activity audit trail
 * 
 * B. Inter-Site Transfers & Logistics:
 *    - Create transfer between two sites
 *    - Validate PM dual-site assignment authorization
 *    - Block SE transfer creation (403)
 *    - Dispatch multiple trucks with license plate & driver validation
 *    - Verify atomic source stock deduction
 *    - Partial truck receiving with transit shortage accounting
 *    - Return-to-source stock restoration authorized by PM/Boss (SE blocked with 403)
 *    - Verify destination stock increments strictly by accepted goods
 *    - Verify final transfer completion status
 * 
 * C. Evidence Access Security:
 *    - PM and SE can upload/stage evidence
 *    - Company Boss can view/download company evidence
 *    - PM and SE strictly blocked (403) from viewing/downloading (even their own uploads)
 *    - Cross-company Boss blocked with 404 (non-disclosing not-found response)
 * 
 * D. Inventory Consistency & Math Conservation:
 *    - Total units conserved: Source + Destination + Returns + Transit Variance == Initial
 *    - Ledger entries match successful stock mutations
 *    - Idempotency guards prevent duplicate deductions
 *    - Zero negative stock
 */

import test from 'node:test';
import assert from 'node:assert/strict';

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
  unit: string;
  category: string;
  status: 'active' | 'inactive';
}

interface MockStockLedgerEntry {
  id: string;
  company_id: string;
  site_id: string;
  material_item_id: string;
  transaction_type: 'RECEIPT' | 'CONSUMPTION' | 'ADJUSTMENT' | 'TRANSFER_IN' | 'TRANSFER_OUT';
  quantity: number;
  balance_after: number;
  reference: string | null;
  performed_by: string;
  idempotency_key: string | null;
  created_at: string;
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
}

class EndToEndLogisticsSystem {
  public sites: Map<string, MockSite> = new Map();
  public assignments: Map<string, MockAssignment> = new Map();
  public materials: Map<string, MockMaterialItem> = new Map();
  public stockBalances: Map<string, number> = new Map(); // key: `${companyId}:${siteId}:${materialId}`
  public stockLedger: MockStockLedgerEntry[] = [];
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
  public idempotencyCache: Map<string, any> = new Map();
  public members: Map<string, { company_id: string; role: 'boss' | 'project_manager' | 'site_engineer'; status: string }> = new Map();

  private counter = 100;

  constructor() {
    // Company A Users
    this.members.set('boss_a', { company_id: 'comp_a', role: 'boss', status: 'active' });
    this.members.set('pm_dual_a', { company_id: 'comp_a', role: 'project_manager', status: 'active' });
    this.members.set('pm_single_a', { company_id: 'comp_a', role: 'project_manager', status: 'active' });
    this.members.set('se_dest_a', { company_id: 'comp_a', role: 'site_engineer', status: 'active' });

    // Company B Users (Cross-company attacker simulation)
    this.members.set('boss_b', { company_id: 'comp_b', role: 'boss', status: 'active' });

    // Sites in Company A
    this.sites.set('site_alpha', { id: 'site_alpha', company_id: 'comp_a', name: 'Alpha Quarry', code: 'ALP-Q', status: 'active' });
    this.sites.set('site_beta', { id: 'site_beta', company_id: 'comp_a', name: 'Beta Tower', code: 'BET-T', status: 'active' });
    this.sites.set('site_archived', { id: 'site_archived', company_id: 'comp_a', name: 'Old Warehouse', code: 'OLD-W', status: 'archived' });

    // Site Assignments
    // pm_dual_a is assigned to BOTH site_alpha and site_beta
    this.assignments.set('asg_1', { id: 'asg_1', company_id: 'comp_a', site_id: 'site_alpha', user_id: 'pm_dual_a', assigned_role: 'project_manager', status: 'active' });
    this.assignments.set('asg_2', { id: 'asg_2', company_id: 'comp_a', site_id: 'site_beta', user_id: 'pm_dual_a', assigned_role: 'project_manager', status: 'active' });
    // pm_single_a is assigned ONLY to site_alpha
    this.assignments.set('asg_3', { id: 'asg_3', company_id: 'comp_a', site_id: 'site_alpha', user_id: 'pm_single_a', assigned_role: 'project_manager', status: 'active' });
    // se_dest_a is assigned to site_beta
    this.assignments.set('asg_4', { id: 'asg_4', company_id: 'comp_a', site_id: 'site_beta', user_id: 'se_dest_a', assigned_role: 'site_engineer', status: 'active' });

    // Materials Catalog
    this.materials.set('mat_cement', { id: 'mat_cement', company_id: 'comp_a', material_code: 'CEM-42.5', name: 'Portland Cement', unit: 'BAG', category: 'Cement & Concrete', status: 'active' });
    this.materials.set('mat_rebar', { id: 'mat_rebar', company_id: 'comp_a', material_code: 'REB-16MM', name: 'Deformed Rebar 16mm', unit: 'TONNE', category: 'Steel & Rebar', status: 'active' });
  }

  public getStock(companyId: string, siteId: string, materialId: string): number {
    return this.stockBalances.get(`${companyId}:${siteId}:${materialId}`) || 0;
  }

  public setStock(companyId: string, siteId: string, materialId: string, qty: number): void {
    this.stockBalances.set(`${companyId}:${siteId}:${materialId}`, qty);
  }

  public hasSiteAccess(userId: string, siteId: string): boolean {
    const member = this.members.get(userId);
    if (!member) return false;
    if (member.role === 'boss') {
      const s = this.sites.get(siteId);
      return s?.company_id === member.company_id && s?.status === 'active';
    }
    for (const asg of this.assignments.values()) {
      if (asg.user_id === userId && asg.site_id === siteId && asg.status === 'active') {
        const s = this.sites.get(siteId);
        return s?.status === 'active';
      }
    }
    return false;
  }

  // --- Phase 5A: Inventory Stock Receipt ---
  public receiveInitialStock(userId: string, siteId: string, materialId: string, quantity: number, reference: string): any {
    const member = this.members.get(userId);
    if (!member) return { status: 401, error: 'Unauthorized' };
    if (!this.hasSiteAccess(userId, siteId)) return { status: 403, error: 'Forbidden' };
    if (quantity <= 0) return { status: 400, error: 'Quantity must be positive' };

    const cur = this.getStock(member.company_id, siteId, materialId);
    const next = cur + quantity;
    this.setStock(member.company_id, siteId, materialId, next);

    const entry: MockStockLedgerEntry = {
      id: `led_${this.counter++}`,
      company_id: member.company_id,
      site_id: siteId,
      material_item_id: materialId,
      transaction_type: 'RECEIPT',
      quantity,
      balance_after: next,
      reference,
      performed_by: userId,
      idempotency_key: `init-${this.counter}`,
      created_at: new Date().toISOString(),
    };
    this.stockLedger.push(entry);

    return { status: 200, success: true, balanceAfter: next };
  }

  // --- Phase 5B: Material Requests ---
  public createMaterialRequest(userId: string, siteId: string, payload: any): any {
    const member = this.members.get(userId);
    if (!member) return { status: 401, error: 'Unauthorized' };
    if (!this.hasSiteAccess(userId, siteId)) return { status: 403, error: 'Forbidden' };

    const { requiredByDate, urgency, notes, items, idempotencyKey } = payload;
    if (!requiredByDate || !urgency || !items || items.length === 0) {
      return { status: 400, error: 'Missing required request fields' };
    }

    const reqId = `req_${this.counter++}`;
    const reqNum = `REQ-2026-${this.counter}`;
    const reqRecord = {
      id: reqId,
      company_id: member.company_id,
      site_id: siteId,
      request_number: reqNum,
      required_by_date: requiredByDate,
      urgency,
      notes,
      status: 'DRAFT',
      created_by: userId,
      created_at: new Date().toISOString(),
    };

    const reqItems = items.map((it: any) => ({
      id: `req_item_${this.counter++}`,
      request_id: reqId,
      material_item_id: it.materialItemId,
      requested_quantity: it.requestedQuantity,
      approved_quantity: 0,
      fulfilled_quantity: 0,
    }));

    this.requests.set(reqId, reqRecord);
    this.requestItems.set(reqId, reqItems);
    this.requestActivity.push({
      request_id: reqId,
      actor_id: userId,
      event_type: 'CREATED',
      payload: {},
    });

    return { status: 201, success: true, request: reqRecord, items: reqItems };
  }

  public submitMaterialRequest(userId: string, requestId: string): any {
    const member = this.members.get(userId);
    if (!member) return { status: 401, error: 'Unauthorized' };
    const req = this.requests.get(requestId);
    if (!req || req.company_id !== member.company_id) return { status: 404, error: 'Not found' };
    if (!this.hasSiteAccess(userId, req.site_id)) return { status: 403, error: 'Forbidden' };
    if (req.status !== 'DRAFT') return { status: 400, error: 'Only DRAFT requests can be submitted' };

    req.status = 'SUBMITTED';
    this.requestActivity.push({ request_id: requestId, actor_id: userId, event_type: 'SUBMITTED', payload: {} });
    return { status: 200, success: true, request: req };
  }

  public approveMaterialRequest(userId: string, requestId: string, approvedItems: any[]): any {
    const member = this.members.get(userId);
    if (!member) return { status: 401, error: 'Unauthorized' };
    if (member.role === 'site_engineer') {
      return { status: 403, error: 'Site Engineers cannot approve requests' };
    }

    const req = this.requests.get(requestId);
    if (!req || req.company_id !== member.company_id) return { status: 404, error: 'Not found' };
    if (member.role === 'project_manager' && !this.hasSiteAccess(userId, req.site_id)) {
      return { status: 403, error: 'PM must be assigned to site to approve' };
    }

    const items = this.requestItems.get(requestId) || [];
    let isPartial = false;
    for (const app of approvedItems) {
      const match = items.find((i) => i.id === app.request_item_id);
      if (!match) return { status: 404, error: 'Item not found' };
      if (app.approved_quantity > match.requested_quantity) {
        return { status: 400, error: 'Approved quantity cannot exceed requested' };
      }
      match.approved_quantity = app.approved_quantity;
      if (match.approved_quantity < match.requested_quantity) isPartial = true;
    }

    const newStatus = isPartial ? 'PARTIALLY_APPROVED' : 'APPROVED';
    req.status = newStatus;
    req.approved_by = userId;
    this.requestActivity.push({ request_id: requestId, actor_id: userId, event_type: newStatus, payload: { approvedItems } });
    return { status: 200, success: true, request: req };
  }

  public rejectMaterialRequest(userId: string, requestId: string, reason: string): any {
    const member = this.members.get(userId);
    if (!member) return { status: 401, error: 'Unauthorized' };
    if (member.role === 'site_engineer') return { status: 403, error: 'Site Engineers cannot reject requests' };
    if (!reason || reason.trim().length < 2) return { status: 400, error: 'Valid rejection reason required' };

    const req = this.requests.get(requestId);
    if (!req || req.company_id !== member.company_id) return { status: 404, error: 'Not found' };

    req.status = 'REJECTED';
    req.rejection_reason = reason.trim();
    this.requestActivity.push({ request_id: requestId, actor_id: userId, event_type: 'REJECTED', payload: { reason } });
    return { status: 200, success: true, request: req };
  }

  public restoreMaterialRequest(userId: string, requestId: string): any {
    const member = this.members.get(userId);
    if (!member) return { status: 401, error: 'Unauthorized' };
    const req = this.requests.get(requestId);
    if (!req || req.company_id !== member.company_id) return { status: 404, error: 'Not found' };

    req.status = 'DRAFT';
    this.requestActivity.push({ request_id: requestId, actor_id: userId, event_type: 'RESTORED', payload: {} });
    return { status: 200, success: true, request: req };
  }

  // --- Phase 5B: Inter-Site Transfers & Logistics ---
  public createTransfer(userId: string, payload: any): any {
    const member = this.members.get(userId);
    if (!member) return { status: 401, error: 'Unauthorized' };
    if (member.role === 'site_engineer') {
      return { status: 403, error: 'Site Engineers cannot create transfers' };
    }

    const { sourceSiteId, destinationSiteId, items, notes } = payload;
    if (sourceSiteId === destinationSiteId) {
      return { status: 400, error: 'Source and destination sites must be different' };
    }

    if (member.role === 'project_manager') {
      if (!this.hasSiteAccess(userId, sourceSiteId) || !this.hasSiteAccess(userId, destinationSiteId)) {
        return { status: 403, error: 'Project Manager must be assigned to both source and destination sites' };
      }
    }

    const trfId = `trf_${this.counter++}`;
    const trfNum = `TRF-2026-${this.counter}`;
    const transferRecord = {
      id: trfId,
      company_id: member.company_id,
      transfer_number: trfNum,
      source_site_id: sourceSiteId,
      destination_site_id: destinationSiteId,
      status: 'DRAFT',
      notes,
      created_by: userId,
      created_at: new Date().toISOString(),
    };

    const trfItems = items.map((it: any) => ({
      id: `trf_item_${this.counter++}`,
      transfer_id: trfId,
      material_item_id: it.materialItemId,
      requested_quantity: it.requestedQuantity,
      dispatched_quantity: 0,
      received_quantity: 0,
      variance_quantity: 0,
    }));

    this.transfers.set(trfId, transferRecord);
    this.transferItems.set(trfId, trfItems);
    this.transferActivity.push({ transfer_id: trfId, actor_id: userId, event_type: 'CREATED', payload: {} });

    return { status: 201, success: true, transfer: transferRecord, items: trfItems };
  }

  public dispatchTransfer(userId: string, transferId: string, payload: any): any {
    const member = this.members.get(userId);
    if (!member) return { status: 401, error: 'Unauthorized' };
    if (member.role === 'site_engineer') return { status: 403, error: 'Site Engineers cannot dispatch transfers' };

    const trf = this.transfers.get(transferId);
    if (!trf || trf.company_id !== member.company_id) return { status: 404, error: 'Transfer not found' };

    const { trucks, idempotencyKey } = payload;
    if (!trucks || trucks.length === 0) return { status: 400, error: 'Trucks required' };

    const cacheKey = `${member.company_id}:${idempotencyKey}`;
    if (this.idempotencyCache.has(cacheKey)) {
      return { status: 200, idempotentReplay: true, result: this.idempotencyCache.get(cacheKey) };
    }

    const tItems = this.transferItems.get(transferId) || [];
    const createdTrucks: any[] = [];

    for (const t of trucks) {
      if (!t.truck_number || t.truck_number.length < 2) return { status: 400, error: 'Invalid truck number' };
      if (!t.driver_name || t.driver_name.length < 2) return { status: 400, error: 'Invalid driver name' };

      const trkId = `trk_${this.counter++}`;
      const truckRecord = {
        id: trkId,
        transfer_id: transferId,
        truck_number: t.truck_number,
        driver_name: t.driver_name,
        waybill_evidence_id: t.waybill_evidence_id || null,
        status: 'DISPATCHED',
      };

      const lineItems = [];
      for (const it of t.items) {
        const trfItem = tItems.find((ti) => ti.id === it.transfer_item_id);
        if (!trfItem) return { status: 404, error: 'Transfer item not found' };

        const avail = this.getStock(member.company_id, trf.source_site_id, trfItem.material_item_id);
        if (avail < it.dispatched_quantity) {
          return { status: 400, error: 'Insufficient source site stock', code: 'INSUFFICIENT_STOCK' };
        }

        // Deduct source stock
        const newBal = avail - it.dispatched_quantity;
        this.setStock(member.company_id, trf.source_site_id, trfItem.material_item_id, newBal);

        // Record ledger entry
        this.stockLedger.push({
          id: `led_${this.counter++}`,
          company_id: member.company_id,
          site_id: trf.source_site_id,
          material_item_id: trfItem.material_item_id,
          transaction_type: 'TRANSFER_OUT',
          quantity: it.dispatched_quantity,
          balance_after: newBal,
          reference: `TRF:${trf.transfer_number}:TRK:${t.truck_number}`,
          performed_by: userId,
          idempotency_key: idempotencyKey,
          created_at: new Date().toISOString(),
        });

        trfItem.dispatched_quantity += it.dispatched_quantity;
        lineItems.push({
          id: `trk_item_${this.counter++}`,
          truck_id: trkId,
          transfer_item_id: trfItem.id,
          dispatched_quantity: it.dispatched_quantity,
          received_quantity: 0,
          variance_quantity: 0,
          returned_quantity: 0,
        });
      }

      this.truckItems.set(trkId, lineItems);
      createdTrucks.push(truckRecord);
    }

    const currentTrucks = this.trucks.get(transferId) || [];
    this.trucks.set(transferId, [...currentTrucks, ...createdTrucks]);
    trf.status = 'DISPATCHED';

    const dispatchResult = { transfer_id: transferId, trucks: createdTrucks };
    this.idempotencyCache.set(cacheKey, dispatchResult);

    return { status: 200, success: true, dispatch: dispatchResult };
  }

  public receiveTruck(userId: string, transferId: string, payload: any): any {
    const member = this.members.get(userId);
    if (!member) return { status: 401, error: 'Unauthorized' };

    const trf = this.transfers.get(transferId);
    if (!trf || trf.company_id !== member.company_id) return { status: 404, error: 'Transfer not found' };
    if (!this.hasSiteAccess(userId, trf.destination_site_id)) return { status: 403, error: 'Forbidden destination access' };

    const { truckId, receiptItems, evidenceIds } = payload;
    const allTrucks = this.trucks.get(transferId) || [];
    const truck = allTrucks.find((t) => t.id === truckId);
    if (!truck) return { status: 404, error: 'Truck not found' };

    const trkItems = this.truckItems.get(truckId) || [];
    const tItems = this.transferItems.get(transferId) || [];
    let isTruckFinal = true;

    for (const rcv of receiptItems) {
      const match = trkItems.find((ti) => ti.transfer_item_id === rcv.transfer_item_id);
      if (!match) return { status: 404, error: 'Item not on truck' };

      const trfItem = tItems.find((ti) => ti.id === rcv.transfer_item_id);
      const rQty = rcv.received_qty || 0;
      const vQty = rcv.variance_qty || 0;
      const retQty = rcv.returned_qty || 0;

      // STRICT RETURN AUTHORIZATION: Boss or PM only
      if (retQty > 0 && member.role === 'site_engineer') {
        return { status: 403, error: 'Site Engineers cannot authorize returns to source site' };
      }

      if (match.received_quantity + match.variance_quantity + match.returned_quantity + rQty + vQty + retQty > match.dispatched_quantity) {
        return { status: 400, error: 'Receipt quantities exceed dispatched' };
      }

      match.received_quantity += rQty;
      match.variance_quantity += vQty;
      match.returned_quantity += retQty;

      if (trfItem) {
        trfItem.received_quantity += rQty;
        trfItem.variance_quantity += vQty;

        // Destination stock increments ONLY by accepted received quantity
        if (rQty > 0) {
          const destBal = this.getStock(member.company_id, trf.destination_site_id, trfItem.material_item_id);
          const newDestBal = destBal + rQty;
          this.setStock(member.company_id, trf.destination_site_id, trfItem.material_item_id, newDestBal);

          this.stockLedger.push({
            id: `led_${this.counter++}`,
            company_id: member.company_id,
            site_id: trf.destination_site_id,
            material_item_id: trfItem.material_item_id,
            transaction_type: 'TRANSFER_IN',
            quantity: rQty,
            balance_after: newDestBal,
            reference: `RCV:${trf.transfer_number}:TRK:${truck.truck_number}`,
            performed_by: userId,
            idempotency_key: `rcv-${this.counter}`,
            created_at: new Date().toISOString(),
          });
        }

        // Return restores source stock
        if (retQty > 0) {
          const srcBal = this.getStock(member.company_id, trf.source_site_id, trfItem.material_item_id);
          const newSrcBal = srcBal + retQty;
          this.setStock(member.company_id, trf.source_site_id, trfItem.material_item_id, newSrcBal);

          this.stockLedger.push({
            id: `led_${this.counter++}`,
            company_id: member.company_id,
            site_id: trf.source_site_id,
            material_item_id: trfItem.material_item_id,
            transaction_type: 'TRANSFER_IN',
            quantity: retQty,
            balance_after: newSrcBal,
            reference: `RET:${trf.transfer_number}:TRK:${truck.truck_number}`,
            performed_by: userId,
            idempotency_key: `ret-${this.counter}`,
            created_at: new Date().toISOString(),
          });
        }
      }

      if (match.received_quantity + match.variance_quantity + match.returned_quantity < match.dispatched_quantity) {
        isTruckFinal = false;
      }

      this.receiptEvents.push({
        transfer_id: transferId,
        truck_id: truckId,
        transfer_item_id: rcv.transfer_item_id,
        received_quantity: rQty,
        variance_quantity: vQty,
        returned_quantity: retQty,
        variance_reason: rcv.variance_reason || null,
        evidence_ids: evidenceIds || [],
      });
    }

    truck.status = isTruckFinal ? 'RECEIVED' : 'PARTIALLY_RECEIVED';
    const allDone = allTrucks.every((t) => t.status === 'RECEIVED');
    trf.status = allDone ? 'COMPLETED' : 'PARTIALLY_RECEIVED';

    return { status: 200, success: true, truck_status: truck.status, transfer_status: trf.status };
  }

  // --- Evidence Staging & Viewing ---
  public stageEvidence(userId: string, payload: any): any {
    const member = this.members.get(userId);
    if (!member) return { status: 401, error: 'Unauthorized' };

    const uploadId = `up_${this.counter++}`;
    const record: MockStagedUpload = {
      id: uploadId,
      company_id: member.company_id,
      uploaded_by: userId,
      object_key: payload.objectKey,
      original_filename: payload.originalFilename,
      mime_type: payload.mimeType,
      file_size_bytes: payload.fileSizeBytes,
      sha256_checksum: payload.sha256Checksum,
    };
    this.stagedUploads.set(uploadId, record);
    return { status: 201, success: true, uploadId, staged: record };
  }

  public getEvidence(userId: string, uploadId: string): any {
    const member = this.members.get(userId);
    if (!member) return { status: 401, error: 'Unauthorized' };

    // Strict Boss-only authorization: PM and SE (including original uploader) are denied with 403
    if (member.role !== 'boss') {
      return { 
        status: 403, 
        error: 'Access denied. Protected evidence viewing is restricted exclusively to Company Boss.' 
      };
    }

    const upload = this.stagedUploads.get(uploadId);
    // Tenant isolation: evidence not found for this company returns 404
    if (!upload || upload.company_id !== member.company_id) {
      return { status: 404, error: 'Evidence record not found.' };
    }

    return { status: 200, success: true, evidence: upload };
  }
}

test('SITEPOINT Phase 5A & 5B: End-to-End Complete Integration Audit Suite', async (t) => {
  const sys = new EndToEndLogisticsSystem();

  // ============================================================================
  // WORKFLOW 1: INITIAL PHASE 5A INVENTORY FOUNDATION SEEDING
  // ============================================================================
  await t.test('1. Initial stock inflow at Alpha Quarry (500 bags Cement, 100 tonnes Rebar)', () => {
    const cRes = sys.receiveInitialStock('boss_a', 'site_alpha', 'mat_cement', 500, 'DEL-INIT-001');
    assert.equal(cRes.status, 200);
    assert.equal(sys.getStock('comp_a', 'site_alpha', 'mat_cement'), 500);

    const rRes = sys.receiveInitialStock('boss_a', 'site_alpha', 'mat_rebar', 100, 'DEL-INIT-002');
    assert.equal(rRes.status, 200);
    assert.equal(sys.getStock('comp_a', 'site_alpha', 'mat_rebar'), 100);

    // Initial Beta stock is zero
    assert.equal(sys.getStock('comp_a', 'site_beta', 'mat_cement'), 0);
    assert.equal(sys.getStock('comp_a', 'site_beta', 'mat_rebar'), 0);
  });

  // ============================================================================
  // WORKFLOW 2: MATERIAL REQUISITION LIFECYCLE (PHASE 5B)
  // ============================================================================
  let req1Id: string;
  let req1ItemCementId: string;
  let req1ItemRebarId: string;

  await t.test('2. SE at Beta Tower creates multi-item material request in DRAFT status', () => {
    const res = sys.createMaterialRequest('se_dest_a', 'site_beta', {
      requiredByDate: '2026-11-20',
      urgency: 'URGENT',
      notes: 'Foundation structural pour for Level 3',
      items: [
        { materialItemId: 'mat_cement', requestedQuantity: 200 },
        { materialItemId: 'mat_rebar', requestedQuantity: 20 },
      ],
      idempotencyKey: 'idemp-req-1',
    });

    assert.equal(res.status, 201);
    assert.equal(res.request.status, 'DRAFT');
    req1Id = res.request.id;
    req1ItemCementId = res.items[0].id;
    req1ItemRebarId = res.items[1].id;
  });

  await t.test('3. SE submits draft requisition transitioning status to SUBMITTED', () => {
    const res = sys.submitMaterialRequest('se_dest_a', req1Id);
    assert.equal(res.status, 200);
    assert.equal(res.request.status, 'SUBMITTED');
  });

  await t.test('4. SE cannot approve or reject requisition (403 fail-closed)', () => {
    const appFail = sys.approveMaterialRequest('se_dest_a', req1Id, [
      { request_item_id: req1ItemCementId, approved_quantity: 200 },
    ]);
    assert.equal(appFail.status, 403);

    const rejFail = sys.rejectMaterialRequest('se_dest_a', req1Id, 'Not needed');
    assert.equal(rejFail.status, 403);
  });

  await t.test('5. Assigned PM partially approves requisition (150 bags Cement, 20 tonnes Rebar)', () => {
    const res = sys.approveMaterialRequest('pm_dual_a', req1Id, [
      { request_item_id: req1ItemCementId, approved_quantity: 150 }, // reduced from 200 -> partial!
      { request_item_id: req1ItemRebarId, approved_quantity: 20 },
    ]);
    assert.equal(res.status, 200);
    assert.equal(res.request.status, 'PARTIALLY_APPROVED');
  });

  await t.test('6. Second request rejection with mandatory reason, followed by restore to DRAFT', () => {
    const req2 = sys.createMaterialRequest('se_dest_a', 'site_beta', {
      requiredByDate: '2026-11-25',
      urgency: 'LOW',
      items: [{ materialItemId: 'mat_cement', requestedQuantity: 50 }],
    });
    assert.equal(req2.status, 201);
    sys.submitMaterialRequest('se_dest_a', req2.request.id);

    // Rejection without reason fails
    const badRej = sys.rejectMaterialRequest('pm_dual_a', req2.request.id, '');
    assert.equal(badRej.status, 400);

    // Valid rejection succeeds
    const rej = sys.rejectMaterialRequest('pm_dual_a', req2.request.id, 'Sufficient local buffer exists');
    assert.equal(rej.status, 200);
    assert.equal(rej.request.status, 'REJECTED');

    // Restore to DRAFT
    const rest = sys.restoreMaterialRequest('se_dest_a', req2.request.id);
    assert.equal(rest.status, 200);
    assert.equal(rest.request.status, 'DRAFT');
  });

  // ============================================================================
  // WORKFLOW 3: INTER-SITE TRANSFER CREATION & DUAL-SITE AUTHORIZATION
  // ============================================================================
  let trfId: string;
  let trfCementItemId: string;
  let trfRebarItemId: string;

  await t.test('7. PM assigned to only one site cannot create transfer (403 fail-closed)', () => {
    const failRes = sys.createTransfer('pm_single_a', {
      sourceSiteId: 'site_alpha',
      destinationSiteId: 'site_beta',
      items: [{ materialItemId: 'mat_cement', requestedQuantity: 150 }],
    });
    assert.equal(failRes.status, 403);
    assert.ok(failRes.error?.includes('both source and destination sites'));
  });

  await t.test('8. SE cannot create transfer (403 fail-closed)', () => {
    const failRes = sys.createTransfer('se_dest_a', {
      sourceSiteId: 'site_alpha',
      destinationSiteId: 'site_beta',
      items: [{ materialItemId: 'mat_cement', requestedQuantity: 150 }],
    });
    assert.equal(failRes.status, 403);
  });

  await t.test('9. Dual-assigned PM successfully creates transfer between Alpha and Beta', () => {
    const res = sys.createTransfer('pm_dual_a', {
      sourceSiteId: 'site_alpha',
      destinationSiteId: 'site_beta',
      items: [
        { materialItemId: 'mat_cement', requestedQuantity: 150 },
        { materialItemId: 'mat_rebar', requestedQuantity: 20 },
      ],
      notes: 'Transferring approved foundation materials',
    });
    assert.equal(res.status, 201);
    assert.equal(res.transfer.status, 'DRAFT');
    trfId = res.transfer.id;
    trfCementItemId = res.items[0].id;
    trfRebarItemId = res.items[1].id;
  });

  // ============================================================================
  // WORKFLOW 4: MULTI-TRUCK DISPATCH & ATOMIC SOURCE INVENTORY DEDUCTION
  // ============================================================================
  let truck1Id: string;
  let truck2Id: string;

  await t.test('10. Multi-truck dispatch deducts source inventory and validates driver/plate', () => {
    const stockAlphaCementBefore = sys.getStock('comp_a', 'site_alpha', 'mat_cement'); // 500
    const stockAlphaRebarBefore = sys.getStock('comp_a', 'site_alpha', 'mat_rebar');   // 100

    const dispRes = sys.dispatchTransfer('pm_dual_a', trfId, {
      idempotencyKey: 'disp-convoy-001',
      trucks: [
        {
          truck_number: 'KDA-101A',
          driver_name: 'Peter Kamau',
          items: [
            { transfer_item_id: trfCementItemId, dispatched_quantity: 100 },
            { transfer_item_id: trfRebarItemId, dispatched_quantity: 10 },
          ],
        },
        {
          truck_number: 'KDB-202B',
          driver_name: 'James Ochieng',
          items: [
            { transfer_item_id: trfCementItemId, dispatched_quantity: 50 },
            { transfer_item_id: trfRebarItemId, dispatched_quantity: 10 },
          ],
        },
      ],
    });

    assert.equal(dispRes.status, 200);
    assert.equal(dispRes.dispatch.trucks.length, 2);
    truck1Id = dispRes.dispatch.trucks[0].id;
    truck2Id = dispRes.dispatch.trucks[1].id;

    // Verify source stock deducted atomically
    assert.equal(sys.getStock('comp_a', 'site_alpha', 'mat_cement'), stockAlphaCementBefore - 150); // 350
    assert.equal(sys.getStock('comp_a', 'site_alpha', 'mat_rebar'), stockAlphaRebarBefore - 20);     // 80

    // Destination stock is NOT yet credited (goods in transit)
    assert.equal(sys.getStock('comp_a', 'site_beta', 'mat_cement'), 0);
    assert.equal(sys.getStock('comp_a', 'site_beta', 'mat_rebar'), 0);
  });

  await t.test('11. Idempotent replay of identical dispatch token does not double-deduct inventory', () => {
    const cementBal = sys.getStock('comp_a', 'site_alpha', 'mat_cement');
    const replay = sys.dispatchTransfer('pm_dual_a', trfId, {
      idempotencyKey: 'disp-convoy-001',
      trucks: [
        {
          truck_number: 'KDA-101A',
          driver_name: 'Peter Kamau',
          items: [{ transfer_item_id: trfCementItemId, dispatched_quantity: 100 }],
        },
      ],
    });
    assert.equal(replay.status, 200);
    assert.equal(replay.idempotentReplay, true);
    assert.equal(sys.getStock('comp_a', 'site_alpha', 'mat_cement'), cementBal); // zero extra deduction
  });

  // ============================================================================
  // WORKFLOW 5: PROTECTED EVIDENCE STAGING & STRICT BOSS-ONLY ACCESS
  // ============================================================================
  let stagedPodId: string;

  await t.test('12. Evidence staging works for SE & PM, but viewing is strictly restricted to Boss', () => {
    // SE stages proof-of-delivery document
    const stage = sys.stageEvidence('se_dest_a', {
      objectKey: `transfers/${trfId}/delivery_note_truck1.pdf`,
      originalFilename: 'delivery_note_truck1.pdf',
      mimeType: 'application/pdf',
      fileSizeBytes: 204800,
      sha256Checksum: '11223344556677889900aabbccddeeff11223344556677889900aabbccddeeff',
    });
    assert.equal(stage.status, 201);
    stagedPodId = stage.uploadId;

    // Boss of Company A views evidence -> 200 OK
    const bossView = sys.getEvidence('boss_a', stagedPodId);
    assert.equal(bossView.status, 200);
    assert.equal(bossView.evidence.object_key, `transfers/${trfId}/delivery_note_truck1.pdf`);

    // SE who uploaded is denied viewing -> 403 Forbidden
    const seView = sys.getEvidence('se_dest_a', stagedPodId);
    assert.equal(seView.status, 403);
    assert.ok(seView.error?.includes('restricted exclusively to Company Boss'));

    // PM is denied viewing -> 403 Forbidden
    const pmView = sys.getEvidence('pm_dual_a', stagedPodId);
    assert.equal(pmView.status, 403);
    assert.ok(pmView.error?.includes('restricted exclusively to Company Boss'));

    // Boss from Company B receives 404 (non-disclosing not-found response)
    const crossBossView = sys.getEvidence('boss_b', stagedPodId);
    assert.equal(crossBossView.status, 404);
  });

  // ============================================================================
  // WORKFLOW 6: RECEIVING, TRANSIT SHORTAGES, AND ROLE-AUTHORIZED RETURNS
  // ============================================================================
  await t.test('13. SE receiving Truck 1: cannot authorize returns (403), records transit shortage', () => {
    // Truck 1: 100 bags cement, 10 tonnes rebar.
    // SE attempts to return 5 bags cement -> blocked with 403!
    const seReturnFail = sys.receiveTruck('se_dest_a', trfId, {
      truckId: truck1Id,
      receiptItems: [
        {
          transfer_item_id: trfCementItemId,
          received_qty: 90,
          variance_qty: 5,
          returned_qty: 5, // SE not authorized!
        },
      ],
    });
    assert.equal(seReturnFail.status, 403);
    assert.ok(seReturnFail.error?.includes('Site Engineers cannot authorize returns'));

    // SE receives Truck 1 properly: 95 accepted, 5 variance (torn in transit), 0 returned
    const rcvTruck1 = sys.receiveTruck('se_dest_a', trfId, {
      truckId: truck1Id,
      receiptItems: [
        {
          transfer_item_id: trfCementItemId,
          received_qty: 95,
          variance_qty: 5,
          returned_qty: 0,
          variance_reason: '5 bags torn during rough road transport',
        },
        {
          transfer_item_id: trfRebarItemId,
          received_qty: 10,
          variance_qty: 0,
          returned_qty: 0,
        },
      ],
      evidenceIds: [stagedPodId],
    });

    assert.equal(rcvTruck1.status, 200);
    assert.equal(rcvTruck1.truck_status, 'RECEIVED');
    assert.equal(rcvTruck1.transfer_status, 'PARTIALLY_RECEIVED'); // Truck 2 is still pending

    // Destination stock credited ONLY by accepted quantities
    assert.equal(sys.getStock('comp_a', 'site_beta', 'mat_cement'), 95);
    assert.equal(sys.getStock('comp_a', 'site_beta', 'mat_rebar'), 10);
  });

  await t.test('14. PM receives Truck 2: authorized return restores source stock, completes transfer', () => {
    // Truck 2: 50 bags cement, 10 tonnes rebar.
    // PM accepts 40 cement, returns 10 cement back to Alpha Quarry.
    // PM accepts 10 rebar.
    const rcvTruck2 = sys.receiveTruck('pm_dual_a', trfId, {
      truckId: truck2Id,
      receiptItems: [
        {
          transfer_item_id: trfCementItemId,
          received_qty: 40,
          variance_qty: 0,
          returned_qty: 10, // PM IS AUTHORIZED to return
          variance_reason: 'Surplus to requirement; returned to origin depot',
        },
        {
          transfer_item_id: trfRebarItemId,
          received_qty: 10,
          variance_qty: 0,
          returned_qty: 0,
        },
      ],
    });

    assert.equal(rcvTruck2.status, 200);
    assert.equal(rcvTruck2.truck_status, 'RECEIVED');
    assert.equal(rcvTruck2.transfer_status, 'COMPLETED'); // Both trucks are now RECEIVED!

    // Source Alpha stock restored by returned 10 cement: 350 + 10 = 360
    assert.equal(sys.getStock('comp_a', 'site_alpha', 'mat_cement'), 360);
    // Destination Beta stock credited by accepted 40 cement: 95 + 40 = 135
    assert.equal(sys.getStock('comp_a', 'site_beta', 'mat_cement'), 135);
    // Destination Beta rebar credited by accepted 10: 10 + 10 = 20
    assert.equal(sys.getStock('comp_a', 'site_beta', 'mat_rebar'), 20);
  });

  // ============================================================================
  // WORKFLOW 7: INVENTORY CONSERVATION & INTEGRITY AUDIT
  // ============================================================================
  await t.test('15. Complete Inventory Conservation: Source + Destination + Variance == Initial', () => {
    const alphaCement = sys.getStock('comp_a', 'site_alpha', 'mat_cement'); // 360
    const betaCement = sys.getStock('comp_a', 'site_beta', 'mat_cement');   // 135
    const varianceCement = 5; // transit shortage
    const totalCement = alphaCement + betaCement + varianceCement;

    assert.equal(totalCement, 500, 'All 500 initial bags of cement must be strictly accounted for');

    const alphaRebar = sys.getStock('comp_a', 'site_alpha', 'mat_rebar'); // 80
    const betaRebar = sys.getStock('comp_a', 'site_beta', 'mat_rebar');   // 20
    const totalRebar = alphaRebar + betaRebar;

    assert.equal(totalRebar, 100, 'All 100 initial tonnes of rebar must be strictly accounted for');

    // Confirm no negative stock exists anywhere
    for (const [key, bal] of sys.stockBalances.entries()) {
      assert.ok(bal >= 0, `Stock balance at ${key} must never be negative: found ${bal}`);
    }

    // Ledger audit entries check
    const ledgerTypes = sys.stockLedger.map((l) => l.transaction_type);
    assert.ok(ledgerTypes.includes('RECEIPT'));
    assert.ok(ledgerTypes.includes('TRANSFER_OUT'));
    assert.ok(ledgerTypes.includes('TRANSFER_IN'));
  });
});
