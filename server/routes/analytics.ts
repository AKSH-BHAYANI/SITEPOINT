/**
 * SITEPOINT 2.0 — Site & Company Analytics API
 * Phase: Site-Wise Analytics & Performance Intelligence
 * 
 * Secure, role-aware business intelligence aggregation endpoints.
 * Operates on real Supabase database records with strict tenant isolation
 * and fail-closed RBAC access control.
 */

import { Router, Request, Response } from 'express';
import { verifyActiveSession, verifyCallerSiteAccess, UserRole } from '../lib/auth-middleware.ts';

export const analyticsRouter = Router();

type AnalyticsPeriodKey = '7d' | '30d' | '90d' | 'this_month' | 'prev_month' | 'custom';

function resolveDateRange(period?: string, startDateParam?: string, endDateParam?: string): {
  key: AnalyticsPeriodKey;
  label: string;
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
  startIso: string;
  endIso: string;
} {
  const now = new Date();
  let startDate = new Date(now);
  let endDate = new Date(now);
  let key: AnalyticsPeriodKey = (period as AnalyticsPeriodKey) || '30d';
  let label = 'Last 30 Days';

  if (key === '7d') {
    startDate.setDate(now.getDate() - 6);
    label = 'Last 7 Days';
  } else if (key === '30d') {
    startDate.setDate(now.getDate() - 29);
    label = 'Last 30 Days';
  } else if (key === '90d') {
    startDate.setDate(now.getDate() - 89);
    label = 'Last 90 Days';
  } else if (key === 'this_month') {
    startDate = new Date(now.getFullYear(), now.getMonth(), 1);
    label = 'This Month';
  } else if (key === 'prev_month') {
    startDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    endDate = new Date(now.getFullYear(), now.getMonth(), 0);
    label = 'Previous Month';
  } else if (key === 'custom' && startDateParam && endDateParam) {
    startDate = new Date(startDateParam);
    endDate = new Date(endDateParam);
    label = `${startDateParam} to ${endDateParam}`;
  } else {
    key = '30d';
    startDate.setDate(now.getDate() - 29);
    label = 'Last 30 Days';
  }

  const fmt = (d: Date) => d.toISOString().split('T')[0];
  const startStr = fmt(startDate);
  const endStr = fmt(endDate);

  return {
    key,
    label,
    startDate: startStr,
    endDate: endStr,
    startIso: `${startStr}T00:00:00.000Z`,
    endIso: `${endStr}T23:59:59.999Z`,
  };
}

/**
 * GET /api/analytics/site/:siteId
 * Dedicated site analytics across Progress, Materials, Workforce, Equipment,
 * Daily Activity, and Open Issues/Alerts.
 */
analyticsRouter.get('/analytics/site/:siteId', async (req: Request, res: Response): Promise<void> => {
  const sessionResult = await verifyActiveSession(req);
  if (!sessionResult.success) {
    res.status(sessionResult.status).json({ error: sessionResult.error });
    return;
  }

  const { siteId } = req.params;
  const { user, companyId, role, serverSupabase } = sessionResult;

  if (!siteId) {
    res.status(400).json({ error: 'siteId parameter is required.' });
    return;
  }

  // 1. Authorize caller's access to this site
  const siteAccess = await verifyCallerSiteAccess(serverSupabase, companyId, user.id, role, siteId);
  if (!siteAccess.hasAccess || !siteAccess.site) {
    res.status(siteAccess.statusCode).json({ error: siteAccess.error || 'Access denied.' });
    return;
  }

  const site = siteAccess.site;
  const { key, label, startDate, endDate, startIso, endIso } = resolveDateRange(
    req.query.period as string,
    req.query.startDate as string,
    req.query.endDate as string
  );

  const todayStr = new Date().toISOString().split('T')[0];

  try {
    // 2. Parallel queries for all site operations
    const [
      tasksRes,
      historyRes,
      stockRes,
      materialItemsRes,
      transactionsRes,
      requestsRes,
      transfersRes,
      workersRes,
      attendanceRes,
      equipmentRes,
      maintenanceRes,
      movementsRes,
      sitesMapRes,
    ] = await Promise.all([
      // Tasks
      serverSupabase
        .from('tasks')
        .select('id, title, status, priority, due_date, completed_at, created_at')
        .eq('company_id', companyId)
        .eq('site_id', siteId),

      // Task Status History
      serverSupabase
        .from('task_status_history')
        .select('id, task_id, old_status, new_status, changed_at, evidence_path')
        .eq('company_id', companyId)
        .eq('site_id', siteId)
        .gte('changed_at', startIso)
        .lte('changed_at', endIso)
        .order('changed_at', { ascending: true }),

      // Site Stock
      serverSupabase
        .from('site_stock')
        .select('id, material_id, current_stock, reorder_threshold')
        .eq('company_id', companyId)
        .eq('site_id', siteId),

      // Company Materials
      serverSupabase
        .from('material_items')
        .select('id, name, unit, category, minimum_alert_level')
        .eq('company_id', companyId),

      // Stock Transactions in period
      serverSupabase
        .from('stock_transactions')
        .select('id, material_id, transaction_type, quantity, created_at')
        .eq('company_id', companyId)
        .eq('site_id', siteId)
        .gte('created_at', startIso)
        .lte('created_at', endIso)
        .order('created_at', { ascending: true }),

      // Material Requests
      serverSupabase
        .from('material_requests')
        .select('id, request_number, status, priority, created_at')
        .eq('company_id', companyId)
        .eq('site_id', siteId)
        .gte('created_at', startIso)
        .lte('created_at', endIso),

      // Material Transfers (both inbound and outbound)
      serverSupabase
        .from('material_transfers')
        .select('id, transfer_number, source_site_id, destination_site_id, status, created_at')
        .eq('company_id', companyId)
        .or(`source_site_id.eq.${siteId},destination_site_id.eq.${siteId}`)
        .gte('created_at', startIso)
        .lte('created_at', endIso)
        .order('created_at', { ascending: false }),

      // Workers assigned to site
      serverSupabase
        .from('workers')
        .select('id, first_name, last_name, trade, status')
        .eq('company_id', companyId)
        .eq('current_site_id', siteId),

      // Daily Attendance in period
      serverSupabase
        .from('daily_attendance')
        .select('id, worker_id, attendance_date, status')
        .eq('company_id', companyId)
        .eq('site_id', siteId)
        .gte('attendance_date', startDate)
        .lte('attendance_date', endDate)
        .order('attendance_date', { ascending: true }),

      // Equipment assigned to site
      serverSupabase
        .from('equipment')
        .select('id, name, code, category, status, serial_number')
        .eq('company_id', companyId)
        .eq('current_site_id', siteId),

      // Equipment Maintenance in period
      serverSupabase
        .from('equipment_maintenance_logs')
        .select('id, equipment_id, maintenance_type, performed_at, description, cost')
        .eq('company_id', companyId)
        .eq('site_id', siteId)
        .gte('performed_at', startIso)
        .lte('performed_at', endIso)
        .order('performed_at', { ascending: false }),

      // Equipment Movements in period
      serverSupabase
        .from('equipment_movements')
        .select('id, equipment_id, from_site_id, to_site_id, movement_date, notes')
        .eq('company_id', companyId)
        .or(`from_site_id.eq.${siteId},to_site_id.eq.${siteId}`)
        .gte('movement_date', startIso)
        .lte('movement_date', endIso)
        .order('movement_date', { ascending: false }),

      // Sites lookup for transfer/movement names
      serverSupabase
        .from('sites')
        .select('id, name, code')
        .eq('company_id', companyId),
    ]);

    const siteLookup = new Map<string, string>();
    (sitesMapRes.data || []).forEach((s: any) => siteLookup.set(s.id, s.name));

    // -------------------------------------------------------------
    // A. Task & Progress Calculations
    // -------------------------------------------------------------
    const tasks = tasksRes.data || [];
    const totalTasks = tasks.length;
    let doneTasks = 0;
    let todoTasks = 0;
    let inProgressTasks = 0;
    let blockedTasks = 0;
    let overdueTasks = 0;
    const overdueByPriority = { high: 0, medium: 0, low: 0 };
    const blockedTaskList: any[] = [];
    const overdueTaskList: any[] = [];

    tasks.forEach((t: any) => {
      if (t.status === 'DONE') doneTasks++;
      else if (t.status === 'IN_PROGRESS') inProgressTasks++;
      else if (t.status === 'BLOCKED') {
        blockedTasks++;
        blockedTaskList.push(t);
      } else todoTasks++;

      const isOverdue = t.due_date && t.due_date < todayStr && t.status !== 'DONE';
      if (isOverdue) {
        overdueTasks++;
        overdueTaskList.push(t);
        const p = (t.priority || 'MEDIUM').toLowerCase();
        if (p === 'high') overdueByPriority.high++;
        else if (p === 'low') overdueByPriority.low++;
        else overdueByPriority.medium++;
      }
    });

    const pendingTasks = totalTasks - doneTasks;
    const overallProgressPct = totalTasks > 0 ? Math.round((doneTasks / totalTasks) * 1000) / 10 : 0;

    // Daily completion trend from task_status_history
    const history = historyRes.data || [];
    const dateMap = new Map<string, { completed: number; created: number }>();

    // Initialize all dates in range for continuous visualization
    const curr = new Date(startDate);
    const endD = new Date(endDate);
    while (curr <= endD) {
      const dStr = curr.toISOString().split('T')[0];
      dateMap.set(dStr, { completed: 0, created: 0 });
      curr.setDate(curr.getDate() + 1);
    }

    history.forEach((h: any) => {
      if (h.new_status === 'DONE') {
        const dStr = h.changed_at ? h.changed_at.split('T')[0] : '';
        if (dateMap.has(dStr)) {
          dateMap.get(dStr)!.completed++;
        }
      }
    });

    tasks.forEach((t: any) => {
      const dStr = t.created_at ? t.created_at.split('T')[0] : '';
      if (dateMap.has(dStr)) {
        dateMap.get(dStr)!.created++;
      }
    });

    let runningDone = 0;
    const dailyCompletionTrend: any[] = [];
    Array.from(dateMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .forEach(([date, counts]) => {
        runningDone += counts.completed;
        const dObj = new Date(date);
        const label = dObj.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
        dailyCompletionTrend.push({
          date,
          label,
          completed: counts.completed,
          cumulativeDone: runningDone,
          created: counts.created,
        });
      });

    // Weekly progress aggregate
    const weeklyMap = new Map<string, number>();
    dailyCompletionTrend.forEach((pt) => {
      const d = new Date(pt.date);
      const weekNumber = Math.ceil(d.getDate() / 7);
      const key = `${d.toLocaleDateString('en-US', { month: 'short' })} W${weekNumber}`;
      weeklyMap.set(key, (weeklyMap.get(key) || 0) + pt.completed);
    });

    const weeklyProgress = Array.from(weeklyMap.entries()).map(([weekLabel, completed]) => ({
      weekLabel,
      completed,
    }));

    // -------------------------------------------------------------
    // B. Material & Inventory Calculations
    // -------------------------------------------------------------
    const materialItems = materialItemsRes.data || [];
    const materialMap = new Map<string, any>();
    materialItems.forEach((m: any) => materialMap.set(m.id, m));

    const stock = stockRes.data || [];
    const lowStockItems: any[] = [];
    const stockMap = new Map<string, any>();

    stock.forEach((s: any) => {
      const mat = materialMap.get(s.material_id);
      const currentStock = Number(s.current_stock) || 0;
      const threshold = s.reorder_threshold ?? mat?.minimum_alert_level ?? 0;
      stockMap.set(s.material_id, { ...s, current_stock: currentStock, threshold });

      if (currentStock <= threshold && mat) {
        lowStockItems.push({
          id: s.material_id,
          name: mat.name,
          unit: mat.unit,
          currentStock,
          threshold,
          deficit: Math.max(0, threshold - currentStock),
        });
      }
    });

    const transactions = transactionsRes.data || [];
    const txByMaterial = new Map<string, { received: number; consumed: number }>();
    const timelineByDate = new Map<string, Record<string, number>>();

    transactions.forEach((tx: any) => {
      const mId = tx.material_id;
      const q = Number(tx.quantity) || 0;
      const type = tx.transaction_type;
      const dStr = tx.created_at ? tx.created_at.split('T')[0] : '';

      if (!txByMaterial.has(mId)) {
        txByMaterial.set(mId, { received: 0, consumed: 0 });
      }
      const entry = txByMaterial.get(mId)!;
      if (type === 'received' || type === 'transfer_in') {
        entry.received += q;
      } else if (type === 'consumed') {
        entry.consumed += q;

        if (dStr) {
          if (!timelineByDate.has(dStr)) {
            timelineByDate.set(dStr, { totalTransactions: 0 });
          }
          const dayEntry = timelineByDate.get(dStr)!;
          dayEntry.totalTransactions = (dayEntry.totalTransactions || 0) + 1;
          const mat = materialMap.get(mId);
          const matName = mat ? `${mat.name} (${mat.unit})` : mId;
          dayEntry[matName] = (dayEntry[matName] || 0) + q;
        }
      }
    });

    const materialPerformance: any[] = [];
    materialItems.forEach((m: any) => {
      const st = stockMap.get(m.id);
      const tx = txByMaterial.get(m.id) || { received: 0, consumed: 0 };
      if (st || tx.received > 0 || tx.consumed > 0) {
        materialPerformance.push({
          id: m.id,
          name: m.name,
          unit: m.unit,
          currentStock: st ? st.current_stock : 0,
          received: Math.round(tx.received * 100) / 100,
          consumed: Math.round(tx.consumed * 100) / 100,
          reorderThreshold: st ? st.threshold : m.minimum_alert_level || null,
        });
      }
    });

    // Daily consumption timeline
    const dailyConsumptionTimeline: any[] = [];
    Array.from(dateMap.keys())
      .sort()
      .forEach((date) => {
        const dObj = new Date(date);
        const label = dObj.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
        const dayData = timelineByDate.get(date) || { totalTransactions: 0 };
        dailyConsumptionTimeline.push({
          date,
          label,
          ...dayData,
        });
      });

    // Requests summary
    const requests = requestsRes.data || [];
    const requestsSummary = {
      total: requests.length,
      pending: 0,
      approved: 0,
      fulfilled: 0,
      rejected: 0,
    };
    const pendingRequestList: any[] = [];
    requests.forEach((r: any) => {
      const s = (r.status || '').toLowerCase();
      if (s === 'pending') {
        requestsSummary.pending++;
        pendingRequestList.push(r);
      } else if (s === 'approved') requestsSummary.approved++;
      else if (s === 'fulfilled') requestsSummary.fulfilled++;
      else if (s === 'rejected') requestsSummary.rejected++;
    });

    // Transfers
    const transfers = transfersRes.data || [];
    const recentTransfers = transfers.slice(0, 10).map((tr: any) => {
      const isInbound = tr.destination_site_id === siteId;
      const otherId = isInbound ? tr.source_site_id : tr.destination_site_id;
      return {
        id: tr.id,
        transferNumber: tr.transfer_number || tr.id.substring(0, 8),
        direction: (isInbound ? 'inbound' : 'outbound') as 'inbound' | 'outbound',
        otherSiteName: siteLookup.get(otherId) || 'External Site',
        status: tr.status,
        date: tr.created_at ? tr.created_at.split('T')[0] : '',
        itemsCount: 0,
      };
    });

    // -------------------------------------------------------------
    // C. Workforce & Attendance Calculations
    // -------------------------------------------------------------
    const workers = workersRes.data || [];
    const totalRegisteredWorkers = workers.length;
    const activeAssignedWorkers = workers.filter((w: any) => w.status === 'active').length;

    // Trade distribution
    const tradeCounts = new Map<string, number>();
    workers.forEach((w: any) => {
      const tr = w.trade || 'General Construction';
      tradeCounts.set(tr, (tradeCounts.get(tr) || 0) + 1);
    });

    const tradeDistribution = Array.from(tradeCounts.entries()).map(([trade, count]) => ({
      trade,
      count,
      percentage: totalRegisteredWorkers > 0 ? Math.round((count / totalRegisteredWorkers) * 1000) / 10 : 0,
    }));

    // Attendance by date
    const attendance = attendanceRes.data || [];
    const attendanceByDate = new Map<string, { present: number; halfDay: number; absent: number; total: number }>();

    attendance.forEach((att: any) => {
      const d = att.attendance_date;
      if (!attendanceByDate.has(d)) {
        attendanceByDate.set(d, { present: 0, halfDay: 0, absent: 0, total: 0 });
      }
      const dayRec = attendanceByDate.get(d)!;
      dayRec.total++;
      if (att.status === 'present') dayRec.present++;
      else if (att.status === 'half_day') dayRec.halfDay++;
      else dayRec.absent++;
    });

    let cumulativePresent = 0;
    let cumulativePossible = 0;
    const attendanceTrends: any[] = [];

    Array.from(dateMap.keys())
      .sort()
      .forEach((date) => {
        const dObj = new Date(date);
        const label = dObj.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
        const rec = attendanceByDate.get(date) || { present: 0, halfDay: 0, absent: 0, total: 0 };
        const effectivePresent = rec.present + 0.5 * rec.halfDay;
        const rate = rec.total > 0 ? Math.round((effectivePresent / rec.total) * 1000) / 10 : 0;

        if (rec.total > 0) {
          cumulativePresent += effectivePresent;
          cumulativePossible += rec.total;
        }

        attendanceTrends.push({
          date,
          label,
          present: rec.present,
          halfDay: rec.halfDay,
          absent: rec.absent,
          totalLogged: rec.total,
          ratePct: rate,
        });
      });

    const averageAttendanceRatePct =
      cumulativePossible > 0 ? Math.round((cumulativePresent / cumulativePossible) * 1000) / 10 : 0;

    const todayAtt = attendanceByDate.get(todayStr);
    const todayAttendanceRatePct = todayAtt && todayAtt.total > 0
      ? Math.round(((todayAtt.present + 0.5 * todayAtt.halfDay) / todayAtt.total) * 1000) / 10
      : averageAttendanceRatePct;

    // -------------------------------------------------------------
    // D. Equipment Calculations
    // -------------------------------------------------------------
    const equipment = equipmentRes.data || [];
    const totalEquipment = equipment.length;
    let activeEquipment = 0;
    let maintenanceEquipment = 0;
    let breakdownEquipment = 0;
    let decommissionedEquipment = 0;
    const breakdownEquipList: any[] = [];

    equipment.forEach((eq: any) => {
      const s = (eq.status || '').toLowerCase();
      if (s === 'active') activeEquipment++;
      else if (s === 'under_maintenance') maintenanceEquipment++;
      else if (s === 'breakdown') {
        breakdownEquipment++;
        breakdownEquipList.push(eq);
      } else if (s === 'decommissioned') decommissionedEquipment++;
    });

    const maintenance = maintenanceRes.data || [];
    const recentBreakdowns: any[] = maintenance
      .filter((m: any) => m.maintenance_type === 'breakdown' || m.maintenance_type === 'repair')
      .slice(0, 5)
      .map((m: any) => {
        const eq = equipment.find((e: any) => e.id === m.equipment_id);
        return {
          id: m.id,
          equipmentName: eq?.name || 'Equipment',
          code: eq?.code || '',
          type: m.maintenance_type,
          date: m.performed_at ? m.performed_at.split('T')[0] : '',
          description: m.description || '',
          cost: m.cost ? Number(m.cost) : undefined,
        };
      });

    const movements = movementsRes.data || [];
    const recentMovements: any[] = movements.slice(0, 5).map((mv: any) => {
      const eq = equipment.find((e: any) => e.id === mv.equipment_id);
      const isOutbound = mv.from_site_id === siteId;
      return {
        id: mv.id,
        equipmentName: eq?.name || 'Equipment',
        code: eq?.code || '',
        fromSiteName: siteLookup.get(mv.from_site_id) || 'Warehouse',
        toSiteName: siteLookup.get(mv.to_site_id) || 'Warehouse',
        date: mv.movement_date ? mv.movement_date.split('T')[0] : '',
        direction: isOutbound ? 'outbound' : 'inbound',
      };
    });

    // -------------------------------------------------------------
    // E. Daily Reporting Consistency Analytics
    // -------------------------------------------------------------
    const photoEvidenceCount = history.filter((h: any) => Boolean(h.evidence_path)).length;
    let activeReportingDays = 0;
    let operationalDaysCount = 0;
    const missingReportDates: string[] = [];

    const activityHeatmap = Array.from(dateMap.keys())
      .sort()
      .map((date) => {
        const dObj = new Date(date);
        const dayOfWeek = dObj.toLocaleDateString('en-US', { weekday: 'short' });
        const isWeekend = dObj.getDay() === 0 || dObj.getDay() === 6;
        if (!isWeekend) operationalDaysCount++;

        const updatesCount = history.filter((h: any) => h.changed_at?.startsWith(date)).length;
        const attRec = attendanceByDate.get(date);
        const attLogged = Boolean(attRec && attRec.total > 0);
        const evidenceUploaded = history.some((h: any) => h.changed_at?.startsWith(date) && Boolean(h.evidence_path));

        const isActive = updatesCount > 0 || attLogged;
        if (isActive) activeReportingDays++;
        else if (!isWeekend) missingReportDates.push(date);

        return {
          date,
          dayOfWeek,
          updatesCount,
          attendanceLogged: attLogged,
          evidenceUploaded,
          active: isActive,
        };
      });

    const reportingConsistencyScorePct =
      operationalDaysCount > 0 ? Math.round((activeReportingDays / operationalDaysCount) * 1000) / 10 : 0;

    // -------------------------------------------------------------
    // F. Critical Issues & Alerts List
    // -------------------------------------------------------------
    const criticalIssues: any[] = [];

    // 1. Blocked Tasks
    blockedTaskList.forEach((t) => {
      criticalIssues.push({
        id: `blocked-${t.id}`,
        type: 'blocked_task',
        title: `Task Blocked: ${t.title}`,
        subtitle: `Priority: ${t.priority} · Created ${t.created_at?.split('T')[0]}`,
        severity: t.priority === 'HIGH' ? 'critical' : 'warning',
        linkTab: 'tasks',
        actionText: 'Inspect Task',
      });
    });

    // 2. Overdue Tasks (High Priority first)
    overdueTaskList
      .filter((t) => t.priority === 'HIGH')
      .slice(0, 5)
      .forEach((t) => {
        criticalIssues.push({
          id: `overdue-${t.id}`,
          type: 'overdue_task',
          title: `Overdue Task: ${t.title}`,
          subtitle: `Due ${t.due_date} · High Priority`,
          severity: 'critical',
          linkTab: 'tasks',
          actionText: 'Resolve Overdue Task',
        });
      });

    // 3. Low Stock Items
    lowStockItems.slice(0, 5).forEach((item) => {
      criticalIssues.push({
        id: `stock-${item.id}`,
        type: 'low_stock',
        title: `Low Stock: ${item.name}`,
        subtitle: `Current: ${item.currentStock} ${item.unit} · Reorder Level: ${item.threshold} ${item.unit} (Deficit: ${item.deficit})`,
        severity: item.currentStock === 0 ? 'critical' : 'warning',
        linkTab: 'materials',
        actionText: 'Request Material',
      });
    });

    // 4. Equipment Down
    breakdownEquipList.forEach((eq) => {
      criticalIssues.push({
        id: `breakdown-${eq.id}`,
        type: 'equipment_down',
        title: `Equipment Breakdown: ${eq.name} (${eq.code || 'Uncoded'})`,
        subtitle: `Status: Inoperative Breakdown · Requires Technician Inspection`,
        severity: 'critical',
        linkTab: 'resources',
        actionText: 'Log Maintenance',
      });
    });

    // 5. Pending Material Requests
    pendingRequestList.slice(0, 3).forEach((req) => {
      criticalIssues.push({
        id: `request-${req.id}`,
        type: 'pending_request',
        title: `Pending Request: #${req.request_number || req.id.substring(0, 8)}`,
        subtitle: `Priority: ${req.priority} · Awaiting Boss/PM Dispatch Approval`,
        severity: 'info',
        linkTab: 'materials',
        actionText: 'Review Request',
      });
    });

    const categoryBreakdown = [
      { category: 'Blocked Tasks', count: blockedTasks, color: '#E07A5F' },
      { category: 'Overdue Tasks', count: overdueTasks, color: '#B08D57' },
      { category: 'Low Stock Deficit', count: lowStockItems.length, color: '#E6AA68' },
      { category: 'Equipment Breakdown', count: breakdownEquipment, color: '#C84B31' },
      { category: 'Pending Requests', count: requestsSummary.pending, color: '#8CA98C' },
    ];

    const openAlertsCount =
      blockedTasks + overdueTasks + lowStockItems.length + breakdownEquipment + requestsSummary.pending;

    // Final payload assembly
    const responsePayload = {
      siteInfo: {
        id: site.id,
        name: site.name,
        code: site.code,
        location: site.location,
        status: site.status,
        createdAt: site.created_at,
      },
      period: {
        key,
        label,
        startDate,
        endDate,
      },
      lastUpdated: new Date().toISOString(),
      kpiSummary: {
        overallProgressPct,
        totalTasks,
        doneTasks,
        pendingTasks,
        blockedTasks,
        overdueTasks,
        activeWorkersOnSite: activeAssignedWorkers,
        todayAttendanceRatePct,
        lowStockItemsCount: lowStockItems.length,
        activeEquipmentCount: activeEquipment,
        equipmentInDisrepairCount: maintenanceEquipment + breakdownEquipment,
        openAlertsCount,
      },
      progressAnalytics: {
        statusBreakdown: {
          todo: todoTasks,
          inProgress: inProgressTasks,
          blocked: blockedTasks,
          done: doneTasks,
        },
        overdueByPriority,
        dailyCompletionTrend,
        weeklyProgress,
        plannedProgressAvailable: false,
        plannedProgressNotice: 'Planned baseline schedule curve is not yet configured for this construction site.',
      },
      materialAnalytics: {
        totalMaterialsTracked: materialItems.length,
        lowStockAlertsCount: lowStockItems.length,
        lowStockItems,
        materialPerformance,
        dailyConsumptionTimeline,
        materialRequestsSummary: requestsSummary,
        recentTransfers,
      },
      workforceAnalytics: {
        totalRegisteredWorkers,
        activeAssignedWorkers,
        averageAttendanceRatePct,
        tradeDistribution,
        attendanceTrends,
      },
      equipmentAnalytics: {
        totalEquipment,
        activeEquipment,
        maintenanceEquipment,
        breakdownEquipment,
        decommissionedEquipment,
        totalMaintenanceLogs: maintenance.length,
        recentBreakdowns,
        recentMovements,
        operatingHoursAvailable: false,
        telemetryNotice: 'Operating-hours telemetry sensors not connected. Utilization tracking based on equipment assignment and maintenance logs.',
      },
      dailyReportAnalytics: {
        reportingConsistencyScorePct,
        totalStatusUpdates: history.length,
        photoEvidenceCount,
        activityHeatmap,
        missingReportDates,
      },
      issuesAndAlerts: {
        totalOpenIssues: openAlertsCount,
        criticalIssues,
        categoryBreakdown,
      },
    };

    res.status(200).json(responsePayload);
  } catch (err: any) {
    console.error('[SITEPOINT_ANALYTICS] Exception generating site analytics:', err);
    res.status(500).json({ error: 'Failed to generate site analytics.', details: err?.message || err });
  }
});

/**
 * GET /api/analytics/company
 * Company-wide multi-site comparative analytics dashboard for Boss & PM oversight.
 */
analyticsRouter.get('/analytics/company', async (req: Request, res: Response): Promise<void> => {
  const sessionResult = await verifyActiveSession(req);
  if (!sessionResult.success) {
    res.status(sessionResult.status).json({ error: sessionResult.error });
    return;
  }

  const { user, companyId, role, serverSupabase } = sessionResult;
  const { key, label, startDate, endDate, startIso, endIso } = resolveDateRange(
    req.query.period as string,
    req.query.startDate as string,
    req.query.endDate as string
  );

  const todayStr = new Date().toISOString().split('T')[0];

  try {
    // 1. Resolve accessible sites
    let accessibleSitesQuery = serverSupabase
      .from('sites')
      .select('id, name, code, location, status')
      .eq('company_id', companyId);

    if (role !== 'boss') {
      const { data: assignments } = await serverSupabase
        .from('site_assignments')
        .select('site_id')
        .eq('company_id', companyId)
        .eq('user_id', user.id)
        .eq('status', 'active');

      const assignedSiteIds = (assignments || []).map((a: any) => a.site_id);
      if (assignedSiteIds.length === 0) {
        res.status(200).json({
          period: { key, label, startDate, endDate },
          lastUpdated: new Date().toISOString(),
          summaryKPIs: {
            totalSites: 0,
            activeSites: 0,
            archivedSites: 0,
            companyProgressPct: 0,
            totalTasks: 0,
            totalDoneTasks: 0,
            totalBlockedTasks: 0,
            totalWorkersDeployed: 0,
            companyAttendanceRatePct: 0,
            totalEquipmentFleet: 0,
            equipmentInDisrepair: 0,
            criticalAlertsCount: 0,
          },
          siteComparisons: [],
          taskCompletionBySite: [],
          attendanceBySite: [],
          equipmentHealthBySite: [],
          openIssuesBySite: [],
        });
        return;
      }
      accessibleSitesQuery = accessibleSitesQuery.in('id', assignedSiteIds).eq('status', 'active');
    }

    const { data: accessibleSites, error: sitesErr } = await accessibleSitesQuery;
    if (sitesErr) throw sitesErr;

    const sites = accessibleSites || [];
    const siteIds = sites.map((s: any) => s.id);

    if (siteIds.length === 0) {
      res.status(200).json({
        period: { key, label, startDate, endDate },
        lastUpdated: new Date().toISOString(),
        summaryKPIs: {
          totalSites: 0,
          activeSites: 0,
          archivedSites: 0,
          companyProgressPct: 0,
          totalTasks: 0,
          totalDoneTasks: 0,
          totalBlockedTasks: 0,
          totalWorkersDeployed: 0,
          companyAttendanceRatePct: 0,
          totalEquipmentFleet: 0,
          equipmentInDisrepair: 0,
          criticalAlertsCount: 0,
        },
        siteComparisons: [],
        taskCompletionBySite: [],
        attendanceBySite: [],
        equipmentHealthBySite: [],
        openIssuesBySite: [],
      });
      return;
    }

    // 2. Fetch company-wide data in parallel
    const [
      allTasksRes,
      allStockRes,
      allWorkersRes,
      allAttendanceRes,
      allEquipmentRes,
      allRequestsRes,
    ] = await Promise.all([
      serverSupabase
        .from('tasks')
        .select('id, site_id, status, priority, due_date')
        .eq('company_id', companyId)
        .in('site_id', siteIds),

      serverSupabase
        .from('site_stock')
        .select('site_id, current_stock, reorder_threshold')
        .eq('company_id', companyId)
        .in('site_id', siteIds),

      serverSupabase
        .from('workers')
        .select('id, current_site_id, status')
        .eq('company_id', companyId)
        .in('current_site_id', siteIds),

      serverSupabase
        .from('daily_attendance')
        .select('site_id, status')
        .eq('company_id', companyId)
        .in('site_id', siteIds)
        .gte('attendance_date', startDate)
        .lte('attendance_date', endDate),

      serverSupabase
        .from('equipment')
        .select('id, current_site_id, status')
        .eq('company_id', companyId)
        .in('current_site_id', siteIds),

      serverSupabase
        .from('material_requests')
        .select('id, site_id, status')
        .eq('company_id', companyId)
        .in('site_id', siteIds)
        .eq('status', 'pending'),
    ]);

    const tasks = allTasksRes.data || [];
    const stocks = allStockRes.data || [];
    const workers = allWorkersRes.data || [];
    const attendances = allAttendanceRes.data || [];
    const equipment = allEquipmentRes.data || [];
    const requests = allRequestsRes.data || [];

    // Grouping by siteId
    const siteComparisons = sites.map((s: any) => {
      const sTasks = tasks.filter((t: any) => t.site_id === s.id);
      const sDone = sTasks.filter((t: any) => t.status === 'DONE').length;
      const sBlocked = sTasks.filter((t: any) => t.status === 'BLOCKED').length;
      const sInProgress = sTasks.filter((t: any) => t.status === 'IN_PROGRESS').length;
      const sOverdue = sTasks.filter((t: any) => t.due_date && t.due_date < todayStr && t.status !== 'DONE').length;
      const progressPct = sTasks.length > 0 ? Math.round((sDone / sTasks.length) * 1000) / 10 : 0;

      const sWorkers = workers.filter((w: any) => w.current_site_id === s.id && w.status === 'active').length;

      const sAtt = attendances.filter((a: any) => a.site_id === s.id);
      const presentCount = sAtt.filter((a: any) => a.status === 'present').length;
      const halfDayCount = sAtt.filter((a: any) => a.status === 'half_day').length;
      const attendanceRatePct = sAtt.length > 0
        ? Math.round(((presentCount + 0.5 * halfDayCount) / sAtt.length) * 1000) / 10
        : 0;

      const sStock = stocks.filter((st: any) => st.site_id === s.id);
      const lowStockCount = sStock.filter((st: any) => Number(st.current_stock) <= (st.reorder_threshold ?? 0)).length;

      const sEquip = equipment.filter((e: any) => e.current_site_id === s.id);
      const activeEquip = sEquip.filter((e: any) => e.status === 'active').length;
      const breakdownEquip = sEquip.filter((e: any) => e.status === 'breakdown' || e.status === 'under_maintenance').length;

      const sPendingReqs = requests.filter((r: any) => r.site_id === s.id).length;
      const openIssuesCount = sBlocked + sOverdue + lowStockCount + breakdownEquip + sPendingReqs;

      return {
        siteId: s.id,
        siteName: s.name,
        siteCode: s.code,
        status: s.status,
        location: s.location,
        progressPct,
        totalTasks: sTasks.length,
        doneTasks: sDone,
        inProgressTasks: sInProgress,
        blockedTasks: sBlocked,
        overdueTasks: sOverdue,
        activeWorkers: sWorkers,
        attendanceRatePct,
        lowStockCount,
        totalEquipment: sEquip.length,
        activeEquipment: activeEquip,
        breakdownEquipment: breakdownEquip,
        pendingRequests: sPendingReqs,
        openIssuesCount,
      };
    });

    // Company summary metrics
    const totalCompanyTasks = tasks.length;
    const totalCompanyDone = tasks.filter((t: any) => t.status === 'DONE').length;
    const totalCompanyBlocked = tasks.filter((t: any) => t.status === 'BLOCKED').length;
    const companyProgressPct = totalCompanyTasks > 0
      ? Math.round((totalCompanyDone / totalCompanyTasks) * 1000) / 10
      : 0;

    const totalPresent = attendances.filter((a: any) => a.status === 'present').length;
    const totalHalfDay = attendances.filter((a: any) => a.status === 'half_day').length;
    const companyAttendanceRatePct = attendances.length > 0
      ? Math.round(((totalPresent + 0.5 * totalHalfDay) / attendances.length) * 1000) / 10
      : 0;

    const totalEquipmentFleet = equipment.length;
    const equipmentInDisrepair = equipment.filter((e: any) => e.status === 'breakdown' || e.status === 'under_maintenance').length;

    const criticalAlertsCount = siteComparisons.reduce((acc: number, sc: any) => acc + sc.openIssuesCount, 0);

    const taskCompletionBySite = siteComparisons.map((sc: any) => ({
      siteName: sc.siteName,
      done: sc.doneTasks,
      pending: sc.totalTasks - sc.doneTasks,
      blocked: sc.blockedTasks,
    }));

    const attendanceBySite = siteComparisons.map((sc: any) => ({
      siteName: sc.siteName,
      ratePct: sc.attendanceRatePct,
      activeWorkers: sc.activeWorkers,
    }));

    const equipmentHealthBySite = siteComparisons.map((sc: any) => ({
      siteName: sc.siteName,
      active: sc.activeEquipment,
      breakdown: sc.breakdownEquipment,
      maintenance: 0,
    }));

    const openIssuesBySite = siteComparisons.map((sc: any) => ({
      siteName: sc.siteName,
      count: sc.openIssuesCount,
      critical: sc.blockedTasks + sc.breakdownEquipment,
    }));

    res.status(200).json({
      period: { key, label, startDate, endDate },
      lastUpdated: new Date().toISOString(),
      summaryKPIs: {
        totalSites: sites.length,
        activeSites: sites.filter((s: any) => s.status === 'active').length,
        archivedSites: sites.filter((s: any) => s.status === 'archived').length,
        companyProgressPct,
        totalTasks: totalCompanyTasks,
        totalDoneTasks: totalCompanyDone,
        totalBlockedTasks: totalCompanyBlocked,
        totalWorkersDeployed: workers.filter((w: any) => w.status === 'active').length,
        companyAttendanceRatePct,
        totalEquipmentFleet,
        equipmentInDisrepair,
        criticalAlertsCount,
      },
      siteComparisons,
      taskCompletionBySite,
      attendanceBySite,
      equipmentHealthBySite,
      openIssuesBySite,
    });
  } catch (err: any) {
    console.error('[SITEPOINT_ANALYTICS] Exception generating company analytics:', err);
    res.status(500).json({ error: 'Failed to generate company analytics.', details: err?.message || err });
  }
});
