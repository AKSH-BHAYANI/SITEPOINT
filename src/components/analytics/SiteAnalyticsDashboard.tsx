import React from 'react';
import { SiteAnalyticsData, AnalyticsPeriodKey } from '../../types/analytics.ts';
import { KPICard } from './KPICard.tsx';
import { SvgLineChart } from './charts/SvgLineChart.tsx';
import { SvgBarChart } from './charts/SvgBarChart.tsx';
import { SvgDonutChart } from './charts/SvgDonutChart.tsx';
import { ActivityCalendar } from './charts/ActivityCalendar.tsx';
import { IssueAlertsList } from './IssueAlertsList.tsx';
import { PeriodSelector } from './PeriodSelector.tsx';
import { Card, CardHeader, CardTitle, CardContent } from '../ui/Card.tsx';
import { 
  Building2, 
  CheckCircle2, 
  AlertTriangle, 
  Boxes, 
  HardHat, 
  Truck, 
  Calendar, 
  Clock, 
  ArrowUpRight, 
  CheckSquare, 
  RefreshCw,
  Info
} from 'lucide-react';

export interface SiteAnalyticsDashboardProps {
  data: SiteAnalyticsData;
  period: AnalyticsPeriodKey;
  onSelectPeriod: (period: AnalyticsPeriodKey, start?: string, end?: string) => void;
  onRefresh: () => void;
  refreshing?: boolean;
  onNavigateTab?: (tab: 'tasks' | 'materials' | 'resources') => void;
}

export const SiteAnalyticsDashboard: React.FC<SiteAnalyticsDashboardProps> = ({
  data,
  period,
  onSelectPeriod,
  onRefresh,
  refreshing = false,
  onNavigateTab,
}) => {
  const {
    siteInfo,
    kpiSummary,
    progressAnalytics,
    materialAnalytics,
    workforceAnalytics,
    equipmentAnalytics,
    dailyReportAnalytics,
    issuesAndAlerts,
    lastUpdated,
  } = data;

  // Format updated time
  const updatedDate = new Date(lastUpdated);
  const formattedUpdateTime = updatedDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });

  // Status donut data
  const statusSegments = [
    { label: 'Done', value: progressAnalytics.statusBreakdown.done, color: '#475569' },
    { label: 'In Progress', value: progressAnalytics.statusBreakdown.inProgress, color: '#1D4ED8' },
    { label: 'Todo', value: progressAnalytics.statusBreakdown.todo, color: '#CBD5E1' },
    { label: 'Blocked', value: progressAnalytics.statusBreakdown.blocked, color: '#FECACA' },
  ];

  // Workforce trade donut data
  const tradePalette = ['#475569', '#1D4ED8', '#FECACA', '#CBD5E1', '#E2E8F0', '#4A5757'];
  const tradeSegments = workforceAnalytics.tradeDistribution.map((t, i) => ({
    label: t.trade,
    value: t.count,
    color: tradePalette[i % tradePalette.length],
  }));

  // Equipment status donut data
  const equipmentSegments = [
    { label: 'Active', value: equipmentAnalytics.activeEquipment, color: '#475569' },
    { label: 'Maintenance', value: equipmentAnalytics.maintenanceEquipment, color: '#FECACA' },
    { label: 'Breakdown', value: equipmentAnalytics.breakdownEquipment, color: '#B91C1C' },
    { label: 'Decommissioned', value: equipmentAnalytics.decommissionedEquipment, color: '#CBD5E1' },
  ];

  return (
    <div className="space-y-6 font-sans">
      {/* SECTION A: SITE ANALYTICS OVERVIEW HEADER */}
      <div className="p-5 rounded-lg bg-white border border-[#E2E8F0] shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5 text-xs text-[#475569]">
            <Building2 className="w-4 h-4 text-[#475569]" />
            <span className="font-semibold uppercase tracking-wider">{siteInfo.code}</span>
            <span>·</span>
            <span className="font-mono text-[11px] uppercase text-[#475569]">
              {siteInfo.status}
            </span>
            <span>·</span>
            <span>{siteInfo.location}</span>
          </div>
          <h1 className="text-xl font-semibold tabular-nums text-[#0F172A] tracking-tight mt-1">
            {siteInfo.name} — Performance Intelligence
          </h1>
          <div className="text-[11px] text-[#475569] mt-1 flex items-center gap-3">
            <span>Reporting Window: <strong className="text-[#0F172A]">{data.period.label} ({data.period.startDate} to {data.period.endDate})</strong></span>
            <span>·</span>
            <span>Updated: <span className="font-mono">{formattedUpdateTime}</span></span>
          </div>
        </div>

        <div className="flex items-center gap-3 self-start md:self-auto">
          <PeriodSelector
            currentPeriod={period}
            startDate={data.period.startDate}
            endDate={data.period.endDate}
            onSelectPeriod={onSelectPeriod}
            disabled={refreshing}
          />
          <button
            type="button"
            onClick={onRefresh}
            disabled={refreshing}
            className="p-2 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] text-[#475569] hover:text-[#0F172A] transition-colors cursor-pointer"
            title="Refresh analytics metrics"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin text-[#475569]' : ''}`} />
          </button>
        </div>
      </div>

      {/* KPI METRICS STRIP */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        <KPICard
          label="Progress"
          value={`${kpiSummary.overallProgressPct}%`}
          subtext={`${kpiSummary.doneTasks}/${kpiSummary.totalTasks} tasks finished`}
          variant="success"
          icon={<CheckCircle2 className="w-4 h-4" />}
        />
        <KPICard
          label="Active Tasks"
          value={kpiSummary.pendingTasks}
          subtext={`${kpiSummary.blockedTasks} blocked items`}
          variant={kpiSummary.blockedTasks > 0 ? 'danger' : 'default'}
          icon={<CheckSquare className="w-4 h-4" />}
        />
        <KPICard
          label="Delayed / Overdue"
          value={kpiSummary.overdueTasks}
          subtext="Past scheduled due date"
          variant={kpiSummary.overdueTasks > 0 ? 'warning' : 'default'}
          icon={<Clock className="w-4 h-4" />}
        />
        <KPICard
          label="Field Workforce"
          value={kpiSummary.activeWorkersOnSite}
          subtext={`${kpiSummary.todayAttendanceRatePct}% average attendance`}
          variant="default"
          icon={<HardHat className="w-4 h-4" />}
        />
        <KPICard
          label="Low Stock Alerts"
          value={kpiSummary.lowStockItemsCount}
          subtext="Materials below safety level"
          variant={kpiSummary.lowStockItemsCount > 0 ? 'warning' : 'default'}
          icon={<Boxes className="w-4 h-4" />}
        />
        <KPICard
          label="Open Issues"
          value={kpiSummary.openAlertsCount}
          subtext={`${kpiSummary.equipmentInDisrepairCount} equipment down`}
          variant={kpiSummary.openAlertsCount > 0 ? 'amber' : 'default'}
          icon={<AlertTriangle className="w-4 h-4" />}
        />
      </div>

      {/* SECTION B: PROJECT PROGRESS ANALYTICS */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-2">
          <CardHeader>
            <div>
              <CardTitle>Task Completion Velocity & Cumulative Trend</CardTitle>
              <div className="text-[11px] text-[#475569]">
                Daily tasks completed vs cumulative progress trajectory
              </div>
            </div>
            {onNavigateTab && (
              <button
                onClick={() => onNavigateTab('tasks')}
                className="text-xs font-semibold text-[#475569] hover:text-[#0F172A] flex items-center gap-1 cursor-pointer"
              >
                Open Tasks <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            )}
          </CardHeader>
          <CardContent>
            <SvgLineChart
              data={progressAnalytics.dailyCompletionTrend}
              series={[
                { key: 'cumulativeDone', label: 'Cumulative Completed Tasks', color: '#475569' },
                { key: 'completed', label: 'Daily Completed', color: '#1D4ED8' },
                { key: 'created', label: 'New Tasks Created', color: '#CBD5E1' },
              ]}
              yAxisLabel="Tasks"
              height={260}
            />

            {/* Notice for Planned vs Actual baseline */}
            <div className="mt-4 p-3 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] flex items-start gap-2.5 text-xs text-[#475569]">
              <Info className="w-4 h-4 text-[#475569] shrink-0 mt-0.5" />
              <div>
                <span className="font-bold text-[#0F172A]">Planned Baseline Progress: </span>
                <span>{progressAnalytics.plannedProgressNotice}</span>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Task Status Breakdown</CardTitle>
            <div className="text-[11px] text-[#475569]">Overall completion distribution</div>
          </CardHeader>
          <CardContent className="flex flex-col items-center justify-between h-[calc(100%-65px)]">
            <SvgDonutChart
              segments={statusSegments}
              size={180}
              strokeWidth={24}
              centerLabel="Total Tasks"
              centerValue={kpiSummary.totalTasks}
            />

            <div className="w-full mt-4 pt-3 border-t border-[#E2E8F0] space-y-2 text-xs">
              <div className="flex items-center justify-between text-[#475569]">
                <span>Overdue High Priority:</span>
                <span className="font-bold text-[#B91C1C] font-mono">{progressAnalytics.overdueByPriority.high}</span>
              </div>
              <div className="flex items-center justify-between text-[#475569]">
                <span>Overdue Medium Priority:</span>
                <span className="font-bold text-[#475569] font-mono">{progressAnalytics.overdueByPriority.medium}</span>
              </div>
              <div className="flex items-center justify-between text-[#475569]">
                <span>Overdue Low Priority:</span>
                <span className="font-bold text-[#0F172A] font-mono">{progressAnalytics.overdueByPriority.low}</span>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* SECTION C: MATERIAL & INVENTORY ANALYTICS */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Material Consumption & Stock Level Intelligence</CardTitle>
            <div className="text-[11px] text-[#475569]">
              Received vs consumed quantities and real-time inventory balances (measurement units preserved)
            </div>
          </div>
          {onNavigateTab && (
            <button
              onClick={() => onNavigateTab('materials')}
              className="text-xs font-semibold text-[#475569] hover:text-[#0F172A] flex items-center gap-1 cursor-pointer"
            >
              Open Materials <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          )}
        </CardHeader>
        <CardContent className="space-y-5">
          {/* Low Stock Alerts Banner if any */}
          {materialAnalytics.lowStockItems.length > 0 && (
            <div className="p-3.5 rounded-lg bg-[#FEF2F2] border border-[#FECACA]">
              <div className="flex items-center gap-2 text-xs font-bold text-[#B91C1C] mb-2">
                <AlertTriangle className="w-4 h-4" />
                <span>Critical Stock Deficit Warnings ({materialAnalytics.lowStockItems.length} Materials)</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
                {materialAnalytics.lowStockItems.map((item) => (
                  <div key={item.id} className="p-2.5 rounded-lg bg-white border border-[#FECACA] text-xs flex justify-between items-center shadow-2xs">
                    <div>
                      <div className="font-bold text-[#0F172A]">{item.name}</div>
                      <div className="text-[11px] text-[#475569]">
                        Threshold: {item.threshold} {item.unit}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="font-bold font-mono text-[#B91C1C]">{item.currentStock} {item.unit}</div>
                      <div className="text-[10px] text-[#B91C1C] font-semibold">Deficit: -{item.deficit}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Material performance ledger */}
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-[#F8FAFC] text-[#475569] uppercase text-[10px] tracking-wider border-b border-[#E2E8F0] font-mono">
                <tr>
                  <th className="py-2.5 px-3">Material Item</th>
                  <th className="py-2.5 px-3">Unit</th>
                  <th className="py-2.5 px-3 text-right">Received in Period</th>
                  <th className="py-2.5 px-3 text-right">Consumed in Period</th>
                  <th className="py-2.5 px-3 text-right">Current Stock Balance</th>
                  <th className="py-2.5 px-3 text-center">Safety Level</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] font-mono">
                {materialAnalytics.materialPerformance.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-6 text-center text-[#475569] font-sans">
                      No stock or transaction records for this site.
                    </td>
                  </tr>
                ) : (
                  materialAnalytics.materialPerformance.map((mat) => {
                    const isDeficit = mat.reorderThreshold !== null && mat.currentStock <= mat.reorderThreshold;

                    return (
                      <tr key={mat.id} className="hover:bg-[#F8FAFC] transition-colors">
                        <td className="py-2.5 px-3 font-sans font-semibold text-[#0F172A]">
                          {mat.name}
                        </td>
                        <td className="py-2.5 px-3 text-[#475569]">{mat.unit}</td>
                        <td className="py-2.5 px-3 text-right text-[#475569] font-bold">+{mat.received}</td>
                        <td className="py-2.5 px-3 text-right text-[#B91C1C]">-{mat.consumed}</td>
                        <td className={`py-2.5 px-3 text-right font-bold ${isDeficit ? 'text-[#B91C1C]' : 'text-[#0F172A]'}`}>
                          {mat.currentStock}
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          {mat.reorderThreshold ? (
                            <span className={isDeficit ? 'text-[#B91C1C] font-bold' : 'text-[#475569]'}>
                              {mat.reorderThreshold} {mat.unit}
                            </span>
                          ) : (
                            <span className="text-[#475569]/50">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Transfers and Requests Summary Bar */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-[#E2E8F0]">
            <div className="p-3.5 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0]">
              <div className="text-xs font-bold text-[#0F172A] flex items-center justify-between mb-2">
                <span className="flex items-center gap-1.5">
                  <Boxes className="w-3.5 h-3.5 text-[#475569]" />
                  Material Requests Pipeline
                </span>
                <span className="text-[11px] text-[#475569] font-mono">
                  {materialAnalytics.materialRequestsSummary.total} Total
                </span>
              </div>
              <div className="grid grid-cols-4 gap-2 text-center text-xs">
                <div className="p-2 rounded-lg bg-white border border-[#E2E8F0]">
                  <div className="text-[10px] text-[#475569]">Pending</div>
                  <div className="font-bold text-[#475569] font-mono">{materialAnalytics.materialRequestsSummary.pending}</div>
                </div>
                <div className="p-2 rounded-lg bg-white border border-[#E2E8F0]">
                  <div className="text-[10px] text-[#475569]">Approved</div>
                  <div className="font-bold text-[#475569] font-mono">{materialAnalytics.materialRequestsSummary.approved}</div>
                </div>
                <div className="p-2 rounded-lg bg-white border border-[#E2E8F0]">
                  <div className="text-[10px] text-[#475569]">Fulfilled</div>
                  <div className="font-bold text-[#0F172A] font-mono">{materialAnalytics.materialRequestsSummary.fulfilled}</div>
                </div>
                <div className="p-2 rounded-lg bg-white border border-[#E2E8F0]">
                  <div className="text-[10px] text-[#B91C1C]">Rejected</div>
                  <div className="font-bold text-[#B91C1C] font-mono">{materialAnalytics.materialRequestsSummary.rejected}</div>
                </div>
              </div>
            </div>

            <div className="p-3.5 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0]">
              <div className="text-xs font-bold text-[#0F172A] flex items-center justify-between mb-2">
                <span className="flex items-center gap-1.5">
                  <Truck className="w-3.5 h-3.5 text-[#475569]" />
                  Inter-Site Transfer Activity
                </span>
                <span className="text-[11px] text-[#475569] font-mono">
                  {materialAnalytics.recentTransfers.length} Recorded
                </span>
              </div>
              {materialAnalytics.recentTransfers.length === 0 ? (
                <div className="text-xs text-[#475569] py-2 text-center">
                  No inter-site material transfers in this period.
                </div>
              ) : (
                <div className="space-y-1.5 max-h-24 overflow-y-auto pr-1">
                  {materialAnalytics.recentTransfers.slice(0, 3).map((tr) => (
                    <div key={tr.id} className="flex items-center justify-between text-xs py-1 px-2 rounded-lg bg-white border border-[#E2E8F0]">
                      <span className="font-mono text-[#0F172A] text-[11px]">#{tr.transferNumber}</span>
                      <span className="text-[11px] text-[#475569]">
                        {tr.direction === 'inbound' ? 'From' : 'To'} {tr.otherSiteName}
                      </span>
                      <span className="text-[10px] font-mono text-[#475569] uppercase font-bold">{tr.status}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* SECTION D & E: WORKFORCE & EQUIPMENT ANALYTICS */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* WORKFORCE & ATTENDANCE */}
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Workforce & Daily Attendance Trends</CardTitle>
              <div className="text-[11px] text-[#475569]">
                Turnout rates and trade-wise labour deployment
              </div>
            </div>
            {onNavigateTab && (
              <button
                onClick={() => onNavigateTab('resources')}
                className="text-xs font-semibold text-[#475569] hover:text-[#0F172A] flex items-center gap-1 cursor-pointer"
              >
                Workforce <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            )}
          </CardHeader>
          <CardContent className="space-y-5">
            <SvgLineChart
              data={workforceAnalytics.attendanceTrends}
              series={[
                { key: 'present', label: 'Present Workers', color: '#475569' },
                { key: 'halfDay', label: 'Half-Day Shift', color: '#1D4ED8' },
                { key: 'absent', label: 'Absent', color: '#FECACA' },
              ]}
              yAxisLabel="Workers"
              height={200}
            />

            <div className="pt-3 border-t border-[#E2E8F0]">
              <div className="text-xs font-bold text-[#0F172A] mb-2">Trade-Wise Workforce Distribution</div>
              <SvgDonutChart
                segments={tradeSegments}
                size={160}
                strokeWidth={20}
                centerLabel="Total Workers"
                centerValue={workforceAnalytics.totalRegisteredWorkers}
              />
            </div>
          </CardContent>
        </Card>

        {/* EQUIPMENT ANALYTICS */}
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Equipment Fleet Health & Breakdowns</CardTitle>
              <div className="text-[11px] text-[#475569]">
                Operational machinery, breakdowns, and service history
              </div>
            </div>
            {onNavigateTab && (
              <button
                onClick={() => onNavigateTab('resources')}
                className="text-xs font-semibold text-[#475569] hover:text-[#0F172A] flex items-center gap-1 cursor-pointer"
              >
                Equipment <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            )}
          </CardHeader>
          <CardContent className="space-y-4">
            <SvgDonutChart
              segments={equipmentSegments}
              size={160}
              strokeWidth={20}
              centerLabel="Machinery"
              centerValue={equipmentAnalytics.totalEquipment}
            />

            {/* Breakdowns & Maintenance */}
            <div className="pt-2 border-t border-[#E2E8F0] space-y-2">
              <div className="text-xs font-bold text-[#0F172A] flex items-center justify-between">
                <span>Recent Breakdown & Repair Logs</span>
                <span className="text-[11px] text-[#475569] font-mono">
                  {equipmentAnalytics.totalMaintenanceLogs} Events
                </span>
              </div>

              {equipmentAnalytics.recentBreakdowns.length === 0 ? (
                <div className="text-xs text-[#475569] p-3 rounded-lg bg-[#EFF6FF] border border-[#BFDBFE] text-center font-medium">
                  Zero active breakdown logs recorded for this machinery fleet.
                </div>
              ) : (
                <div className="space-y-1.5 max-h-32 overflow-y-auto pr-1">
                  {equipmentAnalytics.recentBreakdowns.map((b) => (
                    <div key={b.id} className="p-2.5 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs flex justify-between items-center">
                      <div>
                        <div className="font-bold text-[#0F172A]">{b.equipmentName} ({b.code})</div>
                        <div className="text-[11px] text-[#475569] truncate max-w-xs">{b.description || b.type}</div>
                      </div>
                      <div className="text-right text-[10px] font-mono text-[#B91C1C] font-bold">
                        {b.date}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Operating Hours Disclosure */}
            <div className="p-3 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] flex items-start gap-2 text-xs text-[#475569]">
              <Info className="w-4 h-4 text-[#475569] shrink-0 mt-0.5" />
              <span>{equipmentAnalytics.telemetryNotice}</span>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* SECTION F: DAILY REPORT & AUDIT CONSISTENCY */}
      <Card>
        <CardHeader>
          <CardTitle>Daily Site Reporting Consistency & Field Proof</CardTitle>
          <div className="text-[11px] text-[#475569]">
            Audit verification of daily roll-calls, task updates, and photo evidence submissions
          </div>
        </CardHeader>
        <CardContent>
          <ActivityCalendar
            activity={dailyReportAnalytics.activityHeatmap}
            consistencyScore={dailyReportAnalytics.reportingConsistencyScorePct}
            missingDates={dailyReportAnalytics.missingReportDates}
          />
        </CardContent>
      </Card>

      {/* SECTION G: SITE ISSUES & ALERTS */}
      <Card>
        <CardHeader>
          <CardTitle>Site Issues & Immediate Attention Anomalies</CardTitle>
          <div className="text-[11px] text-[#475569]">
            Live blockers, high-priority delays, and supply deficits requiring intervention
          </div>
        </CardHeader>
        <CardContent>
          <IssueAlertsList
            issues={issuesAndAlerts.criticalIssues}
            categoryBreakdown={issuesAndAlerts.categoryBreakdown}
            onNavigateTab={onNavigateTab}
          />
        </CardContent>
      </Card>
    </div>
  );
};
