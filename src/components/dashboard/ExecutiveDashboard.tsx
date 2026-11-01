import React, { useState, useEffect, useCallback } from 'react';
import { 
  Building2, 
  CheckCircle2, 
  AlertTriangle, 
  AlertOctagon, 
  Boxes, 
  HardHat, 
  Truck, 
  Calendar, 
  Clock, 
  ArrowUpRight, 
  ChevronRight, 
  RefreshCw, 
  BarChart3, 
  ClipboardList, 
  TrendingUp, 
  Users, 
  Flame, 
  MapPin, 
  ArrowRight,
  ShieldAlert
} from 'lucide-react';
import { UserRole } from '../../types/auth.ts';
import { useSite } from '../../contexts/SiteContext.tsx';
import { getSupabaseClient } from '../../lib/supabase.ts';
import { SiteAnalyticsData, CompanyAnalyticsData } from '../../types/analytics.ts';
import { SvgLineChart } from '../analytics/charts/SvgLineChart.tsx';
import { SvgDonutChart } from '../analytics/charts/SvgDonutChart.tsx';
import { SvgBarChart } from '../analytics/charts/SvgBarChart.tsx';

export interface ExecutiveDashboardProps {
  userRole: UserRole;
  userName?: string;
  companyName?: string;
  onNavigateTab: (tab: 'tasks' | 'sites' | 'materials' | 'resources' | 'analytics' | 'invitations') => void;
  onSelectSite?: (siteId: string) => void;
}

export const ExecutiveDashboard: React.FC<ExecutiveDashboardProps> = ({
  userRole,
  userName = 'User',
  companyName = 'Company',
  onNavigateTab,
  onSelectSite,
}) => {
  const { sites, selectedSiteId, setSelectedSiteId, isAllSites, selectedSite } = useSite();
  const isBoss = userRole === 'boss';
  const isPM = userRole === 'project_manager';
  const isSE = userRole === 'site_engineer';

  const [period, setPeriod] = useState<'7d' | '30d' | '90d'>('30d');
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  // Analytics data
  const [siteData, setSiteData] = useState<SiteAnalyticsData | null>(null);
  const [companyData, setCompanyData] = useState<CompanyAnalyticsData | null>(null);

  // Helper for auth bearer token
  const getAuthToken = async (): Promise<string | null> => {
    const supabase = getSupabaseClient();
    if (!supabase) return null;
    const { data: { session } } = await supabase.auth.getSession();
    return session?.access_token || null;
  };

  // Determine target site ID for single-site views
  const effectiveSiteId = (selectedSiteId && selectedSiteId !== 'all') 
    ? selectedSiteId 
    : (sites[0]?.id || null);

  const fetchDashboardData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await getAuthToken();
      if (!token) {
        setError('Authentication session missing.');
        setLoading(false);
        return;
      }

      if (isBoss && isAllSites) {
        // Fetch company-wide analytics
        const res = await fetch(`/api/analytics/company?period=${period}`, {
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err.error || `HTTP ${res.status}: Failed to load company dashboard`);
        }
        const data: CompanyAnalyticsData = await res.json();
        setCompanyData(data);
        setSiteData(null);
      } else if (effectiveSiteId) {
        // Fetch site-specific analytics
        const res = await fetch(`/api/analytics/site/${effectiveSiteId}?period=${period}`, {
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err.error || `HTTP ${res.status}: Failed to load site analytics`);
        }
        const data: SiteAnalyticsData = await res.json();
        setSiteData(data);
        setCompanyData(null);
      }
    } catch (err: any) {
      console.error('[SITEPOINT_DASHBOARD] Fetch error:', err);
      setError(err?.message || 'Failed to load live dashboard metrics.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [isBoss, isAllSites, effectiveSiteId, period]);

  useEffect(() => {
    fetchDashboardData();
  }, [fetchDashboardData]);

  const handleRefresh = () => {
    setRefreshing(true);
    fetchDashboardData();
  };

  return (
    <div className="space-y-6">
      {/* 1. COMPACT PAGE HEADER & CONTEXT CONTROLS */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-4 border-b border-[#8CA98C]/15">
        <div>
          <div className="flex items-center space-x-2 text-[11px] font-semibold tracking-wider text-[#8CA98C] uppercase">
            <span className="flex items-center space-x-1">
              <Building2 className="w-3.5 h-3.5 text-[#B08D57]" />
              <span>{companyName}</span>
            </span>
            <span>·</span>
            <span className="text-[#D9C7A3]">
              {isBoss ? 'Executive Command' : isPM ? 'Project Operations' : 'Field Operations'}
            </span>
            {selectedSite && !isAllSites && (
              <>
                <span>·</span>
                <span className="font-mono text-[#A3D9A5] bg-[#141C15] px-1.5 py-0.5 rounded border border-[#8CA98C]/20">
                  {selectedSite.code}
                </span>
              </>
            )}
          </div>
          <h1 className="text-xl sm:text-2xl font-black text-[#F5F2EB] tracking-tight mt-1">
            {isBoss && isAllSites
              ? 'Company Performance Intelligence'
              : `${selectedSite?.name || 'Construction Site'} Overview`}
          </h1>
          <p className="text-xs text-[#8CA98C] mt-0.5">
            {isBoss && isAllSites
              ? 'Multi-site construction portfolio analytics, cross-site resource allocation & risk telemetry.'
              : isPM
              ? 'Operational site progress, workforce turnout, critical milestones, and supply chain status.'
              : 'Field task execution queue, daily reporting compliance, and safety & material alerts.'}
          </p>
        </div>

        {/* Date Filter & Quick Actions */}
        <div className="flex items-center space-x-2 self-start sm:self-auto shrink-0">
          <div className="bg-[#111613] p-1 rounded-lg border border-[#8CA98C]/20 flex items-center space-x-1 text-xs">
            {(['7d', '30d', '90d'] as const).map((p) => (
              <button
                key={p}
                onClick={() => setPeriod(p)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                  period === p
                    ? 'bg-[#3E5A3F] text-[#F5F2EB] shadow-xs'
                    : 'text-[#8CA98C] hover:text-[#F5F2EB]'
                }`}
              >
                {p.toUpperCase()}
              </button>
            ))}
          </div>

          <button
            onClick={handleRefresh}
            disabled={refreshing || loading}
            title="Refresh live metrics"
            className="p-2 rounded-lg bg-[#111613] hover:bg-[#161D18] border border-[#8CA98C]/20 text-[#8CA98C] hover:text-[#F5F2EB] transition-colors cursor-pointer disabled:opacity-40"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin text-[#B08D57]' : ''}`} />
          </button>

          <button
            onClick={() => onNavigateTab('analytics')}
            className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-[#B08D57] hover:bg-[#C29D64] text-[#0B0F0D] text-xs font-bold transition-all shadow-xs cursor-pointer"
          >
            <BarChart3 className="w-3.5 h-3.5" />
            <span>Deep Analytics</span>
          </button>
        </div>
      </div>

      {/* ERROR STATE */}
      {error && (
        <div className="p-3.5 rounded-xl bg-[#4A181A]/40 border border-[#991B1B]/40 text-[#FCA5A5] text-xs flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <AlertTriangle className="w-4 h-4 text-[#EF4444] shrink-0" />
            <span>{error}</span>
          </div>
          <button
            onClick={handleRefresh}
            className="px-2.5 py-1 rounded bg-[#EF4444]/20 hover:bg-[#EF4444]/30 text-xs font-semibold cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {/* LOADING STATE */}
      {loading && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 animate-pulse">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 rounded-xl bg-[#111613] border border-[#8CA98C]/15 p-4" />
          ))}
        </div>
      )}

      {/* 2. SOPHISTICATED KPI CARDS (LINEAR / STRIPE STYLE) */}
      {!loading && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          {/* KPI 1: Overall Progress */}
          <div className="p-4 rounded-xl bg-[#111613] border border-[#8CA98C]/15 hover:border-[#8CA98C]/30 transition-all flex flex-col justify-between shadow-xs">
            <div className="flex items-start justify-between">
              <span className="text-[11px] font-semibold text-[#8CA98C] uppercase tracking-wider">
                {isBoss && isAllSites ? 'Portfolio Progress' : 'Site Progress'}
              </span>
              <div className="w-7 h-7 rounded-lg bg-[#182319] border border-[#8CA98C]/20 flex items-center justify-center text-[#A3D9A5]">
                <TrendingUp className="w-3.5 h-3.5" />
              </div>
            </div>
            <div className="mt-2">
              <div className="text-2xl sm:text-3xl font-black font-mono tracking-tight text-[#F5F2EB]">
                {isBoss && isAllSites
                  ? `${companyData?.summaryKPIs.companyProgressPct ?? 0}%`
                  : `${siteData?.kpiSummary.overallProgressPct ?? 0}%`}
              </div>
              <div className="mt-1 flex items-center space-x-1.5 text-[11px] text-[#8CA98C]">
                <span className="w-1.5 h-1.5 rounded-full bg-[#A3D9A5]" />
                <span>
                  {isBoss && isAllSites
                    ? `${companyData?.siteComparisons.length ?? 0} active sites`
                    : `${siteData?.kpiSummary.doneTasks ?? 0} of ${siteData?.kpiSummary.totalTasks ?? 0} tasks done`}
                </span>
              </div>
            </div>
          </div>

          {/* KPI 2: Task Execution & Velocity */}
          <div className="p-4 rounded-xl bg-[#111613] border border-[#8CA98C]/15 hover:border-[#8CA98C]/30 transition-all flex flex-col justify-between shadow-xs">
            <div className="flex items-start justify-between">
              <span className="text-[11px] font-semibold text-[#8CA98C] uppercase tracking-wider">
                Task Execution
              </span>
              <div className="w-7 h-7 rounded-lg bg-[#182319] border border-[#8CA98C]/20 flex items-center justify-center text-[#D9C7A3]">
                <ClipboardList className="w-3.5 h-3.5" />
              </div>
            </div>
            <div className="mt-2">
              <div className="text-2xl sm:text-3xl font-black font-mono tracking-tight text-[#F5F2EB]">
                {isBoss && isAllSites
                  ? `${companyData?.summaryKPIs.totalDoneTasks ?? 0} / ${companyData?.summaryKPIs.totalTasks ?? 0}`
                  : `${siteData?.kpiSummary.doneTasks ?? 0} / ${siteData?.kpiSummary.totalTasks ?? 0}`}
              </div>
              <div className="mt-1 flex items-center space-x-1.5 text-[11px] text-[#8CA98C]">
                {((isBoss && isAllSites ? companyData?.summaryKPIs.totalBlockedTasks : siteData?.kpiSummary.blockedTasks) || 0) > 0 ? (
                  <span className="text-[#EF4444] flex items-center space-x-1">
                    <AlertOctagon className="w-3 h-3" />
                    <span>
                      {(isBoss && isAllSites ? companyData?.summaryKPIs.totalBlockedTasks : siteData?.kpiSummary.blockedTasks)} blocked
                    </span>
                  </span>
                ) : (
                  <span className="text-[#A3D9A5] flex items-center space-x-1">
                    <CheckCircle2 className="w-3 h-3" />
                    <span>0 blocked tasks</span>
                  </span>
                )}
                <span>·</span>
                <span>
                  {(isBoss && isAllSites
                    ? (companyData?.summaryKPIs.totalTasks ?? 0) - (companyData?.summaryKPIs.totalDoneTasks ?? 0)
                    : siteData?.kpiSummary.pendingTasks) || 0} active
                </span>
              </div>
            </div>
          </div>

          {/* KPI 3: Workforce Turnout */}
          <div className="p-4 rounded-xl bg-[#111613] border border-[#8CA98C]/15 hover:border-[#8CA98C]/30 transition-all flex flex-col justify-between shadow-xs">
            <div className="flex items-start justify-between">
              <span className="text-[11px] font-semibold text-[#8CA98C] uppercase tracking-wider">
                Workforce Turnout
              </span>
              <div className="w-7 h-7 rounded-lg bg-[#182319] border border-[#8CA98C]/20 flex items-center justify-center text-[#B08D57]">
                <Users className="w-3.5 h-3.5" />
              </div>
            </div>
            <div className="mt-2">
              <div className="text-2xl sm:text-3xl font-black font-mono tracking-tight text-[#F5F2EB]">
                {isBoss && isAllSites
                  ? `${companyData?.summaryKPIs.totalWorkersDeployed ?? 0}`
                  : `${siteData?.kpiSummary.activeWorkersOnSite ?? 0}`}
              </div>
              <div className="mt-1 flex items-center space-x-1.5 text-[11px] text-[#8CA98C]">
                <span>
                  {isBoss && isAllSites
                    ? `${companyData?.summaryKPIs.companyAttendanceRatePct ?? 0}% avg attendance`
                    : `${siteData?.kpiSummary.todayAttendanceRatePct ?? 0}% attendance rate`}
                </span>
                <span>·</span>
                <span>
                  {siteData?.workforceAnalytics.totalRegisteredWorkers ?? 0} registered
                </span>
              </div>
            </div>
          </div>

          {/* KPI 4: Equipment & Critical Alerts */}
          <div className="p-4 rounded-xl bg-[#111613] border border-[#8CA98C]/15 hover:border-[#8CA98C]/30 transition-all flex flex-col justify-between shadow-xs">
            <div className="flex items-start justify-between">
              <span className="text-[11px] font-semibold text-[#8CA98C] uppercase tracking-wider">
                Operational Alerts
              </span>
              <div className={`w-7 h-7 rounded-lg flex items-center justify-center border ${
                ((isBoss && isAllSites ? companyData?.summaryKPIs.criticalAlertsCount : siteData?.kpiSummary.openAlertsCount) || 0) > 0
                  ? 'bg-[#4A181A]/40 border-[#EF4444]/40 text-[#EF4444]'
                  : 'bg-[#182319] border-[#8CA98C]/20 text-[#A3D9A5]'
              }`}>
                <ShieldAlert className="w-3.5 h-3.5" />
              </div>
            </div>
            <div className="mt-2">
              <div className="text-2xl sm:text-3xl font-black font-mono tracking-tight text-[#F5F2EB]">
                {isBoss && isAllSites
                  ? `${companyData?.summaryKPIs.criticalAlertsCount ?? 0}`
                  : `${siteData?.kpiSummary.openAlertsCount ?? 0}`}
              </div>
              <div className="mt-1 flex items-center space-x-1.5 text-[11px] text-[#8CA98C]">
                <span>
                  {isBoss && isAllSites
                    ? `${companyData?.summaryKPIs.totalEquipmentFleet ?? 0} equipment fleet`
                    : `${siteData?.kpiSummary.activeEquipmentCount ?? 0} equipment active`}
                </span>
                <span>·</span>
                <span className={((isBoss && isAllSites ? companyData?.summaryKPIs.equipmentInDisrepair : siteData?.kpiSummary.equipmentInDisrepairCount) || 0) > 0 ? 'text-[#EF4444] font-bold' : ''}>
                  {(isBoss && isAllSites ? companyData?.summaryKPIs.equipmentInDisrepair : siteData?.kpiSummary.equipmentInDisrepairCount) || 0} breakdown
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 3. MAIN ANALYTICS & OPERATIONAL SPLIT AREA */}
      {!loading && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* Main Visual Progress Chart (2 Cols) */}
          <div className="lg:col-span-2 p-5 rounded-xl bg-[#111613] border border-[#8CA98C]/15 shadow-xs flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between pb-3 border-b border-[#8CA98C]/10">
                <div>
                  <h3 className="text-sm font-bold text-[#F5F2EB] flex items-center space-x-2">
                    <TrendingUp className="w-4 h-4 text-[#A3D9A5]" />
                    <span>Progress & Completion Velocity</span>
                  </h3>
                  <p className="text-[11px] text-[#8CA98C] mt-0.5">
                    Cumulative milestone completion over the selected {period.toUpperCase()} period.
                  </p>
                </div>
                <button
                  onClick={() => onNavigateTab('analytics')}
                  className="text-xs text-[#B08D57] hover:text-[#D9C7A3] font-semibold flex items-center space-x-1 cursor-pointer"
                >
                  <span>Detailed View</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="mt-4">
                {isBoss && isAllSites && companyData ? (
                  <SvgBarChart
                    data={companyData.siteComparisons.map((sc) => ({
                      label: sc.siteCode || sc.siteName,
                      doneTasks: sc.doneTasks,
                      totalTasks: sc.totalTasks,
                    }))}
                    series={[
                      { key: 'doneTasks', label: 'Done Tasks', color: '#A3D9A5' },
                      { key: 'totalTasks', label: 'Total Tasks', color: '#3E5A3F' },
                    ]}
                    yAxisLabel="Tasks"
                    height={220}
                  />
                ) : siteData && siteData.progressAnalytics.dailyCompletionTrend.length > 0 ? (
                  <SvgLineChart
                    data={siteData.progressAnalytics.dailyCompletionTrend}
                    series={[
                      { key: 'cumulativeDone', label: 'Cumulative Completed Tasks', color: '#A3D9A5' },
                      { key: 'completed', label: 'Daily Completed', color: '#B08D57' },
                    ]}
                    height={220}
                    yAxisLabel="Tasks"
                  />
                ) : (
                  <div className="h-48 flex items-center justify-center text-xs text-[#8CA98C]">
                    No historical progress trend points recorded for this window.
                  </div>
                )}
              </div>
            </div>

            {/* Quick Summary Footnote */}
            <div className="mt-4 pt-3 border-t border-[#8CA98C]/10 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#8CA98C]">
              <span>Data source: Verified atomic database records</span>
              <div className="flex items-center space-x-3">
                <span className="flex items-center space-x-1">
                  <span className="w-2 h-2 rounded-full bg-[#A3D9A5]" />
                  <span>Completed</span>
                </span>
                <span className="flex items-center space-x-1">
                  <span className="w-2 h-2 rounded-full bg-[#3E5A3F]" />
                  <span>In Progress</span>
                </span>
                <span className="flex items-center space-x-1">
                  <span className="w-2 h-2 rounded-full bg-[#EF4444]" />
                  <span>Blocked</span>
                </span>
              </div>
            </div>
          </div>

          {/* Right Column: Task Status & Operational Distribution (1 Col) */}
          <div className="p-5 rounded-xl bg-[#111613] border border-[#8CA98C]/15 shadow-xs flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between pb-3 border-b border-[#8CA98C]/10">
                <h3 className="text-sm font-bold text-[#F5F2EB] flex items-center space-x-2">
                  <CheckCircle2 className="w-4 h-4 text-[#D9C7A3]" />
                  <span>Task Breakdown</span>
                </h3>
                <span className="text-[10px] text-[#8CA98C] font-mono uppercase">
                  {period.toUpperCase()}
                </span>
              </div>

              <div className="mt-4 flex flex-col items-center">
                {isBoss && isAllSites && companyData ? (
                  <SvgDonutChart
                    segments={[
                      { label: 'Done', value: companyData.summaryKPIs.totalDoneTasks, color: '#A3D9A5' },
                      { label: 'Pending', value: Math.max(0, companyData.summaryKPIs.totalTasks - companyData.summaryKPIs.totalDoneTasks - companyData.summaryKPIs.totalBlockedTasks), color: '#3E5A3F' },
                      { label: 'Blocked', value: companyData.summaryKPIs.totalBlockedTasks, color: '#EF4444' },
                    ]}
                    centerValue={String(companyData.summaryKPIs.totalTasks)}
                    centerLabel="Total Tasks"
                    size={180}
                  />
                ) : siteData ? (
                  <SvgDonutChart
                    segments={[
                      { label: 'Done', value: siteData.progressAnalytics.statusBreakdown.done, color: '#A3D9A5' },
                      { label: 'In Progress', value: siteData.progressAnalytics.statusBreakdown.inProgress, color: '#3E5A3F' },
                      { label: 'Todo', value: siteData.progressAnalytics.statusBreakdown.todo, color: '#8CA98C' },
                      { label: 'Blocked', value: siteData.progressAnalytics.statusBreakdown.blocked, color: '#EF4444' },
                    ]}
                    centerValue={String(siteData.kpiSummary.totalTasks)}
                    centerLabel="Total Tasks"
                    size={180}
                  />
                ) : (
                  <div className="h-40 flex items-center justify-center text-xs text-[#8CA98C]">
                    No task metrics available.
                  </div>
                )}
              </div>
            </div>

            <div className="mt-4 pt-3 border-t border-[#8CA98C]/10">
              <button
                onClick={() => onNavigateTab('tasks')}
                className="w-full py-2 px-3 rounded-lg bg-[#182319] hover:bg-[#202E21] border border-[#8CA98C]/20 text-[#D9C7A3] text-xs font-semibold flex items-center justify-center space-x-1.5 transition-colors cursor-pointer"
              >
                <span>Open Task Management</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 4. OPERATIONAL ACTIVITY & PENDING ACTIONS QUEUE */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Urgent Action Items & Bottlenecks */}
        <div className="p-5 rounded-xl bg-[#111613] border border-[#8CA98C]/15 shadow-xs">
          <div className="flex items-center justify-between pb-3 border-b border-[#8CA98C]/10">
            <h3 className="text-sm font-bold text-[#F5F2EB] flex items-center space-x-2">
              <AlertTriangle className="w-4 h-4 text-[#EF4444]" />
              <span>Critical Operational Alerts</span>
            </h3>
            <span className="text-[11px] text-[#8CA98C]">Requires Immediate Action</span>
          </div>

          <div className="mt-3.5 space-y-2.5">
            {/* Low stock alerts or breakdown alerts */}
            {siteData?.materialAnalytics.lowStockItems && siteData.materialAnalytics.lowStockItems.length > 0 ? (
              siteData.materialAnalytics.lowStockItems.map((mat) => (
                <div
                  key={mat.id}
                  className="p-3 rounded-lg bg-[#161D18] border border-[#B08D57]/30 flex items-center justify-between text-xs"
                >
                  <div className="flex items-center space-x-2.5">
                    <Boxes className="w-4 h-4 text-[#B08D57] shrink-0" />
                    <div>
                      <span className="font-bold text-[#F5F2EB]">{mat.name}</span>
                      <p className="text-[11px] text-[#8CA98C]">
                        Current Stock: <strong className="text-[#D9C7A3]">{mat.currentStock} {mat.unit}</strong>
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={() => onNavigateTab('materials')}
                    className="px-2.5 py-1 rounded bg-[#B08D57]/20 hover:bg-[#B08D57]/30 text-[#D9C7A3] text-[11px] font-semibold cursor-pointer"
                  >
                    Restock
                  </button>
                </div>
              ))
            ) : (siteData?.kpiSummary.blockedTasks || 0) > 0 ? (
              <div className="p-3 rounded-lg bg-[#4A181A]/30 border border-[#991B1B]/40 flex items-center justify-between text-xs">
                <div className="flex items-center space-x-2.5">
                  <AlertOctagon className="w-4 h-4 text-[#EF4444] shrink-0" />
                  <div>
                    <span className="font-bold text-[#FCA5A5]">
                      {siteData?.kpiSummary.blockedTasks} Blocked Task{siteData?.kpiSummary.blockedTasks !== 1 ? 's' : ''}
                    </span>
                    <p className="text-[11px] text-[#8CA98C]">
                      Work is stalled pending inspection or supply clearance.
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => onNavigateTab('tasks')}
                  className="px-2.5 py-1 rounded bg-[#EF4444]/20 hover:bg-[#EF4444]/30 text-[#FCA5A5] text-[11px] font-semibold cursor-pointer"
                >
                  Inspect Tasks
                </button>
              </div>
            ) : (
              <div className="p-6 rounded-lg bg-[#161D18] border border-[#8CA98C]/10 text-center text-xs text-[#8CA98C]">
                <CheckCircle2 className="w-6 h-6 text-[#A3D9A5] mx-auto mb-2" />
                <span className="font-semibold text-[#F5F2EB] block">No critical bottlenecks reported</span>
                <span>All active material inventories and task pipelines are running within nominal parameters.</span>
              </div>
            )}

            {/* Equipment Breakdown Warning if any */}
            {(siteData?.equipmentAnalytics.breakdownEquipment || 0) > 0 && (
              <div className="p-3 rounded-lg bg-[#4A181A]/30 border border-[#991B1B]/40 flex items-center justify-between text-xs">
                <div className="flex items-center space-x-2.5">
                  <Truck className="w-4 h-4 text-[#EF4444] shrink-0" />
                  <div>
                    <span className="font-bold text-[#FCA5A5]">
                      {siteData?.equipmentAnalytics.breakdownEquipment} Equipment Breakdown
                    </span>
                    <p className="text-[11px] text-[#8CA98C]">
                      Machinery reported broken down on active site.
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => onNavigateTab('resources')}
                  className="px-2.5 py-1 rounded bg-[#EF4444]/20 hover:bg-[#EF4444]/30 text-[#FCA5A5] text-[11px] font-semibold cursor-pointer"
                >
                  View Equipment
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Construction Sites Quick Portfolio (Boss / PM) or Daily Activity Log (SE) */}
        <div className="p-5 rounded-xl bg-[#111613] border border-[#8CA98C]/15 shadow-xs">
          <div className="flex items-center justify-between pb-3 border-b border-[#8CA98C]/10">
            <h3 className="text-sm font-bold text-[#F5F2EB] flex items-center space-x-2">
              <Building2 className="w-4 h-4 text-[#B08D57]" />
              <span>{isBoss || isPM ? 'Accessible Construction Sites' : 'Site Reporting Consistency'}</span>
            </h3>
            <button
              onClick={() => onNavigateTab('sites')}
              className="text-xs text-[#B08D57] hover:text-[#D9C7A3] font-semibold cursor-pointer"
            >
              All Sites
            </button>
          </div>

          <div className="mt-3.5 space-y-2">
            {sites.slice(0, 4).map((s) => (
              <div
                key={s.id}
                onClick={() => {
                  if (onSelectSite) onSelectSite(s.id);
                  setSelectedSiteId(s.id);
                }}
                className={`p-3 rounded-lg border transition-all cursor-pointer flex items-center justify-between ${
                  selectedSiteId === s.id
                    ? 'bg-[#182319] border-[#A3D9A5]/40 text-[#F5F2EB]'
                    : 'bg-[#161D18] border-[#8CA98C]/15 hover:border-[#8CA98C]/30 text-[#8CA98C]'
                }`}
              >
                <div className="flex items-center space-x-3 min-w-0">
                  <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border ${
                    selectedSiteId === s.id
                      ? 'bg-[#3E5A3F] border-[#A3D9A5]/40 text-[#A3D9A5]'
                      : 'bg-[#111613] border-[#8CA98C]/20 text-[#8CA98C]'
                  }`}>
                    <Building2 className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center space-x-2">
                      <span className="font-bold text-[#F5F2EB] text-xs truncate">{s.name}</span>
                      {s.code && (
                        <span className="font-mono text-[10px] text-[#A3D9A5] bg-[#111613] px-1.5 py-0.2 rounded border border-[#8CA98C]/20">
                          {s.code}
                        </span>
                      )}
                    </div>
                    {s.location && (
                      <p className="text-[11px] text-[#8CA98C] truncate flex items-center space-x-1 mt-0.5">
                        <MapPin className="w-3 h-3 text-[#8CA98C]/60" />
                        <span>{s.location}</span>
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center space-x-2 shrink-0">
                  <span className={`text-[10px] font-semibold uppercase px-2 py-0.5 rounded ${
                    s.status === 'active'
                      ? 'bg-[#3E5A3F]/40 text-[#A3D9A5] border border-[#A3D9A5]/30'
                      : 'bg-[#111613] text-[#8CA98C] border border-[#8CA98C]/20'
                  }`}>
                    {s.status}
                  </span>
                  <ChevronRight className="w-4 h-4 text-[#8CA98C]" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
