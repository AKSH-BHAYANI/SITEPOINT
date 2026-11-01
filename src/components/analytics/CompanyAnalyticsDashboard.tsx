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
  Boxes, 
  HardHat, 
  Truck, 
  Clock, 
  ArrowRight, 
  RefreshCw,
  TrendingUp,
  Layers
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

  // Progress chart data for SvgBarChart
  const progressChartData = siteComparisons.map((sc) => ({
    label: sc.siteCode || sc.siteName.slice(0, 8),
    progressPct: sc.progressPct,
    siteId: sc.siteId,
  }));

  // Task volume stacked bar data
  const taskStatusChartData = siteComparisons.map((sc) => ({
    label: sc.siteCode || sc.siteName.slice(0, 8),
    done: sc.doneTasks,
    pending: Math.max(0, sc.totalTasks - sc.doneTasks - sc.blockedTasks),
    blocked: sc.blockedTasks,
    siteId: sc.siteId,
  }));

  return (
    <div className="space-y-6 font-sans">
      {/* HEADER & PERIOD FILTER */}
      <div className="p-5 rounded-2xl bg-white border border-[#D5E5E5] shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5 text-xs text-[#5D6B6B]">
            <Building2 className="w-4 h-4 text-[#5D6B6B]" />
            <span className="font-semibold uppercase tracking-wider">Executive Multi-Site Intelligence</span>
            <span>·</span>
            <span className="font-mono text-[#5D6B6B] font-bold">{summaryKPIs.activeSites} Active Sites</span>
          </div>
          <h1 className="text-xl font-black text-[#2C3636] tracking-tight mt-1">
            Company-Wide Construction Portfolio Performance
          </h1>
          <div className="text-[11px] text-[#5D6B6B] mt-1 flex items-center gap-3">
            <span>Period: <strong className="text-[#2C3636]">{data.period.label} ({data.period.startDate} to {data.period.endDate})</strong></span>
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
            title="Refresh portfolio metrics"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin text-[#5D6B6B]' : ''}`} />
          </button>
        </div>
      </div>

      {/* PORTFOLIO SUMMARY KPI STRIP */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        <KPICard
          label="Portfolio Progress"
          value={`${summaryKPIs.companyProgressPct}%`}
          subtext={`${summaryKPIs.totalDoneTasks}/${summaryKPIs.totalTasks} total tasks`}
          variant="success"
          icon={<CheckCircle2 className="w-4 h-4" />}
        />
        <KPICard
          label="Active Sites"
          value={summaryKPIs.activeSites}
          subtext="Operational construction projects"
          variant="default"
          icon={<Building2 className="w-4 h-4" />}
        />
        <KPICard
          label="Total Tasks"
          value={summaryKPIs.totalTasks}
          subtext={`${Math.max(0, summaryKPIs.totalTasks - summaryKPIs.totalDoneTasks)} in-flight tasks`}
          variant="default"
          icon={<TrendingUp className="w-4 h-4" />}
        />
        <KPICard
          label="Blocked Items"
          value={summaryKPIs.totalBlockedTasks}
          subtext="Requiring management intervention"
          variant={summaryKPIs.totalBlockedTasks > 0 ? 'danger' : 'default'}
          icon={<AlertTriangle className="w-4 h-4" />}
        />
        <KPICard
          label="Deployed Workforce"
          value={summaryKPIs.totalWorkersDeployed}
          subtext="Active craft workers on site"
          variant="default"
          icon={<HardHat className="w-4 h-4" />}
        />
        <KPICard
          label="Critical Alerts"
          value={summaryKPIs.criticalAlertsCount}
          subtext="Urgent portfolio items requiring attention"
          variant={summaryKPIs.criticalAlertsCount > 0 ? 'danger' : 'default'}
          icon={<Boxes className="w-4 h-4" />}
        />
      </div>

      {/* COMPARATIVE CHARTS ROW */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Progress Comparison */}
        <Card>
          <CardHeader>
            <CardTitle>Site-Wise Completion Progress Percentage</CardTitle>
            <div className="text-[11px] text-[#5D6B6B]">Comparison of completed tasks across all project sites</div>
          </CardHeader>
          <CardContent>
            <SvgBarChart
              data={progressChartData}
              series={[
                { key: 'progressPct', label: 'Progress (%)', color: '#5D6B6B' }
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
            <div className="text-[11px] text-[#5D6B6B]">Done, pending, and blocked task volumes per project</div>
          </CardHeader>
          <CardContent>
            <SvgBarChart
              data={taskStatusChartData}
              series={[
                { key: 'done', label: 'Done', color: '#5D6B6B' },
                { key: 'pending', label: 'Pending', color: '#B0D7D8' },
                { key: 'blocked', label: 'Blocked', color: '#F7CBCA' },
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
            <div className="text-[11px] text-[#5D6B6B]">
              Click any site row to open its dedicated deep-dive performance dashboard
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-[#F1F7F7] text-[#5D6B6B] uppercase text-[10px] tracking-wider border-b border-[#D5E5E5] font-mono">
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
              <tbody className="divide-y divide-[#E5EDED] font-mono">
                {siteComparisons.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-8 text-center text-[#5D6B6B] font-sans">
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
                        className="hover:bg-[#F1F7F7] transition-colors cursor-pointer group"
                      >
                        <td className="py-3 px-3 font-sans">
                          <div className="font-bold text-[#2C3636] group-hover:text-[#5D6B6B] transition-colors flex items-center gap-1.5">
                            {sc.siteName}
                          </div>
                          <div className="text-[11px] text-[#5D6B6B] font-mono">
                            {sc.siteCode} · {sc.location}
                          </div>
                        </td>
                        <td className="py-3 px-3">
                          <span className={`text-[10px] uppercase font-bold ${
                            isArchived ? 'text-[#5D6B6B]' : 'text-[#5D6B6B]'
                          }`}>
                            {sc.status}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-right">
                          <span className="font-bold text-[#2C3636]">{sc.progressPct}%</span>
                        </td>
                        <td className="py-3 px-3 text-right">
                          <span className="text-[#2C3636] font-bold">{sc.doneTasks}</span>
                          <span className="text-[#5D6B6B]">/{sc.totalTasks}</span>
                        </td>
                        <td className="py-3 px-3 text-right">
                          {sc.blockedTasks > 0 ? (
                            <span className="text-[#C84B31] font-bold">{sc.blockedTasks} blk</span>
                          ) : sc.overdueTasks > 0 ? (
                            <span className="text-[#5D6B6B] font-bold">{sc.overdueTasks} od</span>
                          ) : (
                            <span className="text-[#5D6B6B]/50">0</span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right">
                          <span className="font-bold text-[#2C3636]">{sc.attendanceRatePct}%</span>
                          <span className="text-[10px] text-[#5D6B6B] block">({sc.activeWorkers} workers)</span>
                        </td>
                        <td className="py-3 px-3 text-right">
                          {sc.lowStockCount > 0 ? (
                            <span className="text-[#C84B31] font-bold">{sc.lowStockCount} items</span>
                          ) : (
                            <span className="text-[#5D6B6B] font-medium">Healthy</span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right">
                          {sc.breakdownEquipment > 0 ? (
                            <span className="text-[#C84B31] font-bold">{sc.breakdownEquipment} down</span>
                          ) : (
                            <span className="text-[#5D6B6B]">0</span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-center">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelectSite(sc.siteId);
                            }}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-bold text-white bg-[#5D6B6B] hover:bg-[#4A5757] shadow-2xs transition-all cursor-pointer"
                          >
                            <span>Inspect</span>
                            <ArrowRight className="w-3.5 h-3.5 text-white" />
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
