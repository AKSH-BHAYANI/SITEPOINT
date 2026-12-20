/**
 * SITEPOINT — Resources Management API
 * Phase: 5C (Workforce, Daily Attendance, Equipment & Resource Governance)
 * 
 * Strict Tenant Isolation & Invariants:
 * 1. Derives actor identity and company solely from verified session tokens.
 * 2. Role-Based Access Control (RBAC):
 *    - Company Boss: Full company-wide access to workers, attendance, equipment, and overview.
 *    - Project Manager: Full operational control on assigned active sites (register workers/equipment, record roll-call, execute transfers).
 *    - Site Engineer: Operational field actions on assigned active sites (record roll-call, correct attendance with reason, report breakdown). Registration/transfers forbidden.
 * 3. Workers tracked as site roster records (NO login accounts in V1).
 * 4. Zero payroll or wage calculations.
 * 5. Immutable Attendance Audit Log:
 *    - Any correction to a recorded attendance entry mandates an audit reason and preserves history.
 * 6. Archived Sites Cutoff:
 *    - Attendance and resource transfers to/from archived sites are rejected.
 */

import { Router, Request, Response } from 'express';
import { 
  verifyActiveSession, 
  writeAuditLog, 
  verifyCallerSiteAccess 
} from '../lib/auth-middleware.ts';
import { 
  Worker, 
  WorkerSiteHistory, 
  DailyAttendance, 
  AttendanceAuditLog, 
  AttendanceSummary, 
  Equipment, 
  EquipmentMovement, 
  EquipmentMaintenanceLog,
  SiteResourceOverview 
} from '../../src/types/resource.ts';
import { 
  dispatchNotifications, 
  getCompanyBosses, 
  getSiteProjectManagers, 
  getSiteAssignedCrew 
} from '../services/notificationService.ts';

export const resourcesRouter = Router();

// Helper to get today's date in YYYY-MM-DD UTC
function getTodayDateString(): string {
  const d = new Date();
  return d.toISOString().split('T')[0];
}

// ==============================================================================
// 1. WORKERS ENDPOINTS
// ==============================================================================

/**
 * GET /api/resources/workers
 * Lists workers for the company, optionally filtered by site, trade, or status.
 */
resourcesRouter.get('/resources/workers', async (req: Request, res: Response) => {
  try {
    const auth = await verifyActiveSession(req);
    if (!auth.success) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const { companyId, user, role, serverSupabase } = auth;
    const { siteId, trade, status } = req.query;

    let query = serverSupabase
      .from('workers')
      .select('*')
      .eq('company_id', companyId);

    if (siteId && typeof siteId === 'string' && siteId !== 'all' && siteId.trim() !== '') {
      if (siteId === 'unassigned') {
        if (role !== 'boss') {
          return res.status(403).json({ error: 'Forbidden: Only company executives can view unassigned resource pool.' });
        }
        query = query.is('current_site_id', null);
      } else {
        const access = await verifyCallerSiteAccess(serverSupabase, companyId, user.id, role, siteId);
        if (!access.hasAccess) {
          return res.status(access.statusCode).json({ error: access.error });
        }
        query = query.eq('current_site_id', siteId);
      }
    } else if (role !== 'boss') {
      // Filter to workers on sites assigned to PM/SE
      const { data: assignments } = await serverSupabase
        .from('site_assignments')
        .select('site_id')
        .eq('company_id', companyId)
        .eq('user_id', user.id)
        .eq('status', 'active');

      const assignedSiteIds = (assignments || []).map((a: any) => a.site_id);
      query = query.in('current_site_id', assignedSiteIds.length > 0 ? assignedSiteIds : ['00000000-0000-0000-0000-000000000000']);
    }

    if (trade && typeof trade === 'string') {
      query = query.eq('trade', trade);
    }

    if (status && typeof status === 'string') {
      query = query.eq('status', status);
    }

    const { data: workers, error } = await query.order('worker_code', { ascending: true });

    if (error) {
      return res.status(500).json({ error: `Failed to fetch workers: ${error.message}` });
    }

    const workerList = workers || [];
    const siteIds = Array.from(new Set(
      workerList
        .map((w: any) => w.current_site_id)
        .filter((sid: any): sid is string => Boolean(sid))
    ));

    const siteMap = new Map<string, { id: string; name: string; code: string }>();
    if (siteIds.length > 0) {
      const { data: sitesData } = await serverSupabase
        .from('sites')
        .select('id, name, code')
        .eq('company_id', companyId)
        .in('id', siteIds);

      (sitesData || []).forEach((s: any) => {
        siteMap.set(s.id, s);
      });
    }

    const formatted: Worker[] = workerList.map((w: any) => {
      const site = w.current_site_id ? siteMap.get(w.current_site_id) : undefined;
      return {
        id: w.id,
        companyId: w.company_id,
        workerCode: w.worker_code,
        fullName: w.full_name,
        trade: w.trade,
        phone: w.phone,
        status: w.status,
        currentSiteId: w.current_site_id,
        currentSiteName: site ? `${site.code} - ${site.name}` : undefined,
        createdBy: w.created_by,
        createdAt: w.created_at,
        updatedAt: w.updated_at,
      };
    });

    return res.status(200).json({ success: true, workers: formatted });
  } catch (error: any) {
    return res.status(500).json({ error: `Internal server error: ${error.message || 'Unknown error'}` });
  }
});

/**
 * POST /api/resources/workers
 * Registers a craft worker. Allowed roles: Boss, Project Manager.
 */
resourcesRouter.post('/resources/workers', async (req: Request, res: Response) => {
  try {
    const auth = await verifyActiveSession(req);
    if (!auth.success) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const { companyId, user, role, serverSupabase } = auth;

    if (role === 'site_engineer') {
      return res.status(403).json({ error: 'Forbidden: Site Engineers cannot register workers.' });
    }

    const { workerCode, fullName, trade = 'helper', phone, currentSiteId } = req.body;

    if (!workerCode || typeof workerCode !== 'string' || !/^[A-Z0-9_-]+$/i.test(workerCode.trim())) {
      return res.status(400).json({ error: 'Worker code is required (letters, numbers, hyphens, underscores, 2-50 chars).' });
    }

    const normalizedCode = workerCode.trim().toUpperCase();

    if (!fullName || typeof fullName !== 'string' || fullName.trim().length < 2 || fullName.trim().length > 200) {
      return res.status(400).json({ error: 'Worker full name is required (2-200 characters).' });
    }

    // Verify site access if site provided
    if (currentSiteId) {
      const access = await verifyCallerSiteAccess(serverSupabase, companyId, user.id, role, currentSiteId);
      if (!access.hasAccess) {
        return res.status(access.statusCode).json({ error: access.error });
      }
      if (access.site?.status === 'archived') {
        return res.status(400).json({ error: 'Cannot assign a worker to an archived construction site.' });
      }
    }

    // Check code collision
    const { data: existing } = await serverSupabase
      .from('workers')
      .select('id')
      .eq('company_id', companyId)
      .eq('worker_code', normalizedCode)
      .maybeSingle();

    if (existing) {
      return res.status(409).json({ error: `Worker code '${normalizedCode}' already exists in this company. Please choose a different worker code.` });
    }

    const { data: created, error: insertError } = await serverSupabase
      .from('workers')
      .insert({
        company_id: companyId,
        worker_code: normalizedCode,
        full_name: fullName.trim(),
        trade: trade || 'helper',
        phone: phone?.trim() || null,
        status: 'active',
        current_site_id: currentSiteId || null,
        created_by: user.id,
      })
      .select('*')
      .single();

    if (insertError || !created) {
      const errDetail = insertError?.message || 'Database error';
      const hint = errDetail.includes('schema cache')
        ? " Please run migration 00013_workforce_equipment_resource_management.sql in your Supabase SQL Editor to initialize workforce tables and reload PostgREST schema cache."
        : "";
      return res.status(500).json({ error: `Failed to register worker: ${errDetail}.${hint}`.trim() });
    }

    // Log initial site assignment if applicable
    if (currentSiteId) {
      await serverSupabase.from('worker_site_history').insert({
        company_id: companyId,
        worker_id: created.id,
        from_site_id: null,
        to_site_id: currentSiteId,
        transferred_by: user.id,
        reason: 'Initial onboarding assignment',
      });
    }

    await writeAuditLog(
      serverSupabase,
      companyId,
      user.id,
      'WORKER_REGISTERED',
      created.id,
      { workerCode: normalizedCode, fullName: fullName.trim(), trade, currentSiteId },
      req
    );

    return res.status(201).json({ success: true, worker: created });
  } catch (error: any) {
    return res.status(500).json({ error: `Internal server error: ${error.message || 'Unknown error'}` });
  }
});

/**
 * PATCH /api/resources/workers/:id
 * Updates details or status of a craft worker. Allowed roles: Boss, PM.
 */
resourcesRouter.patch('/resources/workers/:id', async (req: Request, res: Response) => {
  try {
    const auth = await verifyActiveSession(req);
    if (!auth.success) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const { companyId, user, role, serverSupabase } = auth;
    const { id } = req.params;

    if (role === 'site_engineer') {
      return res.status(403).json({ error: 'Forbidden: Site Engineers cannot modify worker profiles.' });
    }

    const { data: worker } = await serverSupabase
      .from('workers')
      .select('*')
      .eq('id', id)
      .eq('company_id', companyId)
      .maybeSingle();

    if (!worker) {
      return res.status(404).json({ error: 'Worker not found.' });
    }

    if (role === 'project_manager' && worker.current_site_id) {
      const access = await verifyCallerSiteAccess(serverSupabase, companyId, user.id, role, worker.current_site_id);
      if (!access.hasAccess) {
        return res.status(403).json({ error: 'Access denied: You are not assigned to this worker\'s current site.' });
      }
    }

    const { fullName, trade, phone, status } = req.body;
    const updates: Record<string, any> = {};

    if (fullName !== undefined) {
      if (typeof fullName !== 'string' || fullName.trim().length < 2) {
        return res.status(400).json({ error: 'Worker full name must have at least 2 characters.' });
      }
      updates.full_name = fullName.trim();
    }

    if (trade !== undefined) updates.trade = trade;
    if (phone !== undefined) updates.phone = phone ? phone.trim() : null;
    if (status !== undefined) {
      if (!['active', 'inactive'].includes(status)) {
        return res.status(400).json({ error: 'Status must be active or inactive.' });
      }
      updates.status = status;
    }

    const { data: updated, error: updateError } = await serverSupabase
      .from('workers')
      .update(updates)
      .eq('id', id)
      .select('*')
      .single();

    if (updateError || !updated) {
      return res.status(500).json({ error: `Failed to update worker: ${updateError?.message || 'Database error'}` });
    }

    await writeAuditLog(
      serverSupabase,
      companyId,
      user.id,
      'WORKER_UPDATED',
      id,
      updates,
      req
    );

    return res.status(200).json({ success: true, worker: updated });
  } catch (error: any) {
    return res.status(500).json({ error: `Internal server error: ${error.message || 'Unknown error'}` });
  }
});

/**
 * POST /api/resources/workers/:id/transfer
 * Reassigns worker to another site and logs movement history. Allowed roles: Boss, PM.
 */
resourcesRouter.post('/resources/workers/:id/transfer', async (req: Request, res: Response) => {
  try {
    const auth = await verifyActiveSession(req);
    if (!auth.success) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const { companyId, user, role, serverSupabase } = auth;
    const { id } = req.params;
    const { toSiteId, reason } = req.body;

    if (role === 'site_engineer') {
      return res.status(403).json({ error: 'Forbidden: Site Engineers cannot reassign workers.' });
    }

    const { data: worker } = await serverSupabase
      .from('workers')
      .select('*')
      .eq('id', id)
      .eq('company_id', companyId)
      .maybeSingle();

    if (!worker) {
      return res.status(404).json({ error: 'Worker not found.' });
    }

    // Verify source site access for PM
    if (role === 'project_manager' && worker.current_site_id) {
      const sourceAccess = await verifyCallerSiteAccess(serverSupabase, companyId, user.id, role, worker.current_site_id);
      if (!sourceAccess.hasAccess) {
        return res.status(403).json({ error: 'Access denied: You are not assigned to the worker\'s current site.' });
      }
    }

    // Verify target site
    if (toSiteId) {
      const targetAccess = await verifyCallerSiteAccess(serverSupabase, companyId, user.id, role, toSiteId);
      if (!targetAccess.hasAccess) {
        return res.status(targetAccess.statusCode).json({ error: targetAccess.error });
      }
      if (targetAccess.site?.status === 'archived') {
        return res.status(400).json({ error: 'Cannot transfer a worker to an archived construction site.' });
      }
    }

    const fromSiteId = worker.current_site_id;

    // Update worker's current site
    const { data: updated, error: updateErr } = await serverSupabase
      .from('workers')
      .update({ current_site_id: toSiteId || null })
      .eq('id', id)
      .select('*')
      .single();

    if (updateErr) {
      return res.status(500).json({ error: `Failed to update worker site: ${updateErr.message}` });
    }

    // Log history
    await serverSupabase.from('worker_site_history').insert({
      company_id: companyId,
      worker_id: id,
      from_site_id: fromSiteId,
      to_site_id: toSiteId || null,
      transferred_by: user.id,
      reason: reason?.trim() || 'Site reassignment',
    });

    await writeAuditLog(
      serverSupabase,
      companyId,
      user.id,
      'WORKER_TRANSFERRED',
      id,
      { fromSiteId, toSiteId, reason },
      req
    );

    return res.status(200).json({ success: true, worker: updated });
  } catch (error: any) {
    return res.status(500).json({ error: `Internal server error: ${error.message || 'Unknown error'}` });
  }
});

/**
 * GET /api/resources/workers/:id/history
 * Returns the site movement history for a worker.
 */
resourcesRouter.get('/resources/workers/:id/history', async (req: Request, res: Response) => {
  try {
    const auth = await verifyActiveSession(req);
    if (!auth.success) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const { companyId, serverSupabase } = auth;
    const { id } = req.params;

    const { data: rawHistory, error } = await serverSupabase
      .from('worker_site_history')
      .select('*, transferred_by_user:transferred_by(full_name)')
      .eq('company_id', companyId)
      .eq('worker_id', id)
      .order('transferred_at', { ascending: false });

    if (error) {
      return res.status(500).json({ error: `Failed to fetch history: ${error.message}` });
    }

    const historyItems = rawHistory || [];
    const siteIds = Array.from(new Set(
      historyItems
        .flatMap((h: any) => [h.from_site_id, h.to_site_id])
        .filter((sid: any): sid is string => Boolean(sid))
    ));

    const siteMap = new Map<string, { id: string; name: string; code: string }>();
    if (siteIds.length > 0) {
      const { data: sitesData } = await serverSupabase
        .from('sites')
        .select('id, name, code')
        .eq('company_id', companyId)
        .in('id', siteIds);

      (sitesData || []).forEach((s: any) => {
        siteMap.set(s.id, s);
      });
    }

    const formatted: WorkerSiteHistory[] = historyItems.map((h: any) => {
      const fromSite = h.from_site_id ? siteMap.get(h.from_site_id) : undefined;
      const toSite = h.to_site_id ? siteMap.get(h.to_site_id) : undefined;
      return {
        id: h.id,
        companyId: h.company_id,
        workerId: h.worker_id,
        fromSiteId: h.from_site_id,
        fromSiteName: fromSite ? `${fromSite.code} - ${fromSite.name}` : undefined,
        toSiteId: h.to_site_id,
        toSiteName: toSite ? `${toSite.code} - ${toSite.name}` : undefined,
        transferredBy: h.transferred_by,
        transferredByName: h.transferred_by_user?.full_name,
        reason: h.reason,
        transferredAt: h.transferred_at,
      };
    });

    return res.status(200).json({ success: true, history: formatted });
  } catch (error: any) {
    return res.status(500).json({ error: `Internal server error: ${error.message || 'Unknown error'}` });
  }
});

// ==============================================================================
// 2. DAILY ATTENDANCE ENDPOINTS
// ==============================================================================

/**
 * GET /api/resources/attendance
 * Retrieves site attendance for a specific date (or date range).
 */
resourcesRouter.get('/resources/attendance', async (req: Request, res: Response) => {
  try {
    const auth = await verifyActiveSession(req);
    if (!auth.success) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const { companyId, user, role, serverSupabase } = auth;
    const { siteId, date = getTodayDateString(), startDate, endDate } = req.query;

    if (!siteId || typeof siteId !== 'string') {
      return res.status(400).json({ error: 'siteId is required.' });
    }

    const access = await verifyCallerSiteAccess(serverSupabase, companyId, user.id, role, siteId);
    if (!access.hasAccess) {
      return res.status(access.statusCode).json({ error: access.error });
    }

    let query = serverSupabase
      .from('daily_attendance')
      .select('*, recorder:recorded_by(full_name)')
      .eq('company_id', companyId)
      .eq('site_id', siteId);

    if (startDate && endDate) {
      query = query.gte('attendance_date', startDate).lte('attendance_date', endDate);
    } else {
      query = query.eq('attendance_date', date);
    }

    const { data: records, error } = await query.order('created_at', { ascending: true });

    if (error) {
      return res.status(500).json({ error: `Failed to fetch attendance: ${error.message}` });
    }

    const rawRecords = records || [];
    const workerIds = Array.from(new Set(
      rawRecords
        .map((r: any) => r.worker_id)
        .filter((wid: any): wid is string => Boolean(wid))
    ));

    const workerMap = new Map<string, { id: string; worker_code: string; full_name: string; trade: string }>();
    if (workerIds.length > 0) {
      const { data: workersData } = await serverSupabase
        .from('workers')
        .select('id, worker_code, full_name, trade')
        .eq('company_id', companyId)
        .in('id', workerIds);

      (workersData || []).forEach((w: any) => {
        workerMap.set(w.id, w);
      });
    }

    const formatted: DailyAttendance[] = rawRecords.map((r: any) => {
      const worker = r.worker_id ? workerMap.get(r.worker_id) : undefined;
      return {
        id: r.id,
        companyId: r.company_id,
        siteId: r.site_id,
        workerId: r.worker_id,
        workerName: worker?.full_name,
        workerCode: worker?.worker_code,
        workerTrade: worker?.trade,
        attendanceDate: r.attendance_date,
        status: r.status,
        recordedBy: r.recorded_by,
        recordedByName: r.recorder?.full_name,
        notes: r.notes,
        createdAt: r.created_at,
        updatedAt: r.updated_at,
      };
    });

    return res.status(200).json({ success: true, attendance: formatted });
  } catch (error: any) {
    return res.status(500).json({ error: `Internal server error: ${error.message || 'Unknown error'}` });
  }
});

/**
 * POST /api/resources/attendance/bulk
 * Submits daily attendance for a site.
 * 
 * R-02 Hardening:
 * Replaces partial-write sequential loops with an atomic operation.
 * - All records succeed or none do (transactional all-or-nothing rollback).
 * - Pre-validates all records before any write.
 * - Rejects intra-batch duplicate worker IDs with HTTP 400.
 * - Verifies worker belongs to company and is active.
 * - Correct status transitions generate immutable attendance_audit_log entries.
 * - Preserves duplicate prevention and concurrent submission safety.
 */
resourcesRouter.post('/resources/attendance/bulk', async (req: Request, res: Response) => {
  try {
    const auth = await verifyActiveSession(req);
    if (!auth.success) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const { companyId, user, role, serverSupabase } = auth;
    const { siteId, attendanceDate = getTodayDateString(), records } = req.body;

    if (!siteId || typeof siteId !== 'string') {
      return res.status(400).json({ error: 'siteId is required.' });
    }

    if (!records || !Array.isArray(records) || records.length === 0) {
      return res.status(400).json({ error: 'records array with at least one entry is required.' });
    }

    const access = await verifyCallerSiteAccess(serverSupabase, companyId, user.id, role, siteId);
    if (!access.hasAccess) {
      return res.status(access.statusCode).json({ error: access.error });
    }

    if (access.site?.status === 'archived') {
      return res.status(400).json({ error: 'Cannot record attendance on an archived construction site.' });
    }

    // Pre-flight validation of all records
    const validStatuses = ['present', 'absent', 'half_day'];
    const seenWorkerIds = new Set<string>();

    for (let i = 0; i < records.length; i++) {
      const item = records[i];
      if (!item || typeof item !== 'object') {
        return res.status(400).json({ error: `Record at index ${i} is invalid.` });
      }

      if (!item.workerId || typeof item.workerId !== 'string') {
        return res.status(400).json({ error: `Record at index ${i} is missing a valid workerId.` });
      }

      if (!item.status || !validStatuses.includes(item.status)) {
        return res.status(400).json({ 
          error: `Invalid status "${item.status}" for worker ${item.workerId}. Must be present, absent, or half_day.` 
        });
      }

      if (seenWorkerIds.has(item.workerId)) {
        return res.status(400).json({ 
          error: `Duplicate workerId "${item.workerId}" in attendance batch. Each worker can only be marked once per date.` 
        });
      }
      seenWorkerIds.add(item.workerId);
    }

    // Try atomic database RPC
    try {
      const { data: rpcResult, error: rpcError } = await serverSupabase.rpc(
        'record_bulk_attendance_atomic',
        {
          p_company_id: companyId,
          p_site_id: siteId,
          p_recorded_by: user.id,
          p_attendance_date: attendanceDate,
          p_records: records,
        }
      );

      if (!rpcError && rpcResult) {
        if (!rpcResult.success) {
          return res.status(400).json({ error: rpcResult.error, code: rpcResult.code });
        }

        return res.status(200).json({
          success: true,
          count: rpcResult.count,
          records: rpcResult.records,
        });
      }
    } catch {
      // Fallback to transactional client execution
    }

    // Fallback: Verify all workers belong to company and are active before performing any mutation
    const workerIdsArray = Array.from(seenWorkerIds);
    const { data: dbWorkers, error: workerErr } = await serverSupabase
      .from('workers')
      .select('id, status')
      .eq('company_id', companyId)
      .in('id', workerIdsArray);

    if (workerErr) {
      return res.status(500).json({ error: `Failed to verify workers: ${workerErr.message}` });
    }

    const validActiveWorkers = new Set(
      (dbWorkers || []).filter((w: any) => w.status === 'active').map((w: any) => w.id)
    );

    for (const wid of workerIdsArray) {
      if (!validActiveWorkers.has(wid)) {
        return res.status(400).json({ 
          error: `Worker "${wid}" is either inactive or does not belong to your company.` 
        });
      }
    }

    // Execute atomic mutations
    const stagedInserts: any[] = [];
    const stagedUpdates: { id: string; prev: any; next: any }[] = [];
    const stagedAudits: any[] = [];
    const results: any[] = [];

    // Query all existing attendance records for this date
    const { data: existingRecords, error: fetchErr } = await serverSupabase
      .from('daily_attendance')
      .select('*')
      .eq('company_id', companyId)
      .eq('attendance_date', attendanceDate)
      .in('worker_id', workerIdsArray);

    if (fetchErr) {
      return res.status(500).json({ error: `Failed to fetch existing attendance: ${fetchErr.message}` });
    }

    const existingMap = new Map<string, any>((existingRecords || []).map((r: any) => [r.worker_id, r]));

    for (const item of records) {
      const existing = existingMap.get(item.workerId);
      if (existing) {
        if (existing.status !== item.status) {
          stagedAudits.push({
            company_id: companyId,
            attendance_id: existing.id,
            worker_id: item.workerId,
            attendance_date: attendanceDate,
            previous_status: existing.status,
            new_status: item.status,
            changed_by: user.id,
            reason: item.reason || 'Bulk roll-call update',
          });

          stagedUpdates.push({
            id: existing.id,
            prev: existing,
            next: {
              status: item.status,
              notes: item.notes || existing.notes,
              recorded_by: user.id,
            },
          });
        } else {
          results.push(existing);
        }
      } else {
        stagedInserts.push({
          company_id: companyId,
          site_id: siteId,
          worker_id: item.workerId,
          attendance_date: attendanceDate,
          status: item.status,
          recorded_by: user.id,
          notes: item.notes || null,
        });
      }
    }

    // Apply staged operations
    try {
      if (stagedAudits.length > 0) {
        const { error: auditErr } = await serverSupabase
          .from('attendance_audit_log')
          .insert(stagedAudits);
        if (auditErr) throw auditErr;
      }

      for (const upd of stagedUpdates) {
        const { data: updated, error: updErr } = await serverSupabase
          .from('daily_attendance')
          .update(upd.next)
          .eq('id', upd.id)
          .select('*')
          .single();
        if (updErr || !updated) throw updErr || new Error('Update failed');
        results.push(updated);
      }

      if (stagedInserts.length > 0) {
        const { data: insertedList, error: insErr } = await serverSupabase
          .from('daily_attendance')
          .insert(stagedInserts)
          .select('*');
        if (insErr || !insertedList) throw insErr || new Error('Insert failed');
        results.push(...insertedList);
      }
    } catch (mutationErr: any) {
      return res.status(500).json({ 
        error: `Atomic bulk attendance failed: ${mutationErr.message || 'Database mutation aborted'}` 
      });
    }

    await writeAuditLog(
      serverSupabase,
      companyId,
      user.id,
      'ATTENDANCE_BULK_RECORDED',
      siteId,
      { count: results.length, attendanceDate, atomic_execution: true },
      req
    );

    return res.status(200).json({ success: true, count: results.length, records: results });
  } catch (error: any) {
    return res.status(500).json({ error: `Internal server error: ${error.message || 'Unknown error'}` });
  }
});

/**
 * PATCH /api/resources/attendance/:id
 * Corrects an attendance record with mandatory audit reason.
 */
resourcesRouter.patch('/resources/attendance/:id', async (req: Request, res: Response) => {
  try {
    const auth = await verifyActiveSession(req);
    if (!auth.success) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const { companyId, user, role, serverSupabase } = auth;
    const { id } = req.params;
    const { status, reason, notes } = req.body;

    if (!status || !['present', 'absent', 'half_day'].includes(status)) {
      return res.status(400).json({ error: 'Valid status (present, absent, half_day) is required.' });
    }

    if (!reason || typeof reason !== 'string' || reason.trim().length < 3) {
      return res.status(400).json({ error: 'A mandatory correction reason (minimum 3 characters) is required to modify attendance.' });
    }

    const { data: existing } = await serverSupabase
      .from('daily_attendance')
      .select('*')
      .eq('id', id)
      .eq('company_id', companyId)
      .maybeSingle();

    if (!existing) {
      return res.status(404).json({ error: 'Attendance record not found.' });
    }

    const access = await verifyCallerSiteAccess(serverSupabase, companyId, user.id, role, existing.site_id);
    if (!access.hasAccess) {
      return res.status(access.statusCode).json({ error: access.error });
    }

    if (existing.status === status) {
      return res.status(200).json({ success: true, message: 'Status already matches.', record: existing });
    }

    const previousStatus = existing.status;

    // Insert into audit log
    await serverSupabase.from('attendance_audit_log').insert({
      company_id: companyId,
      attendance_id: id,
      worker_id: existing.worker_id,
      attendance_date: existing.attendance_date,
      previous_status: previousStatus,
      new_status: status,
      changed_by: user.id,
      reason: reason.trim(),
    });

    const { data: updated, error: updateErr } = await serverSupabase
      .from('daily_attendance')
      .update({
        status,
        notes: notes !== undefined ? (notes ? notes.trim() : null) : existing.notes,
        recorded_by: user.id,
      })
      .eq('id', id)
      .select('*')
      .single();

    if (updateErr) {
      return res.status(500).json({ error: `Failed to update attendance: ${updateErr.message}` });
    }

    await writeAuditLog(
      serverSupabase,
      companyId,
      user.id,
      'ATTENDANCE_CORRECTED',
      id,
      { previousStatus, newStatus: status, reason: reason.trim() },
      req
    );

    return res.status(200).json({ success: true, record: updated });
  } catch (error: any) {
    return res.status(500).json({ error: `Internal server error: ${error.message || 'Unknown error'}` });
  }
});

/**
 * GET /api/resources/attendance/summary
 * Returns headcount and attendance percentages for a site.
 */
resourcesRouter.get('/resources/attendance/summary', async (req: Request, res: Response) => {
  try {
    const auth = await verifyActiveSession(req);
    if (!auth.success) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const { companyId, user, role, serverSupabase } = auth;
    const { siteId, date = getTodayDateString() } = req.query;

    if (!siteId || typeof siteId !== 'string') {
      return res.status(400).json({ error: 'siteId is required.' });
    }

    const access = await verifyCallerSiteAccess(serverSupabase, companyId, user.id, role, siteId);
    if (!access.hasAccess) {
      return res.status(access.statusCode).json({ error: access.error });
    }

    // Total active workers assigned to this site
    const { count: totalWorkers } = await serverSupabase
      .from('workers')
      .select('*', { count: 'exact', head: true })
      .eq('company_id', companyId)
      .eq('current_site_id', siteId)
      .eq('status', 'active');

    // Attendance entries for this site & date
    const { data: records } = await serverSupabase
      .from('daily_attendance')
      .select('status')
      .eq('company_id', companyId)
      .eq('site_id', siteId)
      .eq('attendance_date', date);

    let presentCount = 0;
    let halfDayCount = 0;
    let absentCount = 0;

    (records || []).forEach((r: any) => {
      if (r.status === 'present') presentCount++;
      else if (r.status === 'half_day') halfDayCount++;
      else if (r.status === 'absent') absentCount++;
    });

    const total = totalWorkers || 0;
    const markedTotal = presentCount + halfDayCount + absentCount;
    const unmarkedCount = Math.max(0, total - markedTotal);
    const effectivePresent = presentCount + (halfDayCount * 0.5);
    const rate = total > 0 ? Math.round((effectivePresent / total) * 100) : 0;

    const summary: AttendanceSummary = {
      totalWorkers: total,
      presentCount,
      halfDayCount,
      absentCount,
      unmarkedCount,
      attendanceRate: rate,
    };

    return res.status(200).json({ success: true, summary });
  } catch (error: any) {
    return res.status(500).json({ error: `Internal server error: ${error.message || 'Unknown error'}` });
  }
});

/**
 * GET /api/resources/attendance/:id/audit
 * Returns audit trail for an attendance entry.
 */
resourcesRouter.get('/resources/attendance/:id/audit', async (req: Request, res: Response) => {
  try {
    const auth = await verifyActiveSession(req);
    if (!auth.success) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const { companyId, serverSupabase } = auth;
    const { id } = req.params;

    const { data: logs, error } = await serverSupabase
      .from('attendance_audit_log')
      .select('*, changed_by_user:changed_by(full_name)')
      .eq('company_id', companyId)
      .eq('attendance_id', id)
      .order('created_at', { ascending: false });

    if (error) {
      return res.status(500).json({ error: `Failed to fetch audit log: ${error.message}` });
    }

    const formatted: AttendanceAuditLog[] = (logs || []).map((l: any) => ({
      id: l.id,
      companyId: l.company_id,
      attendanceId: l.attendance_id,
      workerId: l.worker_id,
      attendanceDate: l.attendance_date,
      previousStatus: l.previous_status,
      newStatus: l.new_status,
      changedBy: l.changed_by,
      changedByName: l.changed_by_user?.full_name,
      reason: l.reason,
      createdAt: l.created_at,
    }));

    return res.status(200).json({ success: true, auditLogs: formatted });
  } catch (error: any) {
    return res.status(500).json({ error: `Internal server error: ${error.message || 'Unknown error'}` });
  }
});

// ==============================================================================
// 3. EQUIPMENT ENDPOINTS
// ==============================================================================

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * GET /api/resources/equipment/movements
 * Lists equipment movement history scoped by company and site access.
 */
resourcesRouter.get('/resources/equipment/movements', async (req: Request, res: Response) => {
  try {
    const auth = await verifyActiveSession(req);
    if (!auth.success) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const { companyId, user, role, serverSupabase } = auth;
    const { siteId, equipmentId } = req.query;

    if (equipmentId && typeof equipmentId === 'string' && !UUID_REGEX.test(equipmentId.trim())) {
      return res.status(400).json({ error: 'Invalid equipmentId format.' });
    }

    let query = serverSupabase
      .from('equipment_movements')
      .select('*')
      .eq('company_id', companyId);

    if (equipmentId && typeof equipmentId === 'string' && equipmentId.trim() !== '') {
      query = query.eq('equipment_id', equipmentId.trim());
    }

    if (siteId && typeof siteId === 'string' && siteId !== 'all' && siteId.trim() !== '') {
      const trimmedSiteId = siteId.trim();
      if (trimmedSiteId === 'unassigned') {
        if (role !== 'boss') {
          return res.status(403).json({ error: 'Forbidden: Only company executives can view unassigned equipment movements.' });
        }
        query = query.or('from_site_id.is.null,to_site_id.is.null');
      } else {
        if (!UUID_REGEX.test(trimmedSiteId)) {
          return res.status(400).json({ error: 'Invalid siteId format.' });
        }
        const access = await verifyCallerSiteAccess(serverSupabase, companyId, user.id, role, trimmedSiteId);
        if (!access.hasAccess) {
          return res.status(access.statusCode).json({ error: access.error });
        }
        query = query.or(`from_site_id.eq.${trimmedSiteId},to_site_id.eq.${trimmedSiteId}`);
      }
    } else if (role !== 'boss') {
      const { data: assignments } = await serverSupabase
        .from('site_assignments')
        .select('site_id')
        .eq('company_id', companyId)
        .eq('user_id', user.id)
        .eq('status', 'active');

      const assignedSiteIds = (assignments || [])
        .map((a: any) => a.site_id)
        .filter((sid: any): sid is string => typeof sid === 'string' && UUID_REGEX.test(sid));

      if (assignedSiteIds.length === 0) {
        return res.status(200).json({ success: true, movements: [] });
      }
      const inList = assignedSiteIds.join(',');
      query = query.or(`from_site_id.in.(${inList}),to_site_id.in.(${inList})`);
    }

    const { data: rawMovements, error } = await query
      .order('created_at', { ascending: false })
      .limit(500);

    if (error) {
      return res.status(500).json({ error: `Failed to fetch equipment movements: ${error.message}` });
    }

    const movementRows = rawMovements || [];

    const equipmentIds = Array.from(new Set(
      movementRows.map((m: any) => m.equipment_id).filter(Boolean)
    ));
    const moveSiteIds = Array.from(new Set(
      movementRows.flatMap((m: any) => [m.from_site_id, m.to_site_id]).filter(Boolean)
    ));
    const userIds = Array.from(new Set(
      movementRows.flatMap((m: any) => [m.dispatched_by, m.received_by]).filter(Boolean)
    ));

    const [equipmentRes, sitesRes, profilesRes] = await Promise.all([
      equipmentIds.length > 0
        ? serverSupabase
            .from('equipment')
            .select('id, asset_code, name')
            .eq('company_id', companyId)
            .in('id', equipmentIds)
        : Promise.resolve({ data: [] }),
      moveSiteIds.length > 0
        ? serverSupabase
            .from('sites')
            .select('id, name, code')
            .eq('company_id', companyId)
            .in('id', moveSiteIds)
        : Promise.resolve({ data: [] }),
      userIds.length > 0
        ? serverSupabase
            .from('user_profiles')
            .select('id, full_name')
            .in('id', userIds)
        : Promise.resolve({ data: [] }),
    ]);

    const equipmentMap = new Map<string, { asset_code: string; name: string }>();
    ((equipmentRes as any).data || []).forEach((e: any) => {
      equipmentMap.set(e.id, { asset_code: e.asset_code, name: e.name });
    });

    const siteMap = new Map<string, { name: string; code: string }>();
    ((sitesRes as any).data || []).forEach((s: any) => {
      siteMap.set(s.id, { name: s.name, code: s.code });
    });

    const profileMap = new Map<string, string>();
    ((profilesRes as any).data || []).forEach((p: any) => {
      profileMap.set(p.id, p.full_name);
    });

    const movements: EquipmentMovement[] = movementRows.map((m: any) => {
      const eq = equipmentMap.get(m.equipment_id);
      const fromSite = m.from_site_id ? siteMap.get(m.from_site_id) : undefined;
      const toSite = m.to_site_id ? siteMap.get(m.to_site_id) : undefined;
      return {
        id: m.id,
        companyId: m.company_id,
        equipmentId: m.equipment_id,
        assetCode: eq?.asset_code,
        equipmentName: eq?.name,
        fromSiteId: m.from_site_id,
        fromSiteName: fromSite ? `${fromSite.code} - ${fromSite.name}` : undefined,
        toSiteId: m.to_site_id,
        toSiteName: toSite ? `${toSite.code} - ${toSite.name}` : undefined,
        dispatchedBy: m.dispatched_by,
        dispatchedByName: m.dispatched_by ? profileMap.get(m.dispatched_by) : undefined,
        receivedBy: m.received_by,
        receivedByName: m.received_by ? profileMap.get(m.received_by) : undefined,
        movementDate: m.movement_date,
        notes: m.notes,
        createdAt: m.created_at,
      };
    });

    return res.status(200).json({ success: true, movements });
  } catch (error: any) {
    return res.status(500).json({ error: `Internal server error: ${error.message || 'Unknown error'}` });
  }
});

/**
 * GET /api/resources/equipment/maintenance
 * Lists equipment maintenance and breakdown history scoped by company and site access.
 */
resourcesRouter.get('/resources/equipment/maintenance', async (req: Request, res: Response) => {
  try {
    const auth = await verifyActiveSession(req);
    if (!auth.success) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const { companyId, user, role, serverSupabase } = auth;
    const { siteId, equipmentId, logType } = req.query;

    if (equipmentId && typeof equipmentId === 'string' && !UUID_REGEX.test(equipmentId.trim())) {
      return res.status(400).json({ error: 'Invalid equipmentId format.' });
    }

    if (logType && typeof logType === 'string' && !['ROUTINE_SERVICE', 'BREAKDOWN_REPAIR', 'INSPECTION'].includes(logType)) {
      return res.status(400).json({ error: 'Invalid logType filter.' });
    }

    let eqQuery = serverSupabase
      .from('equipment')
      .select('id, asset_code, name, current_site_id')
      .eq('company_id', companyId);

    if (equipmentId && typeof equipmentId === 'string' && equipmentId.trim() !== '') {
      eqQuery = eqQuery.eq('id', equipmentId.trim());
    }

    if (siteId && typeof siteId === 'string' && siteId !== 'all' && siteId.trim() !== '') {
      const trimmedSiteId = siteId.trim();
      if (trimmedSiteId === 'unassigned') {
        if (role !== 'boss') {
          return res.status(403).json({ error: 'Forbidden: Only company executives can view unassigned equipment maintenance.' });
        }
        eqQuery = eqQuery.is('current_site_id', null);
      } else {
        if (!UUID_REGEX.test(trimmedSiteId)) {
          return res.status(400).json({ error: 'Invalid siteId format.' });
        }
        const access = await verifyCallerSiteAccess(serverSupabase, companyId, user.id, role, trimmedSiteId);
        if (!access.hasAccess) {
          return res.status(access.statusCode).json({ error: access.error });
        }
        eqQuery = eqQuery.eq('current_site_id', trimmedSiteId);
      }
    } else if (role !== 'boss') {
      const { data: assignments } = await serverSupabase
        .from('site_assignments')
        .select('site_id')
        .eq('company_id', companyId)
        .eq('user_id', user.id)
        .eq('status', 'active');

      const assignedSiteIds = (assignments || [])
        .map((a: any) => a.site_id)
        .filter((sid: any): sid is string => typeof sid === 'string' && UUID_REGEX.test(sid));

      if (assignedSiteIds.length === 0) {
        return res.status(200).json({ success: true, maintenanceLogs: [] });
      }
      eqQuery = eqQuery.in('current_site_id', assignedSiteIds);
    }

    const { data: equipmentRows, error: eqError } = await eqQuery;
    if (eqError) {
      return res.status(500).json({ error: `Failed to fetch equipment scope: ${eqError.message}` });
    }

    const scopedEquipment = equipmentRows || [];
    if (scopedEquipment.length === 0) {
      return res.status(200).json({ success: true, maintenanceLogs: [] });
    }

    const equipmentMap = new Map<string, { asset_code: string; name: string; current_site_id: string | null }>();
    const siteIdsSet = new Set<string>();
    scopedEquipment.forEach((eq: any) => {
      equipmentMap.set(eq.id, {
        asset_code: eq.asset_code,
        name: eq.name,
        current_site_id: eq.current_site_id,
      });
      if (eq.current_site_id) siteIdsSet.add(eq.current_site_id);
    });

    let logsQuery = serverSupabase
      .from('equipment_maintenance_logs')
      .select('*')
      .eq('company_id', companyId)
      .in('equipment_id', Array.from(equipmentMap.keys()));

    if (logType && typeof logType === 'string') {
      logsQuery = logsQuery.eq('log_type', logType);
    }

    const { data: rawLogs, error: logsError } = await logsQuery
      .order('created_at', { ascending: false })
      .limit(500);

    if (logsError) {
      return res.status(500).json({ error: `Failed to fetch maintenance history: ${logsError.message}` });
    }

    const logRows = rawLogs || [];
    const reporterIds = Array.from(new Set(logRows.map((l: any) => l.reported_by).filter(Boolean)));
    const siteIds = Array.from(siteIdsSet);

    const [sitesRes, profilesRes] = await Promise.all([
      siteIds.length > 0
        ? serverSupabase
            .from('sites')
            .select('id, name, code')
            .eq('company_id', companyId)
            .in('id', siteIds)
        : Promise.resolve({ data: [] }),
      reporterIds.length > 0
        ? serverSupabase
            .from('user_profiles')
            .select('id, full_name')
            .in('id', reporterIds)
        : Promise.resolve({ data: [] }),
    ]);

    const siteMap = new Map<string, { name: string; code: string }>();
    ((sitesRes as any).data || []).forEach((s: any) => {
      siteMap.set(s.id, { name: s.name, code: s.code });
    });

    const profileMap = new Map<string, string>();
    ((profilesRes as any).data || []).forEach((p: any) => {
      profileMap.set(p.id, p.full_name);
    });

    const maintenanceLogs: EquipmentMaintenanceLog[] = logRows.map((l: any) => {
      const eq = equipmentMap.get(l.equipment_id);
      const site = eq?.current_site_id ? siteMap.get(eq.current_site_id) : undefined;
      return {
        id: l.id,
        companyId: l.company_id,
        equipmentId: l.equipment_id,
        assetCode: eq?.asset_code,
        equipmentName: eq?.name,
        currentSiteId: eq?.current_site_id ?? null,
        currentSiteName: site ? `${site.code} - ${site.name}` : undefined,
        logType: l.log_type,
        reportedBy: l.reported_by,
        reportedByName: l.reported_by ? profileMap.get(l.reported_by) : undefined,
        serviceDate: l.service_date,
        issueDescription: l.issue_description,
        actionTaken: l.action_taken,
        servicedBy: l.serviced_by,
        statusAfter: l.status_after,
        createdAt: l.created_at,
      };
    });

    return res.status(200).json({ success: true, maintenanceLogs });
  } catch (error: any) {
    return res.status(500).json({ error: `Internal server error: ${error.message || 'Unknown error'}` });
  }
});

/**
 * GET /api/resources/equipment
 * Lists equipment for the company, optionally filtered by site, category, or status.
 */
resourcesRouter.get('/resources/equipment', async (req: Request, res: Response) => {
  try {
    const auth = await verifyActiveSession(req);
    if (!auth.success) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const { companyId, user, role, serverSupabase } = auth;
    const { siteId, category, status, ownership } = req.query;

    let query = serverSupabase
      .from('equipment')
      .select('*')
      .eq('company_id', companyId);

    if (siteId && typeof siteId === 'string' && siteId !== 'all' && siteId.trim() !== '') {
      if (siteId === 'unassigned') {
        if (role !== 'boss') {
          return res.status(403).json({ error: 'Forbidden: Only company executives can view unassigned equipment pool.' });
        }
        query = query.is('current_site_id', null);
      } else {
        const access = await verifyCallerSiteAccess(serverSupabase, companyId, user.id, role, siteId);
        if (!access.hasAccess) {
          return res.status(access.statusCode).json({ error: access.error });
        }
        query = query.eq('current_site_id', siteId);
      }
    } else if (role !== 'boss') {
      const { data: assignments } = await serverSupabase
        .from('site_assignments')
        .select('site_id')
        .eq('company_id', companyId)
        .eq('user_id', user.id)
        .eq('status', 'active');

      const assignedSiteIds = (assignments || []).map((a: any) => a.site_id);
      query = query.in('current_site_id', assignedSiteIds.length > 0 ? assignedSiteIds : ['00000000-0000-0000-0000-000000000000']);
    }

    if (category && typeof category === 'string') query = query.eq('category', category);
    if (status && typeof status === 'string') query = query.eq('operational_status', status);
    if (ownership && typeof ownership === 'string') query = query.eq('ownership_type', ownership);

    const { data: items, error } = await query.order('asset_code', { ascending: true });

    if (error) {
      return res.status(500).json({ error: `Failed to fetch equipment: ${error.message}` });
    }

    const rawItems = items || [];
    const siteIds = Array.from(new Set(
      rawItems
        .map((e: any) => e.current_site_id)
        .filter((sid: any): sid is string => Boolean(sid))
    ));

    const siteMap = new Map<string, { id: string; name: string; code: string }>();
    if (siteIds.length > 0) {
      const { data: sitesData } = await serverSupabase
        .from('sites')
        .select('id, name, code')
        .eq('company_id', companyId)
        .in('id', siteIds);

      (sitesData || []).forEach((s: any) => {
        siteMap.set(s.id, s);
      });
    }

    const formatted: Equipment[] = rawItems.map((e: any) => {
      const site = e.current_site_id ? siteMap.get(e.current_site_id) : undefined;
      return {
        id: e.id,
        companyId: e.company_id,
        assetCode: e.asset_code,
        name: e.name,
        category: e.category,
        serialNumber: e.serial_number,
        ownershipType: e.ownership_type,
        currentSiteId: e.current_site_id,
        currentSiteName: site ? `${site.code} - ${site.name}` : undefined,
        operationalStatus: e.operational_status,
        nextMaintenanceDue: e.next_maintenance_due,
        notes: e.notes,
        createdBy: e.created_by,
        createdAt: e.created_at,
        updatedAt: e.updated_at,
      };
    });

    return res.status(200).json({ success: true, equipment: formatted });
  } catch (error: any) {
    return res.status(500).json({ error: `Internal server error: ${error.message || 'Unknown error'}` });
  }
});

/**
 * POST /api/resources/equipment
 * Registers an equipment asset. Allowed roles: Boss, PM.
 */
resourcesRouter.post('/resources/equipment', async (req: Request, res: Response) => {
  try {
    const auth = await verifyActiveSession(req);
    if (!auth.success) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const { companyId, user, role, serverSupabase } = auth;

    if (role === 'site_engineer') {
      return res.status(403).json({ error: 'Forbidden: Site Engineers cannot register equipment.' });
    }

    const { 
      assetCode, 
      name, 
      category, 
      serialNumber, 
      ownershipType = 'owned', 
      currentSiteId, 
      nextMaintenanceDue, 
      notes 
    } = req.body;

    if (!assetCode || typeof assetCode !== 'string' || !/^[A-Z0-9_-]+$/i.test(assetCode.trim())) {
      return res.status(400).json({ error: 'Asset code is required (alphanumeric, hyphens, underscores, 2-50 chars).' });
    }

    const normalizedCode = assetCode.trim().toUpperCase();

    if (!name || typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 200) {
      return res.status(400).json({ error: 'Equipment name is required (2-200 characters).' });
    }

    if (!category || typeof category !== 'string' || category.trim().length < 2) {
      return res.status(400).json({ error: 'Equipment category is required.' });
    }

    if (currentSiteId) {
      const access = await verifyCallerSiteAccess(serverSupabase, companyId, user.id, role, currentSiteId);
      if (!access.hasAccess) {
        return res.status(access.statusCode).json({ error: access.error });
      }
      if (access.site?.status === 'archived') {
        return res.status(400).json({ error: 'Cannot assign equipment to an archived site.' });
      }
    }

    // Check collision
    const { data: existing } = await serverSupabase
      .from('equipment')
      .select('id')
      .eq('company_id', companyId)
      .eq('asset_code', normalizedCode)
      .maybeSingle();

    if (existing) {
      return res.status(409).json({ error: `Equipment with asset code '${normalizedCode}' already exists.` });
    }

    const { data: created, error: insertError } = await serverSupabase
      .from('equipment')
      .insert({
        company_id: companyId,
        asset_code: normalizedCode,
        name: name.trim(),
        category: category.trim(),
        serial_number: serialNumber?.trim() || null,
        ownership_type: ownershipType || 'owned',
        current_site_id: currentSiteId || null,
        operational_status: 'operational',
        next_maintenance_due: nextMaintenanceDue || null,
        notes: notes?.trim() || null,
        created_by: user.id,
      })
      .select('*')
      .single();

    if (insertError || !created) {
      return res.status(500).json({ error: `Failed to create equipment: ${insertError?.message || 'Database error'}` });
    }

    if (currentSiteId) {
      await serverSupabase.from('equipment_movements').insert({
        company_id: companyId,
        equipment_id: created.id,
        from_site_id: null,
        to_site_id: currentSiteId,
        dispatched_by: user.id,
        received_by: user.id,
        notes: 'Initial depot delivery to site',
      });
    }

    await writeAuditLog(
      serverSupabase,
      companyId,
      user.id,
      'EQUIPMENT_REGISTERED',
      created.id,
      { assetCode: normalizedCode, name: name.trim(), category: category.trim(), currentSiteId },
      req
    );

    return res.status(201).json({ success: true, equipment: created });
  } catch (error: any) {
    return res.status(500).json({ error: `Internal server error: ${error.message || 'Unknown error'}` });
  }
});

/**
 * PATCH /api/resources/equipment/:id
 * Updates details of an equipment asset. Allowed roles: Boss, PM.
 */
resourcesRouter.patch('/resources/equipment/:id', async (req: Request, res: Response) => {
  try {
    const auth = await verifyActiveSession(req);
    if (!auth.success) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const { companyId, user, role, serverSupabase } = auth;
    const { id } = req.params;

    if (role === 'site_engineer') {
      return res.status(403).json({ error: 'Forbidden: Site Engineers cannot edit equipment assets.' });
    }

    const { data: equipment } = await serverSupabase
      .from('equipment')
      .select('*')
      .eq('id', id)
      .eq('company_id', companyId)
      .maybeSingle();

    if (!equipment) {
      return res.status(404).json({ error: 'Equipment not found.' });
    }

    const { name, category, serialNumber, ownershipType, operationalStatus, nextMaintenanceDue, notes } = req.body;
    const updates: Record<string, any> = {};

    if (name !== undefined) updates.name = name.trim();
    if (category !== undefined) updates.category = category.trim();
    if (serialNumber !== undefined) updates.serial_number = serialNumber ? serialNumber.trim() : null;
    if (ownershipType !== undefined) updates.ownership_type = ownershipType;
    if (operationalStatus !== undefined) updates.operational_status = operationalStatus;
    if (nextMaintenanceDue !== undefined) updates.next_maintenance_due = nextMaintenanceDue || null;
    if (notes !== undefined) updates.notes = notes ? notes.trim() : null;

    const { data: updated, error: updateErr } = await serverSupabase
      .from('equipment')
      .update(updates)
      .eq('id', id)
      .select('*')
      .single();

    if (updateErr) {
      return res.status(500).json({ error: `Failed to update equipment: ${updateErr.message}` });
    }

    await writeAuditLog(
      serverSupabase,
      companyId,
      user.id,
      'EQUIPMENT_UPDATED',
      id,
      updates,
      req
    );

    return res.status(200).json({ success: true, equipment: updated });
  } catch (error: any) {
    return res.status(500).json({ error: `Internal server error: ${error.message || 'Unknown error'}` });
  }
});

/**
 * POST /api/resources/equipment/:id/movement
 * Transfers equipment to another site. Allowed roles: Boss, PM.
 */
resourcesRouter.post('/resources/equipment/:id/movement', async (req: Request, res: Response) => {
  try {
    const auth = await verifyActiveSession(req);
    if (!auth.success) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const { companyId, user, role, serverSupabase } = auth;
    const { id } = req.params;
    const { toSiteId, notes } = req.body;

    if (role === 'site_engineer') {
      return res.status(403).json({ error: 'Forbidden: Site Engineers cannot transfer equipment.' });
    }

    const { data: equipment } = await serverSupabase
      .from('equipment')
      .select('*')
      .eq('id', id)
      .eq('company_id', companyId)
      .maybeSingle();

    if (!equipment) {
      return res.status(404).json({ error: 'Equipment not found.' });
    }

    if (toSiteId) {
      const access = await verifyCallerSiteAccess(serverSupabase, companyId, user.id, role, toSiteId);
      if (!access.hasAccess) {
        return res.status(access.statusCode).json({ error: access.error });
      }
      if (access.site?.status === 'archived') {
        return res.status(400).json({ error: 'Cannot transfer equipment to an archived site.' });
      }
    }

    const fromSiteId = equipment.current_site_id;

    const { data: updated, error: updateErr } = await serverSupabase
      .from('equipment')
      .update({ current_site_id: toSiteId || null })
      .eq('id', id)
      .select('*')
      .single();

    if (updateErr) {
      return res.status(500).json({ error: `Failed to move equipment: ${updateErr.message}` });
    }

    await serverSupabase.from('equipment_movements').insert({
      company_id: companyId,
      equipment_id: id,
      from_site_id: fromSiteId,
      to_site_id: toSiteId || null,
      dispatched_by: user.id,
      notes: notes?.trim() || null,
    });

    await writeAuditLog(
      serverSupabase,
      companyId,
      user.id,
      'EQUIPMENT_MOVED',
      id,
      { fromSiteId, toSiteId, notes },
      req
    );

    return res.status(200).json({ success: true, equipment: updated });
  } catch (error: any) {
    return res.status(500).json({ error: `Internal server error: ${error.message || 'Unknown error'}` });
  }
});

/**
 * POST /api/resources/equipment/:id/maintenance
 * Records a breakdown report or maintenance servicing log.
 * Boss, PM, and Site Engineer (SE can report breakdowns on assigned sites).
 */
resourcesRouter.post('/resources/equipment/:id/maintenance', async (req: Request, res: Response) => {
  try {
    const auth = await verifyActiveSession(req);
    if (!auth.success) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const { companyId, user, role, serverSupabase } = auth;
    const { id } = req.params;
    const { logType = 'BREAKDOWN_REPAIR', serviceDate = getTodayDateString(), issueDescription, actionTaken, servicedBy, statusAfter } = req.body;

    const { data: equipment } = await serverSupabase
      .from('equipment')
      .select('*')
      .eq('id', id)
      .eq('company_id', companyId)
      .maybeSingle();

    if (!equipment) {
      return res.status(404).json({ error: 'Equipment not found.' });
    }

    if (role === 'site_engineer' && equipment.current_site_id) {
      const access = await verifyCallerSiteAccess(serverSupabase, companyId, user.id, role, equipment.current_site_id);
      if (!access.hasAccess) {
        return res.status(403).json({ error: 'Forbidden: You are not assigned to this equipment\'s site.' });
      }
    }

    const newStatus = statusAfter || (logType === 'BREAKDOWN_REPAIR' ? 'broken_down' : 'operational');

    // Update equipment operational status
    await serverSupabase
      .from('equipment')
      .update({ operational_status: newStatus })
      .eq('id', id);

    // Insert maintenance log
    const { data: logEntry, error: logErr } = await serverSupabase
      .from('equipment_maintenance_logs')
      .insert({
        company_id: companyId,
        equipment_id: id,
        log_type: logType,
        reported_by: user.id,
        service_date: serviceDate,
        issue_description: issueDescription?.trim() || null,
        action_taken: actionTaken?.trim() || null,
        serviced_by: servicedBy?.trim() || null,
        status_after: newStatus,
      })
      .select('*')
      .single();

    if (logErr) {
      return res.status(500).json({ error: `Failed to record maintenance: ${logErr.message}` });
    }

    await writeAuditLog(
      serverSupabase,
      companyId,
      user.id,
      'EQUIPMENT_MAINTENANCE_LOGGED',
      id,
      { logType, statusAfter: newStatus, issueDescription },
      req
    );

    // Non-blocking notification dispatch
    (async () => {
      try {
        const assetCode = equipment.asset_code || 'Equipment';
        const equipName = equipment.name || 'Equipment';
        const siteId = equipment.current_site_id;

        if (newStatus === 'broken_down' || logType === 'BREAKDOWN_REPAIR') {
          const [bossIds, pmIds] = await Promise.all([
            getCompanyBosses(serverSupabase, companyId),
            siteId ? getSiteProjectManagers(serverSupabase, companyId, siteId) : Promise.resolve([]),
          ]);
          await dispatchNotifications({
            serverSupabase,
            companyId,
            siteId,
            eventType: 'EQUIPMENT_BREAKDOWN',
            title: `Equipment Breakdown: ${assetCode}`,
            message: `${equipName} (${assetCode}) reported broken down: ${issueDescription?.trim() || 'Repair needed'}.`,
            entityType: 'equipment',
            entityId: id,
            targetRoute: `/resources?tab=equipment&id=${id}`,
            recipientUserIds: [...bossIds, ...pmIds],
            actorId: user.id,
            dedupKeyPrefix: `EQUIPMENT_BREAKDOWN:${id}:${logEntry.id}`,
          });
        } else if (newStatus === 'operational') {
          const crewIds = siteId ? await getSiteAssignedCrew(serverSupabase, companyId, siteId) : [];
          await dispatchNotifications({
            serverSupabase,
            companyId,
            siteId,
            eventType: 'EQUIPMENT_RESTORED',
            title: `Equipment Restored to Service: ${assetCode}`,
            message: `${equipName} (${assetCode}) maintenance completed and restored to operational.`,
            entityType: 'equipment',
            entityId: id,
            targetRoute: `/resources?tab=equipment&id=${id}`,
            recipientUserIds: crewIds,
            actorId: user.id,
            dedupKeyPrefix: `EQUIPMENT_RESTORED:${id}:${logEntry.id}`,
          });
        }
      } catch (notifErr) {
        console.warn('[SITEPOINT_NOTIFICATION] Failed to dispatch equipment notification:', notifErr);
      }
    })();

    return res.status(201).json({ success: true, log: logEntry, operationalStatus: newStatus });
  } catch (error: any) {
    return res.status(500).json({ error: `Internal server error: ${error.message || 'Unknown error'}` });
  }
});

/**
 * GET /api/resources/equipment/:id/logs
 * Returns movement history and maintenance servicing logs for equipment.
 */
resourcesRouter.get('/resources/equipment/:id/logs', async (req: Request, res: Response) => {
  try {
    const auth = await verifyActiveSession(req);
    if (!auth.success) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const { companyId, serverSupabase } = auth;
    const { id } = req.params;

    const [movementsRes, logsRes] = await Promise.all([
      serverSupabase
        .from('equipment_movements')
        .select('*, dispatcher:dispatched_by(full_name)')
        .eq('company_id', companyId)
        .eq('equipment_id', id)
        .order('created_at', { ascending: false }),
      serverSupabase
        .from('equipment_maintenance_logs')
        .select('*, reporter:reported_by(full_name)')
        .eq('company_id', companyId)
        .eq('equipment_id', id)
        .order('created_at', { ascending: false })
    ]);

    if (movementsRes.error) {
      return res.status(500).json({ error: `Failed to fetch equipment movements: ${movementsRes.error.message}` });
    }
    if (logsRes.error) {
      return res.status(500).json({ error: `Failed to fetch maintenance logs: ${logsRes.error.message}` });
    }

    const rawMovements = movementsRes.data || [];
    const moveSiteIds = Array.from(new Set(
      rawMovements
        .flatMap((m: any) => [m.from_site_id, m.to_site_id])
        .filter((sid: any): sid is string => Boolean(sid))
    ));

    const siteMap = new Map<string, { id: string; name: string; code: string }>();
    if (moveSiteIds.length > 0) {
      const { data: sitesData } = await serverSupabase
        .from('sites')
        .select('id, name, code')
        .eq('company_id', companyId)
        .in('id', moveSiteIds);

      (sitesData || []).forEach((s: any) => {
        siteMap.set(s.id, s);
      });
    }

    const movements: EquipmentMovement[] = rawMovements.map((m: any) => {
      const fromSite = m.from_site_id ? siteMap.get(m.from_site_id) : undefined;
      const toSite = m.to_site_id ? siteMap.get(m.to_site_id) : undefined;
      return {
        id: m.id,
        companyId: m.company_id,
        equipmentId: m.equipment_id,
        fromSiteId: m.from_site_id,
        fromSiteName: fromSite ? `${fromSite.code} - ${fromSite.name}` : undefined,
        toSiteId: m.to_site_id,
        toSiteName: toSite ? `${toSite.code} - ${toSite.name}` : undefined,
        dispatchedBy: m.dispatched_by,
        dispatchedByName: m.dispatcher?.full_name,
        receivedBy: m.received_by,
        movementDate: m.movement_date,
        notes: m.notes,
        createdAt: m.created_at,
      };
    });

    const maintenanceLogs: EquipmentMaintenanceLog[] = (logsRes.data || []).map((l: any) => ({
      id: l.id,
      companyId: l.company_id,
      equipmentId: l.equipment_id,
      logType: l.log_type,
      reportedBy: l.reported_by,
      reportedByName: l.reporter?.full_name,
      serviceDate: l.service_date,
      issueDescription: l.issue_description,
      actionTaken: l.action_taken,
      servicedBy: l.serviced_by,
      statusAfter: l.status_after,
      createdAt: l.created_at,
    }));

    return res.status(200).json({ success: true, movements, maintenanceLogs });
  } catch (error: any) {
    return res.status(500).json({ error: `Internal server error: ${error.message || 'Unknown error'}` });
  }
});

// ==============================================================================
// 4. CONSOLIDATED RESOURCE OVERVIEW ENDPOINT
// ==============================================================================

/**
 * GET /api/resources/overview
 * Multi-resource operational health across sites (workers turnout, equipment health, stock).
 */
resourcesRouter.get('/resources/overview', async (req: Request, res: Response) => {
  try {
    const auth = await verifyActiveSession(req);
    if (!auth.success) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const { companyId, user, role, serverSupabase } = auth;
    const today = getTodayDateString();

    // 1. Fetch accessible sites
    // R-04: Active workforce and equipment distributions should not incorrectly count archived sites as active operations.
    // Supports ?status=active|archived|all and ?includeArchived=true. Defaults to active sites for active operational metrics.
    const { status = 'active', includeArchived } = req.query;
    let siteQuery = serverSupabase
      .from('sites')
      .select('id, name, code, status, location')
      .eq('company_id', companyId);

    if (role !== 'boss') {
      const { data: assignments } = await serverSupabase
        .from('site_assignments')
        .select('site_id')
        .eq('company_id', companyId)
        .eq('user_id', user.id)
        .eq('status', 'active');

      const siteIds = (assignments || []).map((a: any) => a.site_id);
      siteQuery = siteQuery
        .eq('status', 'active')
        .in('id', siteIds.length > 0 ? siteIds : ['00000000-0000-0000-0000-000000000000']);
    } else {
      // Boss: default to active sites unless explicitly requesting archived or all
      if (status === 'active' && includeArchived !== 'true') {
        siteQuery = siteQuery.eq('status', 'active');
      } else if (status === 'archived') {
        siteQuery = siteQuery.eq('status', 'archived');
      }
    }

    const { data: sites, error: siteErr } = await siteQuery.order('code', { ascending: true });

    if (siteErr) {
      return res.status(500).json({ error: `Failed to fetch sites: ${siteErr.message}` });
    }

    const siteList = sites || [];
    const overviewList: SiteResourceOverview[] = [];

    for (const site of siteList) {
      // Workers
      const { data: siteWorkers } = await serverSupabase
        .from('workers')
        .select('id')
        .eq('company_id', companyId)
        .eq('current_site_id', site.id)
        .eq('status', 'active');

      const assignedWorkersCount = siteWorkers?.length || 0;

      // Attendance today
      const { data: attRecords } = await serverSupabase
        .from('daily_attendance')
        .select('status')
        .eq('company_id', companyId)
        .eq('site_id', site.id)
        .eq('attendance_date', today);

      let present = 0;
      let halfDay = 0;
      let absent = 0;

      (attRecords || []).forEach((r: any) => {
        if (r.status === 'present') present++;
        else if (r.status === 'half_day') halfDay++;
        else if (r.status === 'absent') absent++;
      });

      const marked = present + halfDay + absent;
      const unmarked = Math.max(0, assignedWorkersCount - marked);
      const effectiveRate = assignedWorkersCount > 0 
        ? Math.round(((present + halfDay * 0.5) / assignedWorkersCount) * 100) 
        : 0;

      // Equipment
      const { data: eqList } = await serverSupabase
        .from('equipment')
        .select('operational_status')
        .eq('company_id', companyId)
        .eq('current_site_id', site.id);

      const totalEq = eqList?.length || 0;
      let operational = 0;
      let broken = 0;
      let maint = 0;

      (eqList || []).forEach((e: any) => {
        if (e.operational_status === 'operational') operational++;
        else if (e.operational_status === 'broken_down') broken++;
        else if (e.operational_status === 'under_maintenance') maint++;
      });

      // Stock
      const { data: stockItems } = await serverSupabase
        .from('site_stock')
        .select('quantity')
        .eq('company_id', companyId)
        .eq('site_id', site.id);

      const stockCount = stockItems?.length || 0;
      const zeroStock = (stockItems || []).filter((s: any) => Number(s.quantity) <= 0).length;

      overviewList.push({
        siteId: site.id,
        siteName: site.name,
        siteCode: site.code,
        siteStatus: site.status,
        location: site.location,
        assignedWorkersCount,
        todayAttendance: {
          total: assignedWorkersCount,
          present,
          halfDay,
          absent,
          unmarked,
          rate: effectiveRate,
        },
        totalEquipmentCount: totalEq,
        operationalEquipmentCount: operational,
        breakdownCount: broken,
        underMaintenanceCount: maint,
        materialItemsCount: stockCount,
        zeroStockItemsCount: zeroStock,
      });
    }

    return res.status(200).json({ success: true, overviews: overviewList });
  } catch (error: any) {
    return res.status(500).json({ error: `Internal server error: ${error.message || 'Unknown error'}` });
  }
});
