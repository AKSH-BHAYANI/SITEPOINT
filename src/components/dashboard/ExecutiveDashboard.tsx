import React, { useState, useEffect, useCallback } from 'react';
import { 
  Building2, 
  CheckCircle2, 
  AlertTriangle, 
  Boxes, 
  Truck, 
  Calendar, 
  Clock, 
  ChevronRight, 
  BarChart3, 
  ClipboardList, 
  TrendingUp, 
  Users, 
  Flame, 
  ArrowRight,
  FileText,
  PieChart,
  Check,
  ChevronDown
} from 'lucide-react';
import { UserRole } from '../../types/auth.ts';
import { useSite } from '../../contexts/SiteContext.tsx';
import { getSupabaseClient, getValidAuthToken } from '../../lib/supabase.ts';
import { SiteAnalyticsData, CompanyAnalyticsData } from '../../types/analytics.ts';

export interface ExecutiveDashboardProps {
  userRole: UserRole;
  userName?: string;
  companyName?: string;
  onNavigateTab: (tab: 'tasks' | 'sites' | 'materials' | 'resources' | 'analytics' | 'invitations') => void;
  onSelectSite?: (siteId: string) => void;
}

export const ExecutiveDashboard: React.FC<ExecutiveDashboardProps> = ({
  userRole,
  userName = 'Kishore Bhayani',
  companyName = 'Sarjan Construction',
  onNavigateTab,
  onSelectSite,
}) => {
  const { sites, selectedSiteId, setSelectedSiteId, isAllSites } = useSite();
  const isBoss = userRole === 'boss';

  const [period, setPeriod] = useState<'30d' | '7d' | '90d'>('30d');
  const [loading, setLoading] = useState<boolean>(false);
  const [periodMenuOpen, setPeriodMenuOpen] = useState<boolean>(false);

  // Live analytics data from backend
  const [siteData, setSiteData] = useState<SiteAnalyticsData | null>(null);
  const [companyData, setCompanyData] = useState<CompanyAnalyticsData | null>(null);

  const [recentTasks, setRecentTasks] = useState<Array<{
    id: string;
    title: string;
    site: string;
    priority: string;
    dueDate: string;
    isOverdue: boolean;
    status: string;
  }>>([]);

  const getAuthToken = async (): Promise<string | null> => {
    return await getValidAuthToken();
  };

  const effectiveSiteId = (selectedSiteId && selectedSiteId !== 'all') 
    ? selectedSiteId 
    : (sites[0]?.id || null);

  const fetchDashboardData = useCallback(async () => {
    setLoading(true);
    try {
      const token = await getAuthToken();
      if (!token) {
        setLoading(false);
        return;
      }

      const headers = {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      };

      if (isBoss && isAllSites) {
        const res = await fetch(`/api/analytics/company?period=${period}`, { headers });
        if (res.ok) {
          const data: CompanyAnalyticsData = await res.json();
          setCompanyData(data);
        }
      } else if (effectiveSiteId) {
        const res = await fetch(`/api/analytics/site/${effectiveSiteId}?period=${period}`, { headers });
        if (res.ok) {
          const data: SiteAnalyticsData = await res.json();
          setSiteData(data);
        }
      }

      // Fetch recent tasks for the active site scope
      const targetSiteId = effectiveSiteId || (sites[0]?.id || null);
      if (targetSiteId) {
        const tasksRes = await fetch(`/api/sites/${targetSiteId}/tasks`, { headers });
        if (tasksRes.ok) {
          const tasksData = await tasksRes.json();
          const mapped = (tasksData.tasks || []).slice(0, 4).map((t: any) => ({
            id: t.id,
            title: t.title,
            site: t.sites?.name || t.siteName || 'Current Site',
            priority: (t.priority || 'MEDIUM').toUpperCase(),
            dueDate: t.dueDate || 'No due date',
            isOverdue: Boolean(t.dueDate && new Date(t.dueDate) < new Date() && t.status !== 'done'),
            status: t.status,
          }));
          setRecentTasks(mapped);
        } else {
          setRecentTasks([]);
        }
      } else {
        setRecentTasks([]);
      }
    } catch (err: any) {
      console.warn('[SITEPOINT_DASHBOARD] Fetch warning:', err);
    } finally {
      setLoading(false);
    }
  }, [isBoss, isAllSites, effectiveSiteId, period, sites]);

  useEffect(() => {
    fetchDashboardData();
  }, [fetchDashboardData]);

  // Genuine company metrics derived strictly from tenant data
  const activeSitesCount = sites.filter(s => s.status === 'active').length;
  const overallCompletionPct = isBoss && isAllSites
    ? (companyData?.summaryKPIs?.companyProgressPct ?? 0)
    : (siteData?.kpiSummary?.overallProgressPct ?? 0);
  const activeWorkforceCount = isBoss && isAllSites
    ? (companyData?.summaryKPIs?.totalWorkersDeployed ?? 0)
    : (siteData?.kpiSummary?.activeWorkersOnSite ?? 0);
  const criticalItemsCount = isBoss && isAllSites
    ? (companyData?.summaryKPIs?.criticalAlertsCount ?? 0)
    : (siteData?.kpiSummary?.openAlertsCount ?? 0);
  const avgAttendanceRate = isBoss && isAllSites
    ? (companyData?.summaryKPIs?.companyAttendanceRatePct ?? 0)
    : (siteData?.kpiSummary?.todayAttendanceRatePct ?? 0);

  // Site progress comparison list (empty if new company / no data)
  const siteComparisons = isBoss && isAllSites && (companyData?.siteComparisons?.length || 0) > 0
    ? companyData!.siteComparisons.map(s => ({ name: s.siteName, progress: s.progressPct }))
    : sites.length > 0
    ? sites.map(s => ({
        name: s.name,
        progress: s.id === siteData?.siteInfo?.id ? (siteData?.kpiSummary?.overallProgressPct ?? 0) : 0,
      }))
    : [];

  // Real task distribution calculations
  const totalTasks = isBoss && isAllSites
    ? (companyData?.summaryKPIs?.totalTasks ?? 0)
    : (siteData?.kpiSummary?.totalTasks ?? 0);
  const doneTasks = isBoss && isAllSites
    ? (companyData?.summaryKPIs?.totalDoneTasks ?? 0)
    : (siteData?.kpiSummary?.doneTasks ?? 0);
  const blockedTasks = isBoss && isAllSites
    ? (companyData?.summaryKPIs?.totalBlockedTasks ?? 0)
    : (siteData?.kpiSummary?.blockedTasks ?? 0);
  const inProgressTasks = isBoss && isAllSites
    ? (companyData?.siteComparisons?.reduce((acc, s) => acc + (s.inProgressTasks || 0), 0) ?? 0)
    : (siteData?.progressAnalytics?.statusBreakdown?.inProgress ?? 0);
  const todoTasks = Math.max(0, totalTasks - doneTasks - inProgressTasks - blockedTasks);

  const donePct = totalTasks > 0 ? (doneTasks / totalTasks) * 100 : 0;
  const inProgressPct = totalTasks > 0 ? (inProgressTasks / totalTasks) * 100 : 0;
  const todoPct = totalTasks > 0 ? (todoTasks / totalTasks) * 100 : 0;
  const blockedPct = totalTasks > 0 ? (blockedTasks / totalTasks) * 100 : 0;

  // Real critical issues
  const criticalIssues = siteData?.issuesAndAlerts?.criticalIssues || [];

  // Real activity items derived from site telemetry
  const activityItems = (siteData?.equipmentAnalytics?.recentBreakdowns || []).slice(0, 3).map(b => ({
    id: b.id,
    title: `Breakdown: ${b.equipmentName}`,
    subtitle: `${b.code ? `${b.code} · ` : ''}${b.type || 'Maintenance'} · ${b.date}`,
    icon: <AlertTriangle className="w-3.5 h-3.5 text-[#C84B31]" />,
    bg: 'bg-[#FCF1F1]',
  }));

  return (
    <div className="space-y-5 text-[#2C3636]">
      {/* 1. HEADER */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-1">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#2C3636]">
            Company Dashboard
          </h1>
          <p className="text-xs text-[#5D6B6B] mt-0.5">
            Multi-site construction operations at a glance.
          </p>
        </div>

        {/* Date Selector & Primary Action */}
        <div className="flex items-center space-x-2.5 self-start sm:self-auto shrink-0">
          <div className="relative">
            <button
              onClick={() => setPeriodMenuOpen(!periodMenuOpen)}
              className="inline-flex items-center space-x-2 px-3 py-1.5 rounded-xl border border-[#D5E5E5] bg-white text-[#2C3636] text-xs font-semibold shadow-2xs hover:bg-[#F1F7F7] cursor-pointer"
            >
              <Calendar className="w-3.5 h-3.5 text-[#5D6B6B]" />
              <span>{period === '30d' ? 'Last 30 Days' : period === '7d' ? 'Last 7 Days' : 'Last 90 Days'}</span>
              <ChevronDown className="w-3.5 h-3.5 text-[#5D6B6B]" />
            </button>

            {periodMenuOpen && (
              <>
                <div className="fixed inset-0 z-30" onClick={() => setPeriodMenuOpen(false)} />
                <div className="absolute right-0 mt-1 w-36 bg-white border border-[#D5E5E5] rounded-xl shadow-lg py-1 z-40 text-xs">
                  <button
                    onClick={() => { setPeriod('7d'); setPeriodMenuOpen(false); }}
                    className="w-full text-left px-3 py-1.5 hover:bg-[#F1F7F7] text-[#2C3636]"
                  >
                    Last 7 Days
                  </button>
                  <button
                    onClick={() => { setPeriod('30d'); setPeriodMenuOpen(false); }}
                    className="w-full text-left px-3 py-1.5 hover:bg-[#F1F7F7] text-[#2C3636] font-semibold"
                  >
                    Last 30 Days
                  </button>
                  <button
                    onClick={() => { setPeriod('90d'); setPeriodMenuOpen(false); }}
                    className="w-full text-left px-3 py-1.5 hover:bg-[#F1F7F7] text-[#2C3636]"
                  >
                    Last 90 Days
                  </button>
                </div>
              </>
            )}
          </div>

          <button
            onClick={() => onNavigateTab('analytics')}
            className="inline-flex items-center space-x-2 px-3.5 py-1.5 rounded-xl bg-[#5D6B6B] hover:bg-[#4D5A5A] text-white text-xs font-bold transition-all shadow-2xs cursor-pointer"
          >
            <TrendingUp className="w-3.5 h-3.5" />
            <span>Company Analytics</span>
          </button>
        </div>
      </div>

      {/* 2. TOP 4 METRIC KPI CARDS */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Card 1: Active Sites */}
        <div className="bg-white border border-[#D5E5E5] rounded-2xl p-4 shadow-2xs flex items-center space-x-3.5">
          <div className="w-12 h-12 rounded-2xl bg-[#FCF1F1] border border-[#F7CBCA] flex items-center justify-center shrink-0">
            <Building2 className="w-5 h-5 text-[#C84B31]" />
          </div>
          <div className="min-w-0 flex-1">
            <span className="text-xs font-bold text-[#5D6B6B] block">Active Sites</span>
            <span className="text-2xl font-black text-[#2C3636] leading-none mt-1 block">
              {activeSitesCount}
            </span>
            <span className="text-[11px] text-[#5D6B6B] mt-1.5 block">
              {activeSitesCount === 0 ? 'No sites added' : `${activeSitesCount} active jobsites`}
            </span>
          </div>
        </div>

        {/* Card 2: Overall Completion */}
        <div className="bg-white border border-[#D5E5E5] rounded-2xl p-4 shadow-2xs flex items-center space-x-3.5">
          <div className="w-12 h-12 rounded-2xl bg-[#F1F7F7] border border-[#D5E5E5] flex items-center justify-center shrink-0">
            <PieChart className="w-5 h-5 text-[#5D6B6B]" />
          </div>
          <div className="min-w-0 flex-1">
            <span className="text-xs font-bold text-[#5D6B6B] block">Overall Completion</span>
            <span className="text-2xl font-black text-[#2C3636] leading-none mt-1 block">
              {overallCompletionPct.toFixed(1)}%
            </span>
            <div className="w-36 max-w-full bg-[#E5EDED] h-2 rounded-full overflow-hidden mt-2.5">
              <div 
                className="bg-[#5D6B6B] h-full rounded-full transition-all duration-500" 
                style={{ width: `${Math.min(100, Math.max(0, overallCompletionPct))}%` }}
              />
            </div>
          </div>
        </div>

        {/* Card 3: Active Workforce */}
        <div className="bg-white border border-[#D5E5E5] rounded-2xl p-4 shadow-2xs flex items-center space-x-3.5">
          <div className="w-12 h-12 rounded-2xl bg-[#E8F4F4] border border-[#B0D7D8] flex items-center justify-center shrink-0">
            <Users className="w-5 h-5 text-[#5D6B6B]" />
          </div>
          <div className="min-w-0 flex-1">
            <span className="text-xs font-bold text-[#5D6B6B] block">Active Workforce</span>
            <span className="text-2xl font-black text-[#2C3636] leading-none mt-1 block">
              {activeWorkforceCount}
            </span>
            <span className="text-[11px] text-[#5D6B6B] mt-1.5 block">
              {avgAttendanceRate > 0 ? `${avgAttendanceRate.toFixed(1)}% avg attendance` : 'No attendance logged today'}
            </span>
          </div>
        </div>

        {/* Card 4: Critical Items */}
        <div className="bg-white border border-[#D5E5E5] rounded-2xl p-4 shadow-2xs flex items-center space-x-3.5">
          <div className="w-12 h-12 rounded-2xl bg-[#E8F4F4] border border-[#D5E5E5] flex items-center justify-center shrink-0">
            <AlertTriangle className="w-5 h-5 text-[#5D6B6B]" />
          </div>
          <div className="min-w-0 flex-1">
            <span className="text-xs font-bold text-[#5D6B6B] block">Critical Items</span>
            <span className="text-2xl font-black text-[#2C3636] leading-none mt-1 block">
              {criticalItemsCount}
            </span>
            <span className="text-[11px] text-[#5D6B6B] mt-1.5 block">
              {criticalItemsCount === 0 ? 'All clear' : 'Blocked / Low Stock'}
            </span>
          </div>
        </div>
      </div>

      {/* 3. MIDDLE ROW: Site Progress Comparison + Task Distribution + Attention Required */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Panel 1: Site Progress Comparison */}
        <div className="lg:col-span-5 bg-white border border-[#D5E5E5] rounded-2xl p-5 shadow-2xs flex flex-col justify-between">
          <div>
            <h3 className="text-sm font-bold text-[#2C3636]">Site Progress Comparison</h3>
            <p className="text-[11px] text-[#5D6B6B] mt-0.5 mb-5">Overall completion across active sites</p>

            {siteComparisons.length === 0 ? (
              <div className="p-8 rounded-xl bg-[#F1F7F7]/60 border border-[#D5E5E5] text-center space-y-1.5 my-auto">
                <Building2 className="w-6 h-6 text-[#5D6B6B] mx-auto opacity-50" />
                <p className="text-xs font-bold text-[#2C3636]">No active sites yet</p>
                <p className="text-[11px] text-[#5D6B6B]">Add your first construction jobsite to track site progress.</p>
                {isBoss && (
                  <button
                    onClick={() => onNavigateTab('sites')}
                    className="mt-2 inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-xl bg-[#5D6B6B] hover:bg-[#4D5A5A] text-white text-xs font-bold transition-all shadow-2xs cursor-pointer"
                  >
                    <span>Create Jobsite</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-4">
                {siteComparisons.map((item) => (
                  <div key={item.name} className="flex items-center space-x-3 text-xs">
                    <span className="w-44 font-semibold text-[#2C3636] truncate">
                      {item.name}
                    </span>
                    <div className="flex-1 bg-[#E5EDED] h-3 rounded-full overflow-hidden">
                      <div 
                        className="bg-[#719495] h-full rounded-full transition-all duration-500" 
                        style={{ width: `${Math.min(100, Math.max(0, item.progress))}%` }}
                      />
                    </div>
                    <span className="w-9 text-right font-bold text-[#2C3636]">
                      {item.progress.toFixed(0)}%
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Panel 2: Task Distribution */}
        <div className="lg:col-span-4 bg-white border border-[#D5E5E5] rounded-2xl p-5 shadow-2xs flex flex-col justify-between">
          <div>
            <h3 className="text-sm font-bold text-[#2C3636]">Task Distribution</h3>
            <p className="text-[11px] text-[#5D6B6B] mt-0.5 mb-4">Across active operational scope</p>

            {totalTasks === 0 ? (
              <div className="p-8 rounded-xl bg-[#F1F7F7]/60 border border-[#D5E5E5] text-center space-y-1.5 my-auto">
                <ClipboardList className="w-6 h-6 text-[#5D6B6B] mx-auto opacity-50" />
                <p className="text-xs font-bold text-[#2C3636]">No tasks created yet</p>
                <p className="text-[11px] text-[#5D6B6B]">Add tasks to active sites to monitor completion and distribution.</p>
                <button
                  onClick={() => onNavigateTab('tasks')}
                  className="mt-2 inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-xl bg-white hover:bg-[#F1F7F7] border border-[#D5E5E5] text-[#2C3636] text-xs font-bold transition-all shadow-2xs cursor-pointer"
                >
                  <span>Go to Tasks</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-2">
                {/* SVG Donut Chart with Dynamic Circumference */}
                <div className="relative w-32 h-32 flex items-center justify-center shrink-0">
                  <svg className="w-full h-full -rotate-90" viewBox="0 0 100 100">
                    <circle cx="50" cy="50" r="38" fill="none" stroke="#E5EDED" strokeWidth="12" />
                    {donePct > 0 && (
                      <circle
                        cx="50"
                        cy="50"
                        r="38"
                        fill="none"
                        stroke="#5D6B6B"
                        strokeWidth="12"
                        strokeDasharray={`${(donePct / 100) * 238.76} 238.76`}
                        strokeDashoffset="0"
                      />
                    )}
                    {inProgressPct > 0 && (
                      <circle
                        cx="50"
                        cy="50"
                        r="38"
                        fill="none"
                        stroke="#719495"
                        strokeWidth="12"
                        strokeDasharray={`${(inProgressPct / 100) * 238.76} 238.76`}
                        strokeDashoffset={`${-((donePct / 100) * 238.76)}`}
                      />
                    )}
                    {todoPct > 0 && (
                      <circle
                        cx="50"
                        cy="50"
                        r="38"
                        fill="none"
                        stroke="#B0D7D8"
                        strokeWidth="12"
                        strokeDasharray={`${(todoPct / 100) * 238.76} 238.76`}
                        strokeDashoffset={`${-(((donePct + inProgressPct) / 100) * 238.76)}`}
                      />
                    )}
                    {blockedPct > 0 && (
                      <circle
                        cx="50"
                        cy="50"
                        r="38"
                        fill="none"
                        stroke="#F7CBCA"
                        strokeWidth="12"
                        strokeDasharray={`${(blockedPct / 100) * 238.76} 238.76`}
                        strokeDashoffset={`${-(((donePct + inProgressPct + todoPct) / 100) * 238.76)}`}
                      />
                    )}
                  </svg>

                  <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                    <span className="text-xl font-black text-[#2C3636] leading-none">{totalTasks}</span>
                    <span className="text-[9px] text-[#5D6B6B] font-medium mt-0.5">Total Tasks</span>
                  </div>
                </div>

                {/* Legend */}
                <div className="space-y-2 text-xs flex-1 min-w-0 pl-1">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center space-x-1.5 text-[#2C3636] truncate">
                      <span className="w-2.5 h-2.5 rounded-full bg-[#5D6B6B] shrink-0" />
                      <span>Done</span>
                    </span>
                    <span className="font-semibold text-[#2C3636] pl-1">{donePct.toFixed(1)}% <span className="text-[#5D6B6B] font-normal text-[11px]">({doneTasks})</span></span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="flex items-center space-x-1.5 text-[#2C3636] truncate">
                      <span className="w-2.5 h-2.5 rounded-full bg-[#719495] shrink-0" />
                      <span>In Progress</span>
                    </span>
                    <span className="font-semibold text-[#2C3636] pl-1">{inProgressPct.toFixed(1)}% <span className="text-[#5D6B6B] font-normal text-[11px]">({inProgressTasks})</span></span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="flex items-center space-x-1.5 text-[#2C3636] truncate">
                      <span className="w-2.5 h-2.5 rounded-full bg-[#B0D7D8] shrink-0" />
                      <span>To Do</span>
                    </span>
                    <span className="font-semibold text-[#2C3636] pl-1">{todoPct.toFixed(1)}% <span className="text-[#5D6B6B] font-normal text-[11px]">({todoTasks})</span></span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="flex items-center space-x-1.5 text-[#2C3636] truncate">
                      <span className="w-2.5 h-2.5 rounded-full bg-[#F7CBCA] shrink-0" />
                      <span>Blocked</span>
                    </span>
                    <span className="font-semibold text-[#2C3636] pl-1">{blockedPct.toFixed(1)}% <span className="text-[#5D6B6B] font-normal text-[11px]">({blockedTasks})</span></span>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Panel 3: Attention Required (Soft pastel pink card) */}
        <div className="lg:col-span-3 bg-[#FDF6F6] border border-[#F7CBCA] rounded-2xl p-5 shadow-2xs flex flex-col justify-between">
          <div>
            <div className="flex items-center space-x-2 mb-3.5">
              <AlertTriangle className="w-4 h-4 text-[#C84B31]" />
              <h3 className="text-sm font-bold text-[#2C3636]">Attention Required</h3>
            </div>

            {criticalIssues.length === 0 ? (
              <div className="p-4 rounded-xl bg-white border border-[#F7CBCA]/50 text-center space-y-1.5 my-auto shadow-2xs">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 mx-auto" />
                <p className="text-xs font-bold text-[#2C3636]">All Operations Clear</p>
                <p className="text-[11px] text-[#5D6B6B]">No blocked tasks, stock depletion alerts, or equipment breakdowns detected.</p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {criticalIssues.slice(0, 3).map((issue) => (
                  <div 
                    key={issue.id}
                    onClick={() => onNavigateTab(issue.linkTab)}
                    className="p-2.5 rounded-xl bg-white border border-[#F7CBCA]/50 hover:border-[#F7CBCA] flex items-center justify-between transition-all cursor-pointer shadow-2xs"
                  >
                    <div className="flex items-center space-x-2.5 min-w-0">
                      <div className="w-7 h-7 rounded-lg bg-[#FCF1F1] border border-[#F7CBCA] flex items-center justify-center text-[#C84B31] shrink-0">
                        {issue.type === 'low_stock' ? (
                          <Boxes className="w-3.5 h-3.5" />
                        ) : issue.type === 'equipment_down' ? (
                          <Truck className="w-3.5 h-3.5" />
                        ) : (
                          <AlertTriangle className="w-3.5 h-3.5" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[#2C3636] truncate">{issue.title}</p>
                        <p className="text-[10px] text-[#5D6B6B] truncate">{issue.subtitle}</p>
                      </div>
                    </div>
                    <ChevronRight className="w-3.5 h-3.5 text-[#5D6B6B] shrink-0" />
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 4. BOTTOM ROW: Recent Tasks + Site Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left: Recent Tasks Table */}
        <div className="lg:col-span-8 bg-white border border-[#D5E5E5] rounded-2xl p-5 shadow-2xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between pb-3 border-b border-[#E5EDED]">
              <div>
                <h3 className="text-sm font-bold text-[#2C3636]">Recent Tasks</h3>
                <p className="text-[11px] text-[#5D6B6B] mt-0.5">High priority and upcoming tasks</p>
              </div>
              <button
                onClick={() => onNavigateTab('tasks')}
                className="inline-flex items-center space-x-1 text-xs font-semibold text-[#5D6B6B] hover:text-[#2C3636] cursor-pointer"
              >
                <span>View All Tasks</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="overflow-x-auto mt-2">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E5EDED] text-[#5D6B6B] font-semibold">
                    <th className="py-2.5 font-bold">Task</th>
                    <th className="py-2.5 font-bold">Site</th>
                    <th className="py-2.5 font-bold">Priority</th>
                    <th className="py-2.5 font-bold">Due Date</th>
                    <th className="py-2.5 font-bold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5EDED]">
                  {recentTasks.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-[#5D6B6B]">
                        <ClipboardList className="w-6 h-6 mx-auto mb-1.5 opacity-40" />
                        <span className="font-semibold block text-xs">No tasks recorded yet</span>
                        <span className="text-[11px] text-[#5D6B6B]/80 block mt-0.5">Tasks created for active jobsites will appear here.</span>
                      </td>
                    </tr>
                  ) : (
                    recentTasks.map((t) => (
                      <tr key={t.id} className="hover:bg-[#F1F7F7]/50 transition-colors">
                        <td className="py-3 font-semibold text-[#2C3636] pr-2">
                          {t.title}
                        </td>
                        <td className="py-3 text-[#5D6B6B] pr-2">
                          {t.site}
                        </td>
                        <td className="py-3 pr-2">
                          {t.priority === 'HIGH' ? (
                            <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#FCF1F1] text-[#C84B31] border border-[#F7CBCA]">
                              <Flame className="w-3 h-3 text-[#C84B31]" />
                              <span>High</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#E8F4F4] text-[#5D6B6B] border border-[#B0D7D8]">
                              <Flame className="w-3 h-3 text-[#5D6B6B]" />
                              <span>Medium</span>
                            </span>
                          )}
                        </td>
                        <td className={`py-3 pr-2 text-xs ${t.isOverdue ? 'text-[#C84B31] font-bold' : 'text-[#5D6B6B]'}`}>
                          {t.dueDate}
                        </td>
                        <td className="py-3">
                          {t.status === 'IN_PROGRESS' || t.status === 'in_progress' ? (
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[#E8F4F4] text-[#5D6B6B] border border-[#B0D7D8]">
                              In Progress
                            </span>
                          ) : t.status === 'done' ? (
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[#E8F4F4] text-[#5D6B6B] border border-[#B0D7D8]">
                              Done
                            </span>
                          ) : (
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[#F1F7F7] text-[#5D6B6B] border border-[#D5E5E5]">
                              To Do
                            </span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Right: Site Activity */}
        <div className="lg:col-span-4 bg-white border border-[#D5E5E5] rounded-2xl p-5 shadow-2xs flex flex-col justify-between">
          <div>
            <h3 className="text-sm font-bold text-[#2C3636]">Site Activity</h3>
            <p className="text-[11px] text-[#5D6B6B] mt-0.5 mb-4">Latest updates across all sites</p>

            {activityItems.length === 0 ? (
              <div className="py-8 text-center text-[#5D6B6B] my-auto">
                <Clock className="w-6 h-6 mx-auto mb-1.5 opacity-40" />
                <span className="font-semibold block text-xs">No recent field activity</span>
                <span className="text-[11px] text-[#5D6B6B]/80 block mt-0.5">Daily reports, material transfers, and equipment logs will appear here.</span>
              </div>
            ) : (
              <div className="relative pl-6 space-y-5 before:absolute before:left-2.5 before:top-2 before:bottom-2 before:w-0.5 before:bg-[#E5EDED]">
                {activityItems.map((item) => (
                  <div key={item.id} className="relative flex items-start space-x-3 text-xs">
                    <div className={`absolute -left-6 top-0.5 w-6 h-6 rounded-full ${item.bg} border border-[#D5E5E5] flex items-center justify-center shrink-0`}>
                      {item.icon}
                    </div>
                    <div className="min-w-0 pl-1">
                      <p className="font-bold text-[#2C3636] leading-tight">{item.title}</p>
                      <p className="text-[10px] text-[#5D6B6B] mt-0.5">{item.subtitle}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Creator Credit Card */}
      <div className="bg-white border border-[#D5E5E5] rounded-2xl p-5 sm:p-6 shadow-2xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 transition-all hover:border-[#B0D7D8]">
        <div className="flex items-center space-x-3.5">
          <div className="w-11 h-11 rounded-xl bg-[#F1F7F7] border border-[#D5E5E5] p-1.5 flex items-center justify-center shrink-0">
            <img
              src="/assets/sitepoint-logo-circular.png"
              alt="SITEPOINT"
              className="w-full h-full object-contain"
            />
          </div>
          <div>
            <p className="text-sm sm:text-base font-bold text-[#2C3636] flex items-center gap-1.5">
              Built with <span className="text-[#C84B31] inline-block select-none">❤️</span> by Aksh Bhayani
            </p>
            <p className="text-xs sm:text-sm text-[#5D6B6B] font-medium mt-0.5">
              Founder &amp; Creator of SITEPOINT
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 self-start sm:self-auto">
          <span className="inline-flex items-center px-3 py-1.5 rounded-xl text-xs font-semibold bg-[#F1F7F7] text-[#5D6B6B] border border-[#D5E5E5]">
            Enterprise Construction Platform
          </span>
        </div>
      </div>
    </div>
  );
};
