import React from 'react';
import { CompanyAnalyticsData, AnalyticsPeriodKey } from '../../types/analytics.ts';
import { KPICard } from './KPICard.tsx';
import { SvgBarChart } from './charts/SvgBarChart.tsx';
import { PeriodSelector } from './PeriodSelector.tsx';
import { Card, CardHeader, CardTitle, CardContent } from '../ui/Card.tsx';
import { 
  Building2, 
  CheckCircle2, 
  AlertTriangle, 
  HardHat, 
  Truck, 
  Boxes, 
  Clock, 
  ArrowRight, 
  RefreshCw 
} from 'lucide-react';

export interface CompanyAnalyticsDashboardProps {
  data: CompanyAnalyticsData;
  period: AnalyticsPeriodKey;
  onSelectPeriod: (period: AnalyticsPeriodKey, start?: string, end?: string) => void;
  onSelectSite: (siteId: string) => void;
  onRefresh: () => void;
  refreshing?: boolean;
}

export const CompanyAnalyticsDashboard: React.FC<CompanyAnalyticsDashboardProps> = ({
  data,
  period,
  onSelectPeriod,
  onSelectSite,
  onRefresh,
  refreshing = false,
}) => {
  const { summaryKPIs, siteComparisons, lastUpdated } = data;

  const updatedDate = new Date(lastUpdated);
  const formattedUpdateTime = updatedDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });

  // Progress comparison chart data
  const progressChartData = siteComparisons.map((sc) => ({
    label: sc.siteCode || sc.siteName,
    sublabel: `${sc.progressPct}%`,
    progressPct: sc.progressPct,
    siteId: sc.siteId,
  }));

  // Task status comparison by site
  const taskStatusChartData = siteComparisons.map((sc) => ({
    label: sc.siteCode || sc.siteName,
    done: sc.doneTasks,
    pending: sc.totalTasks - sc.doneTasks,
    blocked: sc.blockedTasks,
    siteId: sc.siteId,
  }));

  // Attendance comparison by site
  const attendanceChartData = siteComparisons.map((sc) => ({
    label: sc.siteCode || sc.siteName,
    attendanceRate: sc.attendanceRatePct,
    activeWorkers: sc.activeWorkers,
    siteId: sc.siteId,
  }));

  return (
    <div className="space-y-6">
      {/* HEADER & PERIOD FILTER */}
      <div className="p-5 rounded-xl bg-[#111613] border border-[#8CA98C]/15 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5 text-xs text-[#8CA98C]">
            <Building2 className="w-4 h-4 text-[#B08D57]" />
            <span className="font-semibold uppercase tracking-wider">Executive Multi-Site Intelligence</span>
            <span>·</span>
            <span className="font-mono text-[#A3D9A5]">{summaryKPIs.activeSites} Active Sites</span>
          </div>
          <h1 className="text-xl font-black text-[#F5F2EB] tracking-tight mt-1">
            Company-Wide Construction Portfolio Performance
          </h1>
          <div className="text-[11px] text-[#8CA98C] mt-1 flex items-center gap-3">
            <span>Period: <strong className="text-[#F5F2EB]">{data.period.label} ({data.period.startDate} to {data.period.endDate})</strong></span>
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
            className="p-2 rounded-lg bg-[#141C15] border border-[#8CA98C]/25 text-[#8CA98C] hover:text-[#F5F2EB] transition-colors cursor-pointer"
            title="Refresh portfolio metrics"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin text-[#B08D57]' : ''}`} />
          </button>
        </div>
      </div>

      {/* PORTFOLIO SUMMARY KPI STRIP */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        <KPICard
          label="Portfolio Progress"
          value={`${summaryKPIs.companyProgressPct}%`}
          subtext={`${summaryKPIs.totalDoneTasks}/${summaryKPIs.totalTasks} completed`}
          variant="success"
          icon={<CheckCircle2 className="w-4 h-4" />}
        />
        <KPICard
          label="Active Construction Sites"
          value={summaryKPIs.activeSites}
          subtext={`${summaryKPIs.archivedSites} archived`}
          variant="default"
          icon={<Building2 className="w-4 h-4" />}
        />
        <KPICard
          label="Deployed Workforce"
          value={summaryKPIs.totalWorkersDeployed}
          subtext={`${summaryKPIs.companyAttendanceRatePct}% attendance`}
          variant="default"
          icon={<HardHat className="w-4 h-4" />}
        />
        <KPICard
          label="Machinery Fleet"
          value={summaryKPIs.totalEquipmentFleet}
          subtext={`${summaryKPIs.equipmentInDisrepair} under repair`}
          variant={summaryKPIs.equipmentInDisrepair > 0 ? 'warning' : 'default'}
          icon={<Truck className="w-4 h-4" />}
        />
        <KPICard
          label="Critical Alerts"
          value={summaryKPIs.criticalAlertsCount}
          subtext="Issues across portfolio"
          variant={summaryKPIs.criticalAlertsCount > 0 ? 'amber' : 'default'}
          icon={<AlertTriangle className="w-4 h-4" />}
        />
        <KPICard
          label="Blocked Workstreams"
          value={summaryKPIs.totalBlockedTasks}
          subtext="Tasks in BLOCKED state"
          variant={summaryKPIs.totalBlockedTasks > 0 ? 'danger' : 'default'}
          icon={<Clock className="w-4 h-4" />}
        />
      </div>

      {/* COMPARATIVE CHARTS ROW */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Progress Comparison */}
        <Card>
          <CardHeader>
            <CardTitle>Site-Wise Completion Progress Percentage</CardTitle>
            <div className="text-[11px] text-[#8CA98C]">Comparison of completed tasks across all project sites</div>
          </CardHeader>
          <CardContent>
            <SvgBarChart
              data={progressChartData}
              series={[
                { key: 'progressPct', label: 'Progress (%)', color: '#A3D9A5' }
              ]}
              yAxisLabel="%"
              height={220}
              onBarClick={(item) => item.siteId && onSelectSite(item.siteId)}
            />
          </CardContent>
        </Card>

        {/* Task Status Distribution */}
        <Card>
          <CardHeader>
            <CardTitle>Task Execution Distribution by Site</CardTitle>
            <div className="text-[11px] text-[#8CA98C]">Done, pending, and blocked task volumes per project</div>
          </CardHeader>
          <CardContent>
            <SvgBarChart
              data={taskStatusChartData}
              series={[
                { key: 'done', label: 'Done', color: '#A3D9A5' },
                { key: 'pending', label: 'Pending', color: '#3E5A3F' },
                { key: 'blocked', label: 'Blocked', color: '#E07A5F' },
              ]}
              stacked={true}
              yAxisLabel="Tasks"
              height={220}
              onBarClick={(item) => item.siteId && onSelectSite(item.siteId)}
            />
          </CardContent>
        </Card>
      </div>

      {/* SITE-BY-SITE PERFORMANCE MATRIX TABLE */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Detailed Construction Sites Benchmark Matrix</CardTitle>
            <div className="text-[11px] text-[#8CA98C]">
              Click any site row to open its dedicated deep-dive performance dashboard
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-[#141C15] text-[#8CA98C] uppercase text-[10px] tracking-wider border-b border-[#8CA98C]/20 font-mono">
                <tr>
                  <th className="py-3 px-3">Site</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-3 text-right">Progress</th>
                  <th className="py-3 px-3 text-right">Tasks (Done/Total)</th>
                  <th className="py-3 px-3 text-right">Blocked / Overdue</th>
                  <th className="py-3 px-3 text-right">Workforce Turnout</th>
                  <th className="py-3 px-3 text-right">Low Stock</th>
                  <th className="py-3 px-3 text-right">Machinery Down</th>
                  <th className="py-3 px-3 text-center">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#8CA98C]/15 font-mono">
                {siteComparisons.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-8 text-center text-[#8CA98C] font-sans">
                      No construction sites found in this portfolio.
                    </td>
                  </tr>
                ) : (
                  siteComparisons.map((sc) => {
                    const isArchived = sc.status === 'archived';

                    return (
                      <tr
                        key={sc.siteId}
                        onClick={() => onSelectSite(sc.siteId)}
                        className="hover:bg-[#141C15]/50 transition-colors cursor-pointer group"
                      >
                        <td className="py-3 px-3 font-sans">
                          <div className="font-bold text-[#F5F2EB] group-hover:text-[#A3D9A5] transition-colors flex items-center gap-1.5">
                            {sc.siteName}
                          </div>
                          <div className="text-[11px] text-[#8CA98C] font-mono">
                            {sc.siteCode} · {sc.location}
                          </div>
                        </td>
                        <td className="py-3 px-3">
                          <span className={`text-[10px] uppercase font-bold ${
                            isArchived ? 'text-[#8CA98C]' : 'text-[#A3D9A5]'
                          }`}>
                            {sc.status}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-right">
                          <span className="font-bold text-[#F5F2EB]">{sc.progressPct}%</span>
                        </td>
                        <td className="py-3 px-3 text-right">
                          <span className="text-[#A3D9A5] font-bold">{sc.doneTasks}</span>
                          <span className="text-[#8CA98C]">/{sc.totalTasks}</span>
                        </td>
                        <td className="py-3 px-3 text-right">
                          {sc.blockedTasks > 0 ? (
                            <span className="text-[#E07A5F] font-bold">{sc.blockedTasks} blk</span>
                          ) : sc.overdueTasks > 0 ? (
                            <span className="text-[#B08D57] font-bold">{sc.overdueTasks} od</span>
                          ) : (
                            <span className="text-[#8CA98C]/50">0</span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right">
                          <span className="font-bold text-[#F5F2EB]">{sc.attendanceRatePct}%</span>
                          <span className="text-[10px] text-[#8CA98C] block">({sc.activeWorkers} workers)</span>
                        </td>
                        <td className="py-3 px-3 text-right">
                          {sc.lowStockCount > 0 ? (
                            <span className="text-[#E07A5F] font-bold">{sc.lowStockCount} items</span>
                          ) : (
                            <span className="text-[#A3D9A5]">Healthy</span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right">
                          {sc.breakdownEquipment > 0 ? (
                            <span className="text-[#C84B31] font-bold">{sc.breakdownEquipment} down</span>
                          ) : (
                            <span className="text-[#A3D9A5]">0</span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-center">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelectSite(sc.siteId);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#243625] text-[11px] font-semibold text-[#F5F2EB] hover:bg-[#3E5A3F] border border-[#8CA98C]/30 transition-all cursor-pointer"
                          >
                            <span>Inspect</span>
                            <ArrowRight className="w-3 h-3 text-[#A3D9A5]" />
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
};
