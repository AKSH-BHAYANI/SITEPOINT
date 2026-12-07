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
    icon: <AlertTriangle className="w-3.5 h-3.5 text-[#B91C1C]" />,
    bg: 'bg-[#FEF2F2]',
  }));

  return (
    <div className="space-y-5 text-[#0F172A]">
      {/* 1. HEADER */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-semibold tracking-tight text-[#0F172A]">
            {isBoss ? 'Company Dashboard' : userRole === 'project_manager' ? 'Project Operations' : 'Field Operations'}
          </h1>
          <p className="text-xs text-[#64748B] mt-0.5">
            {isBoss
              ? 'Multi-site construction operations at a glance.'
              : 'Assigned site progress, tasks, and field status.'}
          </p>
        </div>

        {/* Date Selector & Primary Action */}
        <div className="flex items-center space-x-2 self-start sm:self-auto shrink-0">
          <div className="relative">
            <button
              onClick={() => setPeriodMenuOpen(!periodMenuOpen)}
              className="inline-flex items-center space-x-2 px-3 py-1.5 rounded-lg border border-[#E2E8F0] bg-white text-[#0F172A] text-xs font-medium hover:bg-[#F8FAFC] cursor-pointer"
            >
              <Calendar className="w-3.5 h-3.5 text-[#64748B]" />
              <span>{period === '30d' ? 'Last 30 Days' : period === '7d' ? 'Last 7 Days' : 'Last 90 Days'}</span>
              <ChevronDown className="w-3.5 h-3.5 text-[#64748B]" />
            </button>

            {periodMenuOpen && (
              <>
                <div className="fixed inset-0 z-30" onClick={() => setPeriodMenuOpen(false)} />
                <div className="absolute right-0 mt-1 w-36 bg-white border border-[#E2E8F0] rounded-lg shadow-lg py-1 z-40 text-xs">
                  <button
                    onClick={() => { setPeriod('7d'); setPeriodMenuOpen(false); }}
                    className={`w-full text-left px-3 py-1.5 hover:bg-[#F8FAFC] text-[#0F172A] cursor-pointer ${period === '7d' ? 'font-semibold bg-[#F8FAFC]' : ''}`}
                  >
                    Last 7 Days
                  </button>
                  <button
                    onClick={() => { setPeriod('30d'); setPeriodMenuOpen(false); }}
                    className={`w-full text-left px-3 py-1.5 hover:bg-[#F8FAFC] text-[#0F172A] cursor-pointer ${period === '30d' ? 'font-semibold bg-[#F8FAFC]' : ''}`}
                  >
                    Last 30 Days
                  </button>
                  <button
                    onClick={() => { setPeriod('90d'); setPeriodMenuOpen(false); }}
                    className={`w-full text-left px-3 py-1.5 hover:bg-[#F8FAFC] text-[#0F172A] cursor-pointer ${period === '90d' ? 'font-semibold bg-[#F8FAFC]' : ''}`}
                  >
                    Last 90 Days
                  </button>
                </div>
              </>
            )}
          </div>

          <button
            onClick={() => onNavigateTab('analytics')}
            className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-[#0F172A] hover:bg-[#1E293B] text-white text-xs font-medium transition-colors cursor-pointer"
          >
            <TrendingUp className="w-3.5 h-3.5" />
            <span>Analytics</span>
          </button>
        </div>
      </div>

      {/* 2. TOP METRIC SUMMARY BAR */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {/* Card 1: Active Sites */}
        <div className="bg-white border border-[#E2E8F0] rounded-lg p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#64748B]">Active Sites</span>
            <Building2 className="w-4 h-4 text-[#94A3B8]" />
          </div>
          <div className="text-2xl font-semibold tabular-nums text-[#0F172A] mt-1.5">
            {activeSitesCount}
          </div>
          <p className="text-[11px] text-[#64748B] mt-1">
            {activeSitesCount === 0 ? 'No sites added' : `${activeSitesCount} active jobsites`}
          </p>
        </div>

        {/* Card 2: Overall Completion */}
        <div className="bg-white border border-[#E2E8F0] rounded-lg p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#64748B]">Overall Completion</span>
            <PieChart className="w-4 h-4 text-[#94A3B8]" />
          </div>
          <div className="text-2xl font-semibold tabular-nums text-[#0F172A] mt-1.5">
            {overallCompletionPct.toFixed(1)}%
          </div>
          <div className="w-full bg-[#F1F5F9] h-1.5 rounded-full overflow-hidden mt-2.5">
            <div 
              className="bg-[#1D4ED8] h-full rounded-full transition-all duration-500" 
              style={{ width: `${Math.min(100, Math.max(0, overallCompletionPct))}%` }}
            />
          </div>
        </div>

        {/* Card 3: Active Workforce */}
        <div className="bg-white border border-[#E2E8F0] rounded-lg p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#64748B]">Active Workforce</span>
            <Users className="w-4 h-4 text-[#94A3B8]" />
          </div>
          <div className="text-2xl font-semibold tabular-nums text-[#0F172A] mt-1.5">
            {activeWorkforceCount}
          </div>
          <p className="text-[11px] text-[#64748B] mt-1">
            {avgAttendanceRate > 0 ? `${avgAttendanceRate.toFixed(1)}% avg attendance` : 'No attendance logged today'}
          </p>
        </div>

        {/* Card 4: Critical Items */}
        <div className="bg-white border border-[#E2E8F0] rounded-lg p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#64748B]">Critical Items</span>
            <AlertTriangle className={`w-4 h-4 ${criticalItemsCount > 0 ? 'text-[#DC2626]' : 'text-[#94A3B8]'}`} />
          </div>
          <div className={`text-2xl font-semibold tabular-nums mt-1.5 ${criticalItemsCount > 0 ? 'text-[#B91C1C]' : 'text-[#0F172A]'}`}>
            {criticalItemsCount}
          </div>
          <p className="text-[11px] text-[#64748B] mt-1">
            {criticalItemsCount === 0 ? 'All clear' : 'Blocked / Low Stock'}
          </p>
        </div>
      </div>

      {/* 3. MIDDLE ROW: Site Progress Comparison + Task Distribution + Attention Required */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Panel 1: Site Progress Comparison */}
        <div className="lg:col-span-5 bg-white border border-[#E2E8F0] rounded-lg p-5 shadow-2xs flex flex-col justify-between">
          <div>
            <h3 className="text-sm font-bold text-[#0F172A]">Site Progress Comparison</h3>
            <p className="text-[11px] text-[#475569] mt-0.5 mb-5">Overall completion across active sites</p>

            {siteComparisons.length === 0 ? (
              <div className="p-8 rounded-lg bg-[#F8FAFC]/60 border border-[#E2E8F0] text-center space-y-1.5 my-auto">
                <Building2 className="w-6 h-6 text-[#475569] mx-auto opacity-50" />
                <p className="text-xs font-bold text-[#0F172A]">No active sites yet</p>
                <p className="text-[11px] text-[#475569]">Add your first construction jobsite to track site progress.</p>
                {isBoss && (
                  <button
                    onClick={() => onNavigateTab('sites')}
                    className="mt-2 inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-[#0F172A] hover:bg-[#1E293B] text-white text-xs font-medium transition-colors cursor-pointer"
                  >
                    <span>Create Jobsite</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-3.5">
                {siteComparisons.map((item) => (
                  <div key={item.name} className="flex items-center space-x-3 text-xs">
                    <span className="w-40 sm:w-44 font-medium text-[#0F172A] truncate">
                      {item.name}
                    </span>
                    <div className="flex-1 bg-[#F1F5F9] h-2 rounded-full overflow-hidden">
                      <div 
                        className="bg-[#1D4ED8] h-full rounded-full transition-all duration-500" 
                        style={{ width: `${Math.min(100, Math.max(0, item.progress))}%` }}
                      />
                    </div>
                    <span className="w-10 text-right font-semibold tabular-nums text-[#0F172A]">
                      {item.progress.toFixed(0)}%
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Panel 2: Task Distribution */}
        <div className="lg:col-span-4 bg-white border border-[#E2E8F0] rounded-lg p-5 shadow-2xs flex flex-col justify-between">
          <div>
            <h3 className="text-sm font-bold text-[#0F172A]">Task Distribution</h3>
            <p className="text-[11px] text-[#475569] mt-0.5 mb-4">Across active operational scope</p>

            {totalTasks === 0 ? (
              <div className="p-8 rounded-lg bg-[#F8FAFC]/60 border border-[#E2E8F0] text-center space-y-1.5 my-auto">
                <ClipboardList className="w-6 h-6 text-[#475569] mx-auto opacity-50" />
                <p className="text-xs font-bold text-[#0F172A]">No tasks created yet</p>
                <p className="text-[11px] text-[#475569]">Add tasks to active sites to monitor completion and distribution.</p>
                <button
                  onClick={() => onNavigateTab('tasks')}
                  className="mt-2 inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-[#F8FAFC] border border-[#E2E8F0] text-[#0F172A] text-xs font-bold transition-all shadow-2xs cursor-pointer"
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
                    <circle cx="50" cy="50" r="38" fill="none" stroke="#E2E8F0" strokeWidth="12" />
                    {donePct > 0 && (
                      <circle
                        cx="50"
                        cy="50"
                        r="38"
                        fill="none"
                        stroke="#16A34A"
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
                        stroke="#1D4ED8"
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
                        stroke="#94A3B8"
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
                        stroke="#DC2626"
                        strokeWidth="12"
                        strokeDasharray={`${(blockedPct / 100) * 238.76} 238.76`}
                        strokeDashoffset={`${-(((donePct + inProgressPct + todoPct) / 100) * 238.76)}`}
                      />
                    )}
                  </svg>

                  <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                    <span className="text-xl font-semibold tabular-nums text-[#0F172A] leading-none">{totalTasks}</span>
                    <span className="text-[9px] text-[#64748B] font-medium mt-0.5">Total Tasks</span>
                  </div>
                </div>

                {/* Legend */}
                <div className="space-y-2 text-xs flex-1 min-w-0 pl-1">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center space-x-1.5 text-[#0F172A] truncate">
                      <span className="w-2.5 h-2.5 rounded-full bg-[#16A34A] shrink-0" />
                      <span>Done</span>
                    </span>
                    <span className="font-semibold tabular-nums text-[#0F172A] pl-1">{donePct.toFixed(1)}% <span className="text-[#64748B] font-normal text-[11px]">({doneTasks})</span></span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="flex items-center space-x-1.5 text-[#0F172A] truncate">
                      <span className="w-2.5 h-2.5 rounded-full bg-[#1D4ED8] shrink-0" />
                      <span>In Progress</span>
                    </span>
                    <span className="font-semibold tabular-nums text-[#0F172A] pl-1">{inProgressPct.toFixed(1)}% <span className="text-[#64748B] font-normal text-[11px]">({inProgressTasks})</span></span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="flex items-center space-x-1.5 text-[#0F172A] truncate">
                      <span className="w-2.5 h-2.5 rounded-full bg-[#94A3B8] shrink-0" />
                      <span>To Do</span>
                    </span>
                    <span className="font-semibold tabular-nums text-[#0F172A] pl-1">{todoPct.toFixed(1)}% <span className="text-[#64748B] font-normal text-[11px]">({todoTasks})</span></span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="flex items-center space-x-1.5 text-[#0F172A] truncate">
                      <span className="w-2.5 h-2.5 rounded-full bg-[#DC2626] shrink-0" />
                      <span>Blocked</span>
                    </span>
                    <span className="font-semibold tabular-nums text-[#0F172A] pl-1">{blockedPct.toFixed(1)}% <span className="text-[#64748B] font-normal text-[11px]">({blockedTasks})</span></span>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Panel 3: Attention Required */}
        <div className="lg:col-span-3 bg-white border border-[#E2E8F0] rounded-lg p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-3.5">
              <h3 className="text-sm font-semibold text-[#0F172A]">Attention Required</h3>
              {criticalIssues.length > 0 && (
                <span className="px-1.5 py-0.5 rounded bg-[#FEF2F2] text-[#B91C1C] border border-[#FECACA] text-[10px] font-semibold tabular-nums">
                  {criticalIssues.length}
                </span>
              )}
            </div>

            {criticalIssues.length === 0 ? (
              <div className="p-4 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] text-center space-y-1 my-auto">
                <CheckCircle2 className="w-5 h-5 text-[#16A34A] mx-auto" />
                <p className="text-xs font-semibold text-[#0F172A]">All Operations Clear</p>
                <p className="text-[11px] text-[#64748B]">No blocked tasks, stock alerts, or equipment breakdowns.</p>
              </div>
            ) : (
              <div className="space-y-2">
                {criticalIssues.slice(0, 3).map((issue) => (
                  <div 
                    key={issue.id}
                    onClick={() => onNavigateTab(issue.linkTab)}
                    className="p-2.5 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] hover:border-[#CBD5E1] flex items-center justify-between transition-colors cursor-pointer"
                  >
                    <div className="flex items-center space-x-2.5 min-w-0">
                      <div className="w-7 h-7 rounded-lg bg-[#FEF2F2] border border-[#FECACA] flex items-center justify-center text-[#B91C1C] shrink-0">
                        {issue.type === 'low_stock' ? (
                          <Boxes className="w-3.5 h-3.5" />
                        ) : issue.type === 'equipment_down' ? (
                          <Truck className="w-3.5 h-3.5" />
                        ) : (
                          <AlertTriangle className="w-3.5 h-3.5" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[#0F172A] truncate">{issue.title}</p>
                        <p className="text-[10px] text-[#475569] truncate">{issue.subtitle}</p>
                      </div>
                    </div>
                    <ChevronRight className="w-3.5 h-3.5 text-[#475569] shrink-0" />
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
        <div className="lg:col-span-8 bg-white border border-[#E2E8F0] rounded-lg p-5 shadow-2xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between pb-3 border-b border-[#E2E8F0]">
              <div>
                <h3 className="text-sm font-bold text-[#0F172A]">Recent Tasks</h3>
                <p className="text-[11px] text-[#475569] mt-0.5">High priority and upcoming tasks</p>
              </div>
              <button
                onClick={() => onNavigateTab('tasks')}
                className="inline-flex items-center space-x-1 text-xs font-semibold text-[#475569] hover:text-[#0F172A] cursor-pointer"
              >
                <span>View All Tasks</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="overflow-x-auto mt-2">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E2E8F0] text-[#475569] font-semibold">
                    <th className="py-2.5 font-bold">Task</th>
                    <th className="py-2.5 font-bold">Site</th>
                    <th className="py-2.5 font-bold">Priority</th>
                    <th className="py-2.5 font-bold">Due Date</th>
                    <th className="py-2.5 font-bold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {recentTasks.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-[#475569]">
                        <ClipboardList className="w-6 h-6 mx-auto mb-1.5 opacity-40" />
                        <span className="font-semibold block text-xs">No tasks recorded yet</span>
                        <span className="text-[11px] text-[#475569]/80 block mt-0.5">Tasks created for active jobsites will appear here.</span>
                      </td>
                    </tr>
                  ) : (
                    recentTasks.map((t) => (
                      <tr key={t.id} className="hover:bg-[#F8FAFC]/50 transition-colors">
                        <td className="py-3 font-semibold text-[#0F172A] pr-2">
                          {t.title}
                        </td>
                        <td className="py-3 text-[#475569] pr-2">
                          {t.site}
                        </td>
                        <td className="py-2.5 pr-2">
                          {t.priority === 'HIGH' ? (
                            <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-medium bg-[#FEF2F2] text-[#B91C1C] border border-[#FECACA]">
                              High
                            </span>
                          ) : (
                            <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-medium bg-[#F1F5F9] text-[#475569] border border-[#E2E8F0]">
                              Medium
                            </span>
                          )}
                        </td>
                        <td className={`py-2.5 pr-2 text-xs tabular-nums ${t.isOverdue ? 'text-[#B91C1C] font-semibold' : 'text-[#64748B]'}`}>
                          {t.dueDate}
                        </td>
                        <td className="py-2.5">
                          {t.status === 'IN_PROGRESS' || t.status === 'in_progress' ? (
                            <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-medium bg-[#EFF6FF] text-[#1D4ED8] border border-[#BFDBFE]">
                              In Progress
                            </span>
                          ) : t.status === 'done' ? (
                            <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-medium bg-[#F0FDF4] text-[#15803D] border border-[#BBF7D0]">
                              Done
                            </span>
                          ) : (
                            <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-medium bg-[#F8FAFC] text-[#475569] border border-[#E2E8F0]">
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
        <div className="lg:col-span-4 bg-white border border-[#E2E8F0] rounded-lg p-5 shadow-2xs flex flex-col justify-between">
          <div>
            <h3 className="text-sm font-bold text-[#0F172A]">Site Activity</h3>
            <p className="text-[11px] text-[#475569] mt-0.5 mb-4">Latest updates across all sites</p>

            {activityItems.length === 0 ? (
              <div className="py-8 text-center text-[#475569] my-auto">
                <Clock className="w-6 h-6 mx-auto mb-1.5 opacity-40" />
                <span className="font-semibold block text-xs">No recent field activity</span>
                <span className="text-[11px] text-[#475569]/80 block mt-0.5">Daily reports, material transfers, and equipment logs will appear here.</span>
              </div>
            ) : (
              <div className="relative pl-6 space-y-5 before:absolute before:left-2.5 before:top-2 before:bottom-2 before:w-0.5 before:bg-[#E2E8F0]">
                {activityItems.map((item) => (
                  <div key={item.id} className="relative flex items-start space-x-3 text-xs">
                    <div className={`absolute -left-6 top-0.5 w-6 h-6 rounded-full ${item.bg} border border-[#E2E8F0] flex items-center justify-center shrink-0`}>
                      {item.icon}
                    </div>
                    <div className="min-w-0 pl-1">
                      <p className="font-bold text-[#0F172A] leading-tight">{item.title}</p>
                      <p className="text-[10px] text-[#475569] mt-0.5">{item.subtitle}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Subtle Platform Footer */}
      <div className="pt-2 border-t border-[#E2E8F0] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-[11px] text-[#64748B]">
        <span>SITEPOINT · Enterprise Construction Operations</span>
        <span>Multi-site telemetry &amp; field governance</span>
      </div>
    </div>
  );
};
