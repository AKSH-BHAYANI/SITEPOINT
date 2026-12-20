/**
 * SITEPOINT — Resources Management API (Hono on Cloudflare)
 * Phase: 5C (Workforce, Daily Attendance, Equipment & Resource Governance)
 */

import { Hono } from 'hono';
import { AppEnv } from '../lib/types.ts';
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
} from '../lib/notificationService.ts';

export const resourcesRoute = new Hono<AppEnv>();

function getTodayDateString(): string {
  const d = new Date();
  return d.toISOString().split('T')[0];
}

// ==============================================================================
// 1. WORKERS ENDPOINTS
// ==============================================================================

/**
 * GET /api/resources/workers
 * Lists workers for the company.
 */
resourcesRoute.get('/resources/workers', async (c) => {
  try {
    const auth = await verifyActiveSession(c);
    if (!auth.success) {
      return c.json({ error: auth.error }, auth.status as any);
    }

    const { companyId, user, role, serverSupabase } = auth;
    const siteId = c.req.query('siteId');
    const trade = c.req.query('trade');
    const status = c.req.query('status');

    let query = serverSupabase
      .from('workers')
      .select('*')
      .eq('company_id', companyId);

    if (siteId && typeof siteId === 'string' && siteId !== 'all' && siteId.trim() !== '') {
      if (siteId === 'unassigned') {
        if (role !== 'boss') {
          return c.json({ error: 'Forbidden: Only company executives can view unassigned resource pool.' }, 403);
        }
        query = query.is('current_site_id', null);
      } else {
        const access = await verifyCallerSiteAccess(serverSupabase, companyId, user.id, role, siteId);
        if (!access.hasAccess) {
          return c.json({ error: access.error }, access.statusCode as any);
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

    if (trade && typeof trade === 'string') {
      query = query.eq('trade', trade);
    }

    if (status && typeof status === 'string') {
      query = query.eq('status', status);
    }

    const { data: workers, error } = await query.order('worker_code', { ascending: true });

    if (error) {
      return c.json({ error: `Failed to fetch workers: ${error.message}` }, 500);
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

    return c.json({ success: true, workers: formatted }, 200);
  } catch (error: any) {
    return c.json({ error: `Internal server error: ${error.message || 'Unknown error'}` }, 500);
  }
});

/**
 * POST /api/resources/workers
 * Registers a craft worker.
 */
resourcesRoute.post('/resources/workers', async (c) => {
  try {
    const auth = await verifyActiveSession(c);
    if (!auth.success) {
      return c.json({ error: auth.error }, auth.status as any);
    }

    const { companyId, user, role, serverSupabase } = auth;

    if (role === 'site_engineer') {
      return c.json({ error: 'Forbidden: Site Engineers cannot register workers.' }, 403);
    }

    const body = await c.req.json().catch(() => ({}));
    const { workerCode, fullName, trade = 'helper', phone, currentSiteId } = body;

    if (!workerCode || typeof workerCode !== 'string' || !/^[A-Z0-9_-]+$/i.test(workerCode.trim())) {
      return c.json({ error: 'Worker code is required (letters, numbers, hyphens, underscores, 2-50 chars).' }, 400);
    }

    const normalizedCode = workerCode.trim().toUpperCase();

    if (!fullName || typeof fullName !== 'string' || fullName.trim().length < 2 || fullName.trim().length > 200) {
      return c.json({ error: 'Worker full name is required (2-200 characters).' }, 400);
    }

    if (currentSiteId) {
      const access = await verifyCallerSiteAccess(serverSupabase, companyId, user.id, role, currentSiteId);
      if (!access.hasAccess) {
        return c.json({ error: access.error }, access.statusCode as any);
      }
      if (access.site?.status === 'archived') {
        return c.json({ error: 'Cannot assign a worker to an archived construction site.' }, 400);
      }
    }

    const { data: existing } = await serverSupabase
      .from('workers')
      .select('id')
      .eq('company_id', companyId)
      .eq('worker_code', normalizedCode)
      .maybeSingle();

    if (existing) {
      return c.json({ error: `Worker code '${normalizedCode}' already exists in this company. Please choose a different worker code.` }, 409);
    }

    const { data: created, error: insertError } = await serverSupabase
      .from('workers')
      .insert({
        company_id: companyId,
        worker_code: normalizedCode,
        full_name: fullName.trim(),
        trade: trade || 'helper',
        phone: phone ? phone.trim() : null,
        current_site_id: currentSiteId || null,
        status: 'active',
        created_by: user.id,
      })
      .select('*')
      .single();

    if (insertError || !created) {
      const errDetail = insertError?.message || 'Database error';
      const hint = errDetail.includes('schema cache')
        ? " Please run migration 00013_workforce_equipment_resource_management.sql in your Supabase SQL Editor to initialize workforce tables and reload PostgREST schema cache."
        : "";
      return c.json({ error: `Failed to register worker: ${errDetail}.${hint}`.trim() }, 500);
    }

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
      c
    );

    return c.json({ success: true, worker: created }, 201);
  } catch (error: any) {
    return c.json({ error: `Internal server error: ${error.message || 'Unknown error'}` }, 500);
  }
});

/**
 * PATCH /api/resources/workers/:id
 * Updates details or status of a craft worker.
 */
resourcesRoute.patch('/resources/workers/:id', async (c) => {
  try {
    const auth = await verifyActiveSession(c);
    if (!auth.success) {
      return c.json({ error: auth.error }, auth.status as any);
    }

    const { companyId, user, role, serverSupabase } = auth;
    const id = c.req.param('id');

    if (role === 'site_engineer') {
      return c.json({ error: 'Forbidden: Site Engineers cannot modify worker profiles.' }, 403);
    }

    const { data: worker } = await serverSupabase
      .from('workers')
      .select('*')
      .eq('id', id)
      .eq('company_id', companyId)
      .maybeSingle();

    if (!worker) {
      return c.json({ error: 'Worker not found.' }, 404);
    }

    if (role === 'project_manager' && worker.current_site_id) {
      const access = await verifyCallerSiteAccess(serverSupabase, companyId, user.id, role, worker.current_site_id);
      if (!access.hasAccess) {
        return c.json({ error: 'Access denied: You are not assigned to this worker\'s current site.' }, 403);
      }
    }

    const body = await c.req.json().catch(() => ({}));
    const { fullName, trade, phone, status } = body;
    const updates: Record<string, any> = {};

    if (fullName !== undefined) {
      if (typeof fullName !== 'string' || fullName.trim().length < 2) {
        return c.json({ error: 'Worker full name must have at least 2 characters.' }, 400);
      }
      updates.full_name = fullName.trim();
    }

    if (trade !== undefined) updates.trade = trade;
    if (phone !== undefined) updates.phone = phone ? phone.trim() : null;
    if (status !== undefined) {
      if (!['active', 'inactive'].includes(status)) {
        return c.json({ error: 'Status must be active or inactive.' }, 400);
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
      return c.json({ error: `Failed to update worker: ${updateError?.message || 'Database error'}` }, 500);
    }

    await writeAuditLog(
      serverSupabase,
      companyId,
      user.id,
      'WORKER_UPDATED',
      id,
      updates,
      c
    );

    return c.json({ success: true, worker: updated }, 200);
  } catch (error: any) {
    return c.json({ error: `Internal server error: ${error.message || 'Unknown error'}` }, 500);
  }
});

/**
 * POST /api/resources/workers/:id/transfer
 * Reassigns worker to another site and logs movement history.
 */
resourcesRoute.post('/resources/workers/:id/transfer', async (c) => {
  try {
    const auth = await verifyActiveSession(c);
    if (!auth.success) {
      return c.json({ error: auth.error }, auth.status as any);
    }

    const { companyId, user, role, serverSupabase } = auth;
    const id = c.req.param('id');
    const body = await c.req.json().catch(() => ({}));
    const { toSiteId, reason } = body;

    if (role === 'site_engineer') {
      return c.json({ error: 'Forbidden: Site Engineers cannot reassign workers.' }, 403);
    }

    const { data: worker } = await serverSupabase
      .from('workers')
      .select('*')
      .eq('id', id)
      .eq('company_id', companyId)
      .maybeSingle();

    if (!worker) {
      return c.json({ error: 'Worker not found.' }, 404);
    }

    if (role === 'project_manager' && worker.current_site_id) {
      const sourceAccess = await verifyCallerSiteAccess(serverSupabase, companyId, user.id, role, worker.current_site_id);
      if (!sourceAccess.hasAccess) {
        return c.json({ error: 'Access denied: You are not assigned to the worker\'s current site.' }, 403);
      }
    }

    if (toSiteId) {
      const targetAccess = await verifyCallerSiteAccess(serverSupabase, companyId, user.id, role, toSiteId);
      if (!targetAccess.hasAccess) {
        return c.json({ error: targetAccess.error }, targetAccess.statusCode as any);
      }
      if (targetAccess.site?.status === 'archived') {
        return c.json({ error: 'Cannot transfer a worker to an archived construction site.' }, 400);
      }
    }

    const fromSiteId = worker.current_site_id;

    const { data: updated, error: updateErr } = await serverSupabase
      .from('workers')
      .update({ current_site_id: toSiteId || null })
      .eq('id', id)
      .select('*')
      .single();

    if (updateErr) {
      return c.json({ error: `Failed to update worker site: ${updateErr.message}` }, 500);
    }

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
      c
    );

    return c.json({ success: true, worker: updated }, 200);
  } catch (error: any) {
    return c.json({ error: `Internal server error: ${error.message || 'Unknown error'}` }, 500);
  }
});

/**
 * GET /api/resources/workers/:id/history
 * Returns the site movement history for a worker.
 */
resourcesRoute.get('/resources/workers/:id/history', async (c) => {
  try {
    const auth = await verifyActiveSession(c);
    if (!auth.success) {
      return c.json({ error: auth.error }, auth.status as any);
    }

    const { companyId, serverSupabase } = auth;
    const id = c.req.param('id');

    const { data: rawHistory, error } = await serverSupabase
      .from('worker_site_history')
      .select('*, transferred_by_user:transferred_by(full_name)')
      .eq('company_id', companyId)
      .eq('worker_id', id)
      .order('transferred_at', { ascending: false });

    if (error) {
      return c.json({ error: `Failed to fetch history: ${error.message}` }, 500);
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

    return c.json({ success: true, history: formatted }, 200);
  } catch (error: any) {
    return c.json({ error: `Internal server error: ${error.message || 'Unknown error'}` }, 500);
  }
});

// ==============================================================================
// 2. DAILY ATTENDANCE ENDPOINTS
// ==============================================================================

/**
 * GET /api/resources/attendance
 * Retrieves site attendance for a specific date (or date range).
 */
resourcesRoute.get('/resources/attendance', async (c) => {
  try {
    const auth = await verifyActiveSession(c);
    if (!auth.success) {
      return c.json({ error: auth.error }, auth.status as any);
    }

    const { companyId, user, role, serverSupabase } = auth;
    const siteId = c.req.query('siteId');
    const date = c.req.query('date') || getTodayDateString();
    const startDate = c.req.query('startDate');
    const endDate = c.req.query('endDate');

    if (!siteId || typeof siteId !== 'string') {
      return c.json({ error: 'siteId is required.' }, 400);
    }

    const access = await verifyCallerSiteAccess(serverSupabase, companyId, user.id, role, siteId);
    if (!access.hasAccess) {
      return c.json({ error: access.error }, access.statusCode as any);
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
      return c.json({ error: `Failed to fetch attendance: ${error.message}` }, 500);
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

    return c.json({ success: true, attendance: formatted }, 200);
  } catch (error: any) {
    return c.json({ error: `Internal server error: ${error.message || 'Unknown error'}` }, 500);
  }
});

/**
 * POST /api/resources/attendance/bulk
 * Submits daily attendance for a site atomically.
 */
resourcesRoute.post('/resources/attendance/bulk', async (c) => {
  try {
    const auth = await verifyActiveSession(c);
    if (!auth.success) {
      return c.json({ error: auth.error }, auth.status as any);
    }

    const { companyId, user, role, serverSupabase } = auth;
    const body = await c.req.json().catch(() => ({}));
    const { siteId, attendanceDate = getTodayDateString(), records } = body;

    if (!siteId || typeof siteId !== 'string') {
      return c.json({ error: 'siteId is required.' }, 400);
    }

    if (!records || !Array.isArray(records) || records.length === 0) {
      return c.json({ error: 'records array with at least one entry is required.' }, 400);
    }

    const access = await verifyCallerSiteAccess(serverSupabase, companyId, user.id, role, siteId);
    if (!access.hasAccess) {
      return c.json({ error: access.error }, access.statusCode as any);
    }

    if (access.site?.status === 'archived') {
      return c.json({ error: 'Cannot record attendance on an archived construction site.' }, 400);
    }

    const validStatuses = ['present', 'absent', 'half_day'];
    const seenWorkerIds = new Set<string>();

    for (let i = 0; i < records.length; i++) {
      const item = records[i];
      if (!item || typeof item !== 'object') {
        return c.json({ error: `Record at index ${i} is invalid.` }, 400);
      }

      if (!item.workerId || typeof item.workerId !== 'string') {
        return c.json({ error: `Record at index ${i} is missing a valid workerId.` }, 400);
      }

      if (!item.status || !validStatuses.includes(item.status)) {
        return c.json({ 
          error: `Invalid status "${item.status}" for worker ${item.workerId}. Must be present, absent, or half_day.` 
        }, 400);
      }

      if (seenWorkerIds.has(item.workerId)) {
        return c.json({ 
          error: `Duplicate workerId "${item.workerId}" in attendance batch. Each worker can only be marked once per date.` 
        }, 400);
      }
      seenWorkerIds.add(item.workerId);
    }

    // Try atomic RPC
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
          return c.json({ error: rpcResult.error, code: rpcResult.code }, 400);
        }

        return c.json({
          success: true,
          count: rpcResult.count,
          records: rpcResult.records,
        }, 200);
      }
    } catch {
      // Fallback below
    }

    // Fallback: transactional execution
    const workerIdsArray = Array.from(seenWorkerIds);
    const { data: dbWorkers, error: workerErr } = await serverSupabase
      .from('workers')
      .select('id, status')
      .eq('company_id', companyId)
      .in('id', workerIdsArray);

    if (workerErr) {
      return c.json({ error: `Failed to verify workers: ${workerErr.message}` }, 500);
    }

    const validActiveWorkers = new Set(
      (dbWorkers || []).filter((w: any) => w.status === 'active').map((w: any) => w.id)
    );

    for (const wid of workerIdsArray) {
      if (!validActiveWorkers.has(wid)) {
        return c.json({ 
          error: `Worker "${wid}" is either inactive or does not belong to your company.` 
        }, 400);
      }
    }

    const stagedInserts: any[] = [];
    const stagedUpdates: { id: string; prev: any; next: any }[] = [];
    const stagedAudits: any[] = [];
    const results: any[] = [];

    const { data: existingRecords, error: fetchErr } = await serverSupabase
      .from('daily_attendance')
      .select('*')
      .eq('company_id', companyId)
      .eq('attendance_date', attendanceDate)
      .in('worker_id', workerIdsArray);

    if (fetchErr) {
      return c.json({ error: `Failed to fetch existing attendance: ${fetchErr.message}` }, 500);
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
      return c.json({ 
        error: `Atomic bulk attendance failed: ${mutationErr.message || 'Database mutation aborted'}` 
      }, 500);
    }

    await writeAuditLog(
      serverSupabase,
      companyId,
      user.id,
      'ATTENDANCE_BULK_RECORDED',
      siteId,
      { count: results.length, attendanceDate, atomic_execution: true },
      c
    );

    return c.json({ success: true, count: results.length, records: results }, 200);
  } catch (error: any) {
    return c.json({ error: `Internal server error: ${error.message || 'Unknown error'}` }, 500);
  }
});

/**
 * PATCH /api/resources/attendance/:id
 * Modifies an existing attendance entry with required reason.
 */
resourcesRoute.patch('/resources/attendance/:id', async (c) => {
  try {
    const auth = await verifyActiveSession(c);
    if (!auth.success) {
      return c.json({ error: auth.error }, auth.status as any);
    }

    const { companyId, user, role, serverSupabase } = auth;
    const id = c.req.param('id');
    const body = await c.req.json().catch(() => ({}));
    const { status, reason, notes } = body;

    if (!status || !['present', 'absent', 'half_day'].includes(status)) {
      return c.json({ error: 'Valid status (present, absent, half_day) is required.' }, 400);
    }

    if (!reason || typeof reason !== 'string' || reason.trim().length < 3) {
      return c.json({ error: 'A mandatory correction reason (minimum 3 characters) is required to modify attendance.' }, 400);
    }

    const { data: existing } = await serverSupabase
      .from('daily_attendance')
      .select('*')
      .eq('id', id)
      .eq('company_id', companyId)
      .maybeSingle();

    if (!existing) {
      return c.json({ error: 'Attendance record not found.' }, 404);
    }

    const access = await verifyCallerSiteAccess(serverSupabase, companyId, user.id, role, existing.site_id);
    if (!access.hasAccess) {
      return c.json({ error: access.error }, access.statusCode as any);
    }

    if (existing.status === status) {
      return c.json({ success: true, message: 'Status already matches.', record: existing }, 200);
    }

    const previousStatus = existing.status;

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
      return c.json({ error: `Failed to update attendance: ${updateErr.message}` }, 500);
    }

    await writeAuditLog(
      serverSupabase,
      companyId,
      user.id,
      'ATTENDANCE_CORRECTED',
      id,
      { previousStatus, newStatus: status, reason: reason.trim() },
      c
    );

    return c.json({ success: true, record: updated }, 200);
  } catch (error: any) {
    return c.json({ error: `Internal server error: ${error.message || 'Unknown error'}` }, 500);
  }
});

/**
 * GET /api/resources/attendance/summary
 * Returns headcount and attendance percentages for a site.
 */
resourcesRoute.get('/resources/attendance/summary', async (c) => {
  try {
    const auth = await verifyActiveSession(c);
    if (!auth.success) {
      return c.json({ error: auth.error }, auth.status as any);
    }

    const { companyId, user, role, serverSupabase } = auth;
    const siteId = c.req.query('siteId');
    const date = c.req.query('date') || getTodayDateString();

    if (!siteId || typeof siteId !== 'string') {
      return c.json({ error: 'siteId is required.' }, 400);
    }

    const access = await verifyCallerSiteAccess(serverSupabase, companyId, user.id, role, siteId);
    if (!access.hasAccess) {
      return c.json({ error: access.error }, access.statusCode as any);
    }

    const { count: totalWorkers } = await serverSupabase
      .from('workers')
      .select('*', { count: 'exact', head: true })
      .eq('company_id', companyId)
      .eq('current_site_id', siteId)
      .eq('status', 'active');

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

    return c.json({ success: true, summary }, 200);
  } catch (error: any) {
    return c.json({ error: `Internal server error: ${error.message || 'Unknown error'}` }, 500);
  }
});

/**
 * GET /api/resources/attendance/:id/audit
 * Returns audit trail for an attendance entry.
 */
resourcesRoute.get('/resources/attendance/:id/audit', async (c) => {
  try {
    const auth = await verifyActiveSession(c);
    if (!auth.success) {
      return c.json({ error: auth.error }, auth.status as any);
    }

    const { companyId, serverSupabase } = auth;
    const id = c.req.param('id');

    const { data: logs, error } = await serverSupabase
      .from('attendance_audit_log')
      .select('*, changed_by_user:changed_by(full_name)')
      .eq('company_id', companyId)
      .eq('attendance_id', id)
      .order('created_at', { ascending: false });

    if (error) {
      return c.json({ error: `Failed to fetch audit log: ${error.message}` }, 500);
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

    return c.json({ success: true, auditLogs: formatted }, 200);
  } catch (error: any) {
    return c.json({ error: `Internal server error: ${error.message || 'Unknown error'}` }, 500);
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
resourcesRoute.get('/resources/equipment/movements', async (c) => {
  try {
    const auth = await verifyActiveSession(c);
    if (!auth.success) {
      return c.json({ error: auth.error }, auth.status as any);
    }

    const { companyId, user, role, serverSupabase } = auth;
    const siteId = c.req.query('siteId');
    const equipmentId = c.req.query('equipmentId');

    if (equipmentId && !UUID_REGEX.test(equipmentId.trim())) {
      return c.json({ error: 'Invalid equipmentId format.' }, 400);
    }

    let query = serverSupabase
      .from('equipment_movements')
      .select('*')
      .eq('company_id', companyId);

    if (equipmentId && equipmentId.trim() !== '') {
      query = query.eq('equipment_id', equipmentId.trim());
    }

    if (siteId && typeof siteId === 'string' && siteId !== 'all' && siteId.trim() !== '') {
      const trimmedSiteId = siteId.trim();
      if (trimmedSiteId === 'unassigned') {
        if (role !== 'boss') {
          return c.json({ error: 'Forbidden: Only company executives can view unassigned equipment movements.' }, 403);
        }
        query = query.or('from_site_id.is.null,to_site_id.is.null');
      } else {
        if (!UUID_REGEX.test(trimmedSiteId)) {
          return c.json({ error: 'Invalid siteId format.' }, 400);
        }
        const access = await verifyCallerSiteAccess(serverSupabase, companyId, user.id, role, trimmedSiteId);
        if (!access.hasAccess) {
          return c.json({ error: access.error }, access.statusCode as any);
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
        return c.json({ success: true, movements: [] }, 200);
      }
      const inList = assignedSiteIds.join(',');
      query = query.or(`from_site_id.in.(${inList}),to_site_id.in.(${inList})`);
    }

    const { data: rawMovements, error } = await query
      .order('created_at', { ascending: false })
      .limit(500);

    if (error) {
      return c.json({ error: `Failed to fetch equipment movements: ${error.message}` }, 500);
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

    return c.json({ success: true, movements }, 200);
  } catch (error: any) {
    return c.json({ error: `Internal server error: ${error.message || 'Unknown error'}` }, 500);
  }
});

/**
 * GET /api/resources/equipment/maintenance
 * Lists equipment maintenance and breakdown history scoped by company and site access.
 */
resourcesRoute.get('/resources/equipment/maintenance', async (c) => {
  try {
    const auth = await verifyActiveSession(c);
    if (!auth.success) {
      return c.json({ error: auth.error }, auth.status as any);
    }

    const { companyId, user, role, serverSupabase } = auth;
    const siteId = c.req.query('siteId');
    const equipmentId = c.req.query('equipmentId');
    const logType = c.req.query('logType');

    if (equipmentId && !UUID_REGEX.test(equipmentId.trim())) {
      return c.json({ error: 'Invalid equipmentId format.' }, 400);
    }

    if (logType && !['ROUTINE_SERVICE', 'BREAKDOWN_REPAIR', 'INSPECTION'].includes(logType)) {
      return c.json({ error: 'Invalid logType filter.' }, 400);
    }

    let eqQuery = serverSupabase
      .from('equipment')
      .select('id, asset_code, name, current_site_id')
      .eq('company_id', companyId);

    if (equipmentId && equipmentId.trim() !== '') {
      eqQuery = eqQuery.eq('id', equipmentId.trim());
    }

    if (siteId && typeof siteId === 'string' && siteId !== 'all' && siteId.trim() !== '') {
      const trimmedSiteId = siteId.trim();
      if (trimmedSiteId === 'unassigned') {
        if (role !== 'boss') {
          return c.json({ error: 'Forbidden: Only company executives can view unassigned equipment maintenance.' }, 403);
        }
        eqQuery = eqQuery.is('current_site_id', null);
      } else {
        if (!UUID_REGEX.test(trimmedSiteId)) {
          return c.json({ error: 'Invalid siteId format.' }, 400);
        }
        const access = await verifyCallerSiteAccess(serverSupabase, companyId, user.id, role, trimmedSiteId);
        if (!access.hasAccess) {
          return c.json({ error: access.error }, access.statusCode as any);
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
        return c.json({ success: true, maintenanceLogs: [] }, 200);
      }
      eqQuery = eqQuery.in('current_site_id', assignedSiteIds);
    }

    const { data: equipmentRows, error: eqError } = await eqQuery;
    if (eqError) {
      return c.json({ error: `Failed to fetch equipment scope: ${eqError.message}` }, 500);
    }

    const scopedEquipment = equipmentRows || [];
    if (scopedEquipment.length === 0) {
      return c.json({ success: true, maintenanceLogs: [] }, 200);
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

    if (logType) {
      logsQuery = logsQuery.eq('log_type', logType);
    }

    const { data: rawLogs, error: logsError } = await logsQuery
      .order('created_at', { ascending: false })
      .limit(500);

    if (logsError) {
      return c.json({ error: `Failed to fetch maintenance history: ${logsError.message}` }, 500);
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

    return c.json({ success: true, maintenanceLogs }, 200);
  } catch (error: any) {
    return c.json({ error: `Internal server error: ${error.message || 'Unknown error'}` }, 500);
  }
});

/**
 * GET /api/resources/equipment
 * Lists equipment for the company.
 */
resourcesRoute.get('/resources/equipment', async (c) => {
  try {
    const auth = await verifyActiveSession(c);
    if (!auth.success) {
      return c.json({ error: auth.error }, auth.status as any);
    }

    const { companyId, user, role, serverSupabase } = auth;
    const siteId = c.req.query('siteId');
    const category = c.req.query('category');
    const status = c.req.query('status');
    const ownership = c.req.query('ownership');

    let query = serverSupabase
      .from('equipment')
      .select('*')
      .eq('company_id', companyId);

    if (siteId && typeof siteId === 'string' && siteId !== 'all' && siteId.trim() !== '') {
      if (siteId === 'unassigned') {
        if (role !== 'boss') {
          return c.json({ error: 'Forbidden: Only company executives can view unassigned equipment pool.' }, 403);
        }
        query = query.is('current_site_id', null);
      } else {
        const access = await verifyCallerSiteAccess(serverSupabase, companyId, user.id, role, siteId);
        if (!access.hasAccess) {
          return c.json({ error: access.error }, access.statusCode as any);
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
      return c.json({ error: `Failed to fetch equipment: ${error.message}` }, 500);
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

    return c.json({ success: true, equipment: formatted }, 200);
  } catch (error: any) {
    return c.json({ error: `Internal server error: ${error.message || 'Unknown error'}` }, 500);
  }
});

/**
 * POST /api/resources/equipment
 * Registers an equipment asset.
 */
resourcesRoute.post('/resources/equipment', async (c) => {
  try {
    const auth = await verifyActiveSession(c);
    if (!auth.success) {
      return c.json({ error: auth.error }, auth.status as any);
    }

    const { companyId, user, role, serverSupabase } = auth;

    if (role === 'site_engineer') {
      return c.json({ error: 'Forbidden: Site Engineers cannot register equipment.' }, 403);
    }

    const body = await c.req.json().catch(() => ({}));
    const { 
      assetCode, 
      name, 
      category, 
      serialNumber, 
      ownershipType = 'owned', 
      currentSiteId, 
      nextMaintenanceDue, 
      notes 
    } = body;

    if (!assetCode || typeof assetCode !== 'string' || !/^[A-Z0-9_-]+$/i.test(assetCode.trim())) {
      return c.json({ error: 'Asset code is required (alphanumeric, hyphens, underscores, 2-50 chars).' }, 400);
    }

    const normalizedCode = assetCode.trim().toUpperCase();

    if (!name || typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 200) {
      return c.json({ error: 'Equipment name is required (2-200 characters).' }, 400);
    }

    if (!category || typeof category !== 'string' || category.trim().length < 2) {
      return c.json({ error: 'Equipment category is required.' }, 400);
    }

    if (currentSiteId) {
      const access = await verifyCallerSiteAccess(serverSupabase, companyId, user.id, role, currentSiteId);
      if (!access.hasAccess) {
        return c.json({ error: access.error }, access.statusCode as any);
      }
      if (access.site?.status === 'archived') {
        return c.json({ error: 'Cannot assign equipment to an archived site.' }, 400);
      }
    }

    const { data: existing } = await serverSupabase
      .from('equipment')
      .select('id')
      .eq('company_id', companyId)
      .eq('asset_code', normalizedCode)
      .maybeSingle();

    if (existing) {
      return c.json({ error: `Equipment with asset code '${normalizedCode}' already exists.` }, 409);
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
      return c.json({ error: `Failed to create equipment: ${insertError?.message || 'Database error'}` }, 500);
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
      c
    );

    return c.json({ success: true, equipment: created }, 201);
  } catch (error: any) {
    return c.json({ error: `Internal server error: ${error.message || 'Unknown error'}` }, 500);
  }
});

/**
 * PATCH /api/resources/equipment/:id
 * Updates details of an equipment asset.
 */
resourcesRoute.patch('/resources/equipment/:id', async (c) => {
  try {
    const auth = await verifyActiveSession(c);
    if (!auth.success) {
      return c.json({ error: auth.error }, auth.status as any);
    }

    const { companyId, user, role, serverSupabase } = auth;
    const id = c.req.param('id');

    if (role === 'site_engineer') {
      return c.json({ error: 'Forbidden: Site Engineers cannot edit equipment assets.' }, 403);
    }

    const { data: equipment } = await serverSupabase
      .from('equipment')
      .select('*')
      .eq('id', id)
      .eq('company_id', companyId)
      .maybeSingle();

    if (!equipment) {
      return c.json({ error: 'Equipment not found.' }, 404);
    }

    const body = await c.req.json().catch(() => ({}));
    const { name, category, serialNumber, ownershipType, operationalStatus, nextMaintenanceDue, notes } = body;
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
      return c.json({ error: `Failed to update equipment: ${updateErr.message}` }, 500);
    }

    await writeAuditLog(
      serverSupabase,
      companyId,
      user.id,
      'EQUIPMENT_UPDATED',
      id,
      updates,
      c
    );

    return c.json({ success: true, equipment: updated }, 200);
  } catch (error: any) {
    return c.json({ error: `Internal server error: ${error.message || 'Unknown error'}` }, 500);
  }
});

/**
 * POST /api/resources/equipment/:id/movement
 * Transfers equipment to another site.
 */
resourcesRoute.post('/resources/equipment/:id/movement', async (c) => {
  try {
    const auth = await verifyActiveSession(c);
    if (!auth.success) {
      return c.json({ error: auth.error }, auth.status as any);
    }

    const { companyId, user, role, serverSupabase } = auth;
    const id = c.req.param('id');
    const body = await c.req.json().catch(() => ({}));
    const { toSiteId, notes } = body;

    if (role === 'site_engineer') {
      return c.json({ error: 'Forbidden: Site Engineers cannot transfer equipment.' }, 403);
    }

    const { data: equipment } = await serverSupabase
      .from('equipment')
      .select('*')
      .eq('id', id)
      .eq('company_id', companyId)
      .maybeSingle();

    if (!equipment) {
      return c.json({ error: 'Equipment not found.' }, 404);
    }

    if (toSiteId) {
      const access = await verifyCallerSiteAccess(serverSupabase, companyId, user.id, role, toSiteId);
      if (!access.hasAccess) {
        return c.json({ error: access.error }, access.statusCode as any);
      }
      if (access.site?.status === 'archived') {
        return c.json({ error: 'Cannot transfer equipment to an archived site.' }, 400);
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
      return c.json({ error: `Failed to move equipment: ${updateErr.message}` }, 500);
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
      c
    );

    return c.json({ success: true, equipment: updated }, 200);
  } catch (error: any) {
    return c.json({ error: `Internal server error: ${error.message || 'Unknown error'}` }, 500);
  }
});

/**
 * POST /api/resources/equipment/:id/maintenance
 * Records a breakdown report or maintenance servicing log.
 */
resourcesRoute.post('/resources/equipment/:id/maintenance', async (c) => {
  try {
    const auth = await verifyActiveSession(c);
    if (!auth.success) {
      return c.json({ error: auth.error }, auth.status as any);
    }

    const { companyId, user, role, serverSupabase } = auth;
    const id = c.req.param('id');
    const body = await c.req.json().catch(() => ({}));
    const { logType = 'BREAKDOWN_REPAIR', serviceDate = getTodayDateString(), issueDescription, actionTaken, servicedBy, statusAfter } = body;

    const { data: equipment } = await serverSupabase
      .from('equipment')
      .select('*')
      .eq('id', id)
      .eq('company_id', companyId)
      .maybeSingle();

    if (!equipment) {
      return c.json({ error: 'Equipment not found.' }, 404);
    }

    if (role === 'site_engineer' && equipment.current_site_id) {
      const access = await verifyCallerSiteAccess(serverSupabase, companyId, user.id, role, equipment.current_site_id);
      if (!access.hasAccess) {
        return c.json({ error: 'Forbidden: You are not assigned to this equipment\'s site.' }, 403);
      }
    }

    const newStatus = statusAfter || (logType === 'BREAKDOWN_REPAIR' ? 'broken_down' : 'operational');

    await serverSupabase
      .from('equipment')
      .update({ operational_status: newStatus })
      .eq('id', id);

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
      return c.json({ error: `Failed to record maintenance: ${logErr.message}` }, 500);
    }

    await writeAuditLog(
      serverSupabase,
      companyId,
      user.id,
      'EQUIPMENT_MAINTENANCE_LOGGED',
      id,
      { logType, statusAfter: newStatus, issueDescription },
      c
    );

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
      }).catch(console.warn);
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
      }).catch(console.warn);
    }

    return c.json({ success: true, log: logEntry, operationalStatus: newStatus }, 201);
  } catch (error: any) {
    return c.json({ error: `Internal server error: ${error.message || 'Unknown error'}` }, 500);
  }
});

/**
 * GET /api/resources/equipment/:id/logs
 * Returns movement history and maintenance logs.
 */
resourcesRoute.get('/resources/equipment/:id/logs', async (c) => {
  try {
    const auth = await verifyActiveSession(c);
    if (!auth.success) {
      return c.json({ error: auth.error }, auth.status as any);
    }

    const { companyId, serverSupabase } = auth;
    const id = c.req.param('id');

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
      return c.json({ error: `Failed to fetch equipment movements: ${movementsRes.error.message}` }, 500);
    }
    if (logsRes.error) {
      return c.json({ error: `Failed to fetch maintenance logs: ${logsRes.error.message}` }, 500);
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

    return c.json({ success: true, movements, maintenanceLogs }, 200);
  } catch (error: any) {
    return c.json({ error: `Internal server error: ${error.message || 'Unknown error'}` }, 500);
  }
});

// ==============================================================================
// 4. CONSOLIDATED RESOURCE OVERVIEW ENDPOINT
// ==============================================================================

/**
 * GET /api/resources/overview
 * Multi-resource operational health across sites.
 */
resourcesRoute.get('/resources/overview', async (c) => {
  try {
    const auth = await verifyActiveSession(c);
    if (!auth.success) {
      return c.json({ error: auth.error }, auth.status as any);
    }

    const { companyId, user, role, serverSupabase } = auth;
    const today = getTodayDateString();

    const status = c.req.query('status') || 'active';
    const includeArchived = c.req.query('includeArchived');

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
      if (status === 'active' && includeArchived !== 'true') {
        siteQuery = siteQuery.eq('status', 'active');
      } else if (status === 'archived') {
        siteQuery = siteQuery.eq('status', 'archived');
      }
    }

    const { data: sites, error: siteErr } = await siteQuery.order('code', { ascending: true });

    if (siteErr) {
      return c.json({ error: `Failed to fetch sites: ${siteErr.message}` }, 500);
    }

    const siteList = sites || [];
    const overviewList: SiteResourceOverview[] = [];

    for (const site of siteList) {
      const { data: siteWorkers } = await serverSupabase
        .from('workers')
        .select('id')
        .eq('company_id', companyId)
        .eq('current_site_id', site.id)
        .eq('status', 'active');

      const assignedWorkersCount = siteWorkers?.length || 0;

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

    return c.json({ success: true, overviews: overviewList }, 200);
  } catch (error: any) {
    return c.json({ error: `Internal server error: ${error.message || 'Unknown error'}` }, 500);
  }
});
