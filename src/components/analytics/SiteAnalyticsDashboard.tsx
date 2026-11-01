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
    { label: 'Done', value: progressAnalytics.statusBreakdown.done, color: '#5D6B6B' },
    { label: 'In Progress', value: progressAnalytics.statusBreakdown.inProgress, color: '#B0D7D8' },
    { label: 'Todo', value: progressAnalytics.statusBreakdown.todo, color: '#DDD3D3' },
    { label: 'Blocked', value: progressAnalytics.statusBreakdown.blocked, color: '#F7CBCA' },
  ];

  // Workforce trade donut data
  const tradePalette = ['#5D6B6B', '#B0D7D8', '#F7CBCA', '#DDD3D3', '#D5E5E5', '#4A5757'];
  const tradeSegments = workforceAnalytics.tradeDistribution.map((t, i) => ({
    label: t.trade,
    value: t.count,
    color: tradePalette[i % tradePalette.length],
  }));

  // Equipment status donut data
  const equipmentSegments = [
    { label: 'Active', value: equipmentAnalytics.activeEquipment, color: '#5D6B6B' },
    { label: 'Maintenance', value: equipmentAnalytics.maintenanceEquipment, color: '#F7CBCA' },
    { label: 'Breakdown', value: equipmentAnalytics.breakdownEquipment, color: '#C84B31' },
    { label: 'Decommissioned', value: equipmentAnalytics.decommissionedEquipment, color: '#DDD3D3' },
  ];

  return (
    <div className="space-y-6 font-sans">
      {/* SECTION A: SITE ANALYTICS OVERVIEW HEADER */}
      <div className="p-5 rounded-2xl bg-white border border-[#D5E5E5] shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5 text-xs text-[#5D6B6B]">
            <Building2 className="w-4 h-4 text-[#5D6B6B]" />
            <span className="font-semibold uppercase tracking-wider">{siteInfo.code}</span>
            <span>·</span>
            <span className="font-mono text-[11px] uppercase text-[#5D6B6B]">
              {siteInfo.status}
            </span>
            <span>·</span>
            <span>{siteInfo.location}</span>
          </div>
          <h1 className="text-xl font-black text-[#2C3636] tracking-tight mt-1">
            {siteInfo.name} — Performance Intelligence
          </h1>
          <div className="text-[11px] text-[#5D6B6B] mt-1 flex items-center gap-3">
            <span>Reporting Window: <strong className="text-[#2C3636]">{data.period.label} ({data.period.startDate} to {data.period.endDate})</strong></span>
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
            className="p-2 rounded-xl bg-[#F1F7F7] border border-[#D5E5E5] text-[#5D6B6B] hover:text-[#2C3636] transition-colors cursor-pointer"
            title="Refresh analytics metrics"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin text-[#5D6B6B]' : ''}`} />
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
              <div className="text-[11px] text-[#5D6B6B]">
                Daily tasks completed vs cumulative progress trajectory
              </div>
            </div>
            {onNavigateTab && (
              <button
                onClick={() => onNavigateTab('tasks')}
                className="text-xs font-semibold text-[#5D6B6B] hover:text-[#2C3636] flex items-center gap-1 cursor-pointer"
              >
                Open Tasks <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            )}
          </CardHeader>
          <CardContent>
            <SvgLineChart
              data={progressAnalytics.dailyCompletionTrend}
              series={[
                { key: 'cumulativeDone', label: 'Cumulative Completed Tasks', color: '#5D6B6B' },
                { key: 'completed', label: 'Daily Completed', color: '#B0D7D8' },
                { key: 'created', label: 'New Tasks Created', color: '#DDD3D3' },
              ]}
              yAxisLabel="Tasks"
              height={260}
            />

            {/* Notice for Planned vs Actual baseline */}
            <div className="mt-4 p-3 rounded-xl bg-[#F1F7F7] border border-[#D5E5E5] flex items-start gap-2.5 text-xs text-[#5D6B6B]">
              <Info className="w-4 h-4 text-[#5D6B6B] shrink-0 mt-0.5" />
              <div>
                <span className="font-bold text-[#2C3636]">Planned Baseline Progress: </span>
                <span>{progressAnalytics.plannedProgressNotice}</span>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Task Status Breakdown</CardTitle>
            <div className="text-[11px] text-[#5D6B6B]">Overall completion distribution</div>
          </CardHeader>
          <CardContent className="flex flex-col items-center justify-between h-[calc(100%-65px)]">
            <SvgDonutChart
              segments={statusSegments}
              size={180}
              strokeWidth={24}
              centerLabel="Total Tasks"
              centerValue={kpiSummary.totalTasks}
            />

            <div className="w-full mt-4 pt-3 border-t border-[#D5E5E5] space-y-2 text-xs">
              <div className="flex items-center justify-between text-[#5D6B6B]">
                <span>Overdue High Priority:</span>
                <span className="font-bold text-[#C84B31] font-mono">{progressAnalytics.overdueByPriority.high}</span>
              </div>
              <div className="flex items-center justify-between text-[#5D6B6B]">
                <span>Overdue Medium Priority:</span>
                <span className="font-bold text-[#5D6B6B] font-mono">{progressAnalytics.overdueByPriority.medium}</span>
              </div>
              <div className="flex items-center justify-between text-[#5D6B6B]">
                <span>Overdue Low Priority:</span>
                <span className="font-bold text-[#2C3636] font-mono">{progressAnalytics.overdueByPriority.low}</span>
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
            <div className="text-[11px] text-[#5D6B6B]">
              Received vs consumed quantities and real-time inventory balances (measurement units preserved)
            </div>
          </div>
          {onNavigateTab && (
            <button
              onClick={() => onNavigateTab('materials')}
              className="text-xs font-semibold text-[#5D6B6B] hover:text-[#2C3636] flex items-center gap-1 cursor-pointer"
            >
              Open Materials <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          )}
        </CardHeader>
        <CardContent className="space-y-5">
          {/* Low Stock Alerts Banner if any */}
          {materialAnalytics.lowStockItems.length > 0 && (
            <div className="p-3.5 rounded-xl bg-[#FCF1F1] border border-[#F7CBCA]">
              <div className="flex items-center gap-2 text-xs font-bold text-[#C84B31] mb-2">
                <AlertTriangle className="w-4 h-4" />
                <span>Critical Stock Deficit Warnings ({materialAnalytics.lowStockItems.length} Materials)</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
                {materialAnalytics.lowStockItems.map((item) => (
                  <div key={item.id} className="p-2.5 rounded-xl bg-white border border-[#F7CBCA] text-xs flex justify-between items-center shadow-2xs">
                    <div>
                      <div className="font-bold text-[#2C3636]">{item.name}</div>
                      <div className="text-[11px] text-[#5D6B6B]">
                        Threshold: {item.threshold} {item.unit}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="font-bold font-mono text-[#C84B31]">{item.currentStock} {item.unit}</div>
                      <div className="text-[10px] text-[#C84B31] font-semibold">Deficit: -{item.deficit}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Material performance ledger */}
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-[#F1F7F7] text-[#5D6B6B] uppercase text-[10px] tracking-wider border-b border-[#D5E5E5] font-mono">
                <tr>
                  <th className="py-2.5 px-3">Material Item</th>
                  <th className="py-2.5 px-3">Unit</th>
                  <th className="py-2.5 px-3 text-right">Received in Period</th>
                  <th className="py-2.5 px-3 text-right">Consumed in Period</th>
                  <th className="py-2.5 px-3 text-right">Current Stock Balance</th>
                  <th className="py-2.5 px-3 text-center">Safety Level</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5EDED] font-mono">
                {materialAnalytics.materialPerformance.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-6 text-center text-[#5D6B6B] font-sans">
                      No stock or transaction records for this site.
                    </td>
                  </tr>
                ) : (
                  materialAnalytics.materialPerformance.map((mat) => {
                    const isDeficit = mat.reorderThreshold !== null && mat.currentStock <= mat.reorderThreshold;

                    return (
                      <tr key={mat.id} className="hover:bg-[#F1F7F7] transition-colors">
                        <td className="py-2.5 px-3 font-sans font-semibold text-[#2C3636]">
                          {mat.name}
                        </td>
                        <td className="py-2.5 px-3 text-[#5D6B6B]">{mat.unit}</td>
                        <td className="py-2.5 px-3 text-right text-[#5D6B6B] font-bold">+{mat.received}</td>
                        <td className="py-2.5 px-3 text-right text-[#C84B31]">-{mat.consumed}</td>
                        <td className={`py-2.5 px-3 text-right font-bold ${isDeficit ? 'text-[#C84B31]' : 'text-[#2C3636]'}`}>
                          {mat.currentStock}
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          {mat.reorderThreshold ? (
                            <span className={isDeficit ? 'text-[#C84B31] font-bold' : 'text-[#5D6B6B]'}>
                              {mat.reorderThreshold} {mat.unit}
                            </span>
                          ) : (
                            <span className="text-[#5D6B6B]/50">—</span>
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
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-[#D5E5E5]">
            <div className="p-3.5 rounded-2xl bg-[#F1F7F7] border border-[#D5E5E5]">
              <div className="text-xs font-bold text-[#2C3636] flex items-center justify-between mb-2">
                <span className="flex items-center gap-1.5">
                  <Boxes className="w-3.5 h-3.5 text-[#5D6B6B]" />
                  Material Requests Pipeline
                </span>
                <span className="text-[11px] text-[#5D6B6B] font-mono">
                  {materialAnalytics.materialRequestsSummary.total} Total
                </span>
              </div>
              <div className="grid grid-cols-4 gap-2 text-center text-xs">
                <div className="p-2 rounded-xl bg-white border border-[#D5E5E5]">
                  <div className="text-[10px] text-[#5D6B6B]">Pending</div>
                  <div className="font-bold text-[#5D6B6B] font-mono">{materialAnalytics.materialRequestsSummary.pending}</div>
                </div>
                <div className="p-2 rounded-xl bg-white border border-[#D5E5E5]">
                  <div className="text-[10px] text-[#5D6B6B]">Approved</div>
                  <div className="font-bold text-[#5D6B6B] font-mono">{materialAnalytics.materialRequestsSummary.approved}</div>
                </div>
                <div className="p-2 rounded-xl bg-white border border-[#D5E5E5]">
                  <div className="text-[10px] text-[#5D6B6B]">Fulfilled</div>
                  <div className="font-bold text-[#2C3636] font-mono">{materialAnalytics.materialRequestsSummary.fulfilled}</div>
                </div>
                <div className="p-2 rounded-xl bg-white border border-[#D5E5E5]">
                  <div className="text-[10px] text-[#C84B31]">Rejected</div>
                  <div className="font-bold text-[#C84B31] font-mono">{materialAnalytics.materialRequestsSummary.rejected}</div>
                </div>
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-[#F1F7F7] border border-[#D5E5E5]">
              <div className="text-xs font-bold text-[#2C3636] flex items-center justify-between mb-2">
                <span className="flex items-center gap-1.5">
                  <Truck className="w-3.5 h-3.5 text-[#5D6B6B]" />
                  Inter-Site Transfer Activity
                </span>
                <span className="text-[11px] text-[#5D6B6B] font-mono">
                  {materialAnalytics.recentTransfers.length} Recorded
                </span>
              </div>
              {materialAnalytics.recentTransfers.length === 0 ? (
                <div className="text-xs text-[#5D6B6B] py-2 text-center">
                  No inter-site material transfers in this period.
                </div>
              ) : (
                <div className="space-y-1.5 max-h-24 overflow-y-auto pr-1">
                  {materialAnalytics.recentTransfers.slice(0, 3).map((tr) => (
                    <div key={tr.id} className="flex items-center justify-between text-xs py-1 px-2 rounded-lg bg-white border border-[#D5E5E5]">
                      <span className="font-mono text-[#2C3636] text-[11px]">#{tr.transferNumber}</span>
                      <span className="text-[11px] text-[#5D6B6B]">
                        {tr.direction === 'inbound' ? 'From' : 'To'} {tr.otherSiteName}
                      </span>
                      <span className="text-[10px] font-mono text-[#5D6B6B] uppercase font-bold">{tr.status}</span>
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
              <div className="text-[11px] text-[#5D6B6B]">
                Turnout rates and trade-wise labour deployment
              </div>
            </div>
            {onNavigateTab && (
              <button
                onClick={() => onNavigateTab('resources')}
                className="text-xs font-semibold text-[#5D6B6B] hover:text-[#2C3636] flex items-center gap-1 cursor-pointer"
              >
                Workforce <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            )}
          </CardHeader>
          <CardContent className="space-y-5">
            <SvgLineChart
              data={workforceAnalytics.attendanceTrends}
              series={[
                { key: 'present', label: 'Present Workers', color: '#5D6B6B' },
                { key: 'halfDay', label: 'Half-Day Shift', color: '#B0D7D8' },
                { key: 'absent', label: 'Absent', color: '#F7CBCA' },
              ]}
              yAxisLabel="Workers"
              height={200}
            />

            <div className="pt-3 border-t border-[#D5E5E5]">
              <div className="text-xs font-bold text-[#2C3636] mb-2">Trade-Wise Workforce Distribution</div>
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
              <div className="text-[11px] text-[#5D6B6B]">
                Operational machinery, breakdowns, and service history
              </div>
            </div>
            {onNavigateTab && (
              <button
                onClick={() => onNavigateTab('resources')}
                className="text-xs font-semibold text-[#5D6B6B] hover:text-[#2C3636] flex items-center gap-1 cursor-pointer"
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
            <div className="pt-2 border-t border-[#D5E5E5] space-y-2">
              <div className="text-xs font-bold text-[#2C3636] flex items-center justify-between">
                <span>Recent Breakdown & Repair Logs</span>
                <span className="text-[11px] text-[#5D6B6B] font-mono">
                  {equipmentAnalytics.totalMaintenanceLogs} Events
                </span>
              </div>

              {equipmentAnalytics.recentBreakdowns.length === 0 ? (
                <div className="text-xs text-[#5D6B6B] p-3 rounded-xl bg-[#E8F4F4] border border-[#B0D7D8] text-center font-medium">
                  Zero active breakdown logs recorded for this machinery fleet.
                </div>
              ) : (
                <div className="space-y-1.5 max-h-32 overflow-y-auto pr-1">
                  {equipmentAnalytics.recentBreakdowns.map((b) => (
                    <div key={b.id} className="p-2.5 rounded-xl bg-[#FCF1F1] border border-[#F7CBCA] text-xs flex justify-between items-center">
                      <div>
                        <div className="font-bold text-[#2C3636]">{b.equipmentName} ({b.code})</div>
                        <div className="text-[11px] text-[#5D6B6B] truncate max-w-xs">{b.description || b.type}</div>
                      </div>
                      <div className="text-right text-[10px] font-mono text-[#C84B31] font-bold">
                        {b.date}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Operating Hours Disclosure */}
            <div className="p-3 rounded-xl bg-[#F1F7F7] border border-[#D5E5E5] flex items-start gap-2 text-xs text-[#5D6B6B]">
              <Info className="w-4 h-4 text-[#5D6B6B] shrink-0 mt-0.5" />
              <span>{equipmentAnalytics.telemetryNotice}</span>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* SECTION F: DAILY REPORT & AUDIT CONSISTENCY */}
      <Card>
        <CardHeader>
          <CardTitle>Daily Site Reporting Consistency & Field Proof</CardTitle>
          <div className="text-[11px] text-[#5D6B6B]">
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
          <div className="text-[11px] text-[#5D6B6B]">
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
