import React, { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Building2, 
  CheckCircle2, 
  AlertTriangle, 
  Calendar, 
  BarChart3, 
  ClipboardList, 
  TrendingUp, 
  Users, 
  ArrowUpRight,
  Check,
  ChevronDown,
  MoreVertical,
  SlidersHorizontal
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

  const openTasksCount = Math.max(0, totalTasks - doneTasks);
  const doneRadius = 40;
  const inProgressRadius = 31;
  const openRadius = 22;
  const ringCircumference = (r: number) => 2 * Math.PI * r;

  // Area trend points derived from real site dailyCompletionTrend or siteComparisons
  const areaPoints: Array<{ label: string; value: number }> =
    siteData?.progressAnalytics?.dailyCompletionTrend && siteData.progressAnalytics.dailyCompletionTrend.length > 0
      ? siteData.progressAnalytics.dailyCompletionTrend.slice(-6).map((d) => ({
          label: d.label || d.date.slice(5),
          value: Number(d.cumulativeDone ?? d.completed ?? 0),
        }))
      : siteComparisons.length > 0
      ? siteComparisons.slice(0, 5).map((s) => ({
          label: s.name.length > 8 ? `${s.name.slice(0, 8)}…` : s.name,
          value: s.progress,
        }))
      : [
          { label: 'W1', value: 0 },
          { label: 'W2', value: Math.round(overallCompletionPct * 0.4) },
          { label: 'W3', value: Math.round(overallCompletionPct * 0.7) },
          { label: 'Now', value: Math.round(overallCompletionPct) },
        ];

  const maxAreaVal = Math.max(100, ...areaPoints.map((p) => p.value));
  const svgW = 280;
  const svgH = 120;
  const padX = 12;
  const padY = 14;
  const coords = areaPoints.map((pt, idx) => {
    const x =
      areaPoints.length <= 1
        ? svgW / 2
        : padX + (idx / (areaPoints.length - 1)) * (svgW - padX * 2);
    const y = svgH - padY - (Math.max(0, pt.value) / maxAreaVal) * (svgH - padY * 2);
    return { x, y, ...pt };
  });
  const linePath = coords.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(' ');
  const areaPath = coords.length > 0
    ? `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${(svgH - padY).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(svgH - padY).toFixed(1)} Z`
    : '';
  const highlightPoint = coords[Math.max(0, coords.length - 1)];

  // Combined alerts + breakdown activity for bottom-right table
  const combinedAlerts = [
    ...criticalIssues.map((issue) => ({
      id: issue.id,
      title: issue.title,
      category: issue.type === 'low_stock' ? 'Inventory' : issue.type === 'equipment_down' ? 'Equipment' : 'Task',
      subtitle: issue.subtitle,
      status: issue.type === 'low_stock' ? 'Low Stock' : 'Attention',
      statusColor: 'text-[#DC2626]',
      linkTab: issue.linkTab,
    })),
    ...activityItems.map((act) => ({
      id: act.id,
      title: act.title,
      category: 'Equipment',
      subtitle: act.subtitle,
      status: 'Maintenance',
      statusColor: 'text-[#D97706]',
      linkTab: 'resources' as const,
    })),
  ].slice(0, 5);

  return (
    <div className="space-y-4 text-[#111827]">
      {/* 1. COMPACT CONTROLS BAR (Date Range, Period, Filter, Analytics) */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="xl:hidden">
          <h1 className="text-lg font-semibold text-[#111827] tracking-tight">
            Welcome {userName.split(' ')[0]}!
          </h1>
          <p className="text-xs text-[#6B7280]">
            {isBoss ? 'Company Operations Overview' : userRole === 'project_manager' ? 'Project Operations' : 'Field Operations'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 ml-auto">
          <div className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-lg border border-[#EAECEF] bg-white text-xs font-medium text-[#374151]">
            <Calendar className="w-3.5 h-3.5 text-[#6B7280]" />
            <span>{period === '7d' ? '7 Days' : period === '30d' ? '30 Days' : '90 Days'}</span>
          </div>

          <div className="relative">
            <button
              onClick={() => setPeriodMenuOpen(!periodMenuOpen)}
              className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-lg border border-[#EAECEF] bg-white text-[#111827] text-xs font-medium hover:bg-[#F9FAFB] cursor-pointer transition-all active:scale-[0.97]"
            >
              <span>{period === '30d' ? 'Monthly' : period === '7d' ? 'Weekly' : 'Quarterly'}</span>
              <ChevronDown className={`w-3.5 h-3.5 text-[#6B7280] transition-transform duration-150 ${periodMenuOpen ? 'rotate-180' : ''}`} />
            </button>

            <AnimatePresence>
              {periodMenuOpen && (
                <>
                  <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.12 }}
                    className="fixed inset-0 z-30"
                    onClick={() => setPeriodMenuOpen(false)}
                  />
                  <motion.div
                    initial={{ opacity: 0, y: -6, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -4, scale: 0.97 }}
                    transition={{ duration: 0.15, ease: [0.16, 1, 0.3, 1] }}
                    className="absolute right-0 mt-1 w-36 bg-white border border-[#EAECEF] rounded-lg shadow-lg py-1 z-40 text-xs origin-top-right"
                  >
                    <button
                      onClick={() => { setPeriod('7d'); setPeriodMenuOpen(false); }}
                      className={`w-full text-left px-3 py-1.5 hover:bg-[#F9FAFB] text-[#111827] cursor-pointer transition-colors ${period === '7d' ? 'font-semibold bg-[#F3F4F6]' : ''}`}
                    >
                      Weekly (7d)
                    </button>
                    <button
                      onClick={() => { setPeriod('30d'); setPeriodMenuOpen(false); }}
                      className={`w-full text-left px-3 py-1.5 hover:bg-[#F9FAFB] text-[#111827] cursor-pointer transition-colors ${period === '30d' ? 'font-semibold bg-[#F3F4F6]' : ''}`}
                    >
                      Monthly (30d)
                    </button>
                    <button
                      onClick={() => { setPeriod('90d'); setPeriodMenuOpen(false); }}
                      className={`w-full text-left px-3 py-1.5 hover:bg-[#F9FAFB] text-[#111827] cursor-pointer transition-colors ${period === '90d' ? 'font-semibold bg-[#F3F4F6]' : ''}`}
                    >
                      Quarterly (90d)
                    </button>
                  </motion.div>
                </>
              )}
            </AnimatePresence>
          </div>

          <button
            onClick={() => onNavigateTab('sites')}
            className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-lg border border-[#EAECEF] bg-white text-[#111827] text-xs font-medium hover:bg-[#F9FAFB] cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-[#6B7280]" />
            <span>Sites</span>
          </button>

          <button
            onClick={() => onNavigateTab('analytics')}
            className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-lg border border-[#EAECEF] bg-white text-[#111827] text-xs font-medium hover:bg-[#F9FAFB] cursor-pointer"
          >
            <TrendingUp className="w-3.5 h-3.5 text-[#4F46E5]" />
            <span>Analytics</span>
          </button>
        </div>
      </div>

      {/* 2. TOP 4 KPI SUMMARY CARDS (Orlando ERP Style) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Card 1: Workforce */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, delay: 0.03, ease: [0.16, 1, 0.3, 1] }}
          onClick={() => onNavigateTab('resources')}
          className="bg-white border border-[#EAECEF] rounded-xl p-4 hover:border-[#D1D5DB] hover:shadow-xs cursor-pointer animate-hover-lift group"
        >
          <div className="flex items-center space-x-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#FFF7ED] border border-[#FFEDD5] flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-105">
              <Users className="w-4 h-4 text-[#EA580C]" />
            </div>
            <span className="text-2xl font-semibold tabular-nums text-[#111827] leading-none">
              {activeWorkforceCount}
            </span>
          </div>
          <p className="text-xs font-medium text-[#4B5563] mt-2.5">Active Workforce</p>
          <p className="text-[11px] text-[#059669] mt-2 flex items-center gap-1 font-medium">
            <ArrowUpRight className="w-3 h-3" />
            <span>{avgAttendanceRate > 0 ? `${avgAttendanceRate.toFixed(1)}% attendance rate` : 'Ready for attendance'}</span>
          </p>
        </motion.div>

        {/* Card 2: Total Tasks */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, delay: 0.07, ease: [0.16, 1, 0.3, 1] }}
          onClick={() => onNavigateTab('tasks')}
          className="bg-white border border-[#EAECEF] rounded-xl p-4 hover:border-[#D1D5DB] hover:shadow-xs cursor-pointer animate-hover-lift group"
        >
          <div className="flex items-center space-x-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#FEF2F2] border border-[#FEE2E2] flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-105">
              <ClipboardList className="w-4 h-4 text-[#DC2626]" />
            </div>
            <span className="text-2xl font-semibold tabular-nums text-[#111827] leading-none">
              {totalTasks}
            </span>
          </div>
          <p className="text-xs font-medium text-[#4B5563] mt-2.5">Total Tasks</p>
          <p className="text-[11px] text-[#059669] mt-2 flex items-center gap-1 font-medium">
            <Check className="w-3 h-3" />
            <span>{doneTasks} completed ({donePct.toFixed(0)}%)</span>
          </p>
        </motion.div>

        {/* Card 3: Active Sites */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, delay: 0.11, ease: [0.16, 1, 0.3, 1] }}
          onClick={() => onNavigateTab('sites')}
          className="bg-white border border-[#EAECEF] rounded-xl p-4 hover:border-[#D1D5DB] hover:shadow-xs cursor-pointer animate-hover-lift group"
        >
          <div className="flex items-center space-x-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#EEF2FF] border border-[#E0E7FF] flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-105">
              <Building2 className="w-4 h-4 text-[#4F46E5]" />
            </div>
            <span className="text-2xl font-semibold tabular-nums text-[#111827] leading-none">
              {activeSitesCount}
            </span>
          </div>
          <p className="text-xs font-medium text-[#4B5563] mt-2.5">Active Jobsites</p>
          <p className="text-[11px] text-[#6B7280] mt-2 flex items-center gap-1 font-medium">
            <Check className="w-3 h-3 text-[#059669]" />
            <span>{activeSitesCount === 0 ? 'No sites added yet' : `${activeSitesCount} operational sites`}</span>
          </p>
        </motion.div>

        {/* Card 4: Critical Alerts */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, delay: 0.15, ease: [0.16, 1, 0.3, 1] }}
          onClick={() => onNavigateTab('materials')}
          className="bg-white border border-[#EAECEF] rounded-xl p-4 hover:border-[#D1D5DB] hover:shadow-xs cursor-pointer animate-hover-lift group"
        >
          <div className="flex items-center space-x-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#EEF2FF] border border-[#DBEAFE] flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-105">
              <AlertTriangle className={`w-4 h-4 ${criticalItemsCount > 0 ? 'text-[#DC2626]' : 'text-[#2563EB]'}`} />
            </div>
            <span className={`text-2xl font-semibold tabular-nums leading-none ${criticalItemsCount > 0 ? 'text-[#DC2626]' : 'text-[#111827]'}`}>
              {criticalItemsCount}
            </span>
          </div>
          <p className="text-xs font-medium text-[#4B5563] mt-2.5">Critical Alerts</p>
          <p className={`text-[11px] mt-2 flex items-center gap-1 font-medium ${criticalItemsCount > 0 ? 'text-[#DC2626]' : 'text-[#059669]'}`}>
            <Check className="w-3 h-3" />
            <span>{criticalItemsCount === 0 ? 'Without issues' : 'Blocked / Low stock'}</span>
          </p>
        </motion.div>
      </div>

      {/* 3. MIDDLE ROW: 3 EQUAL ANALYTICAL CARDS */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Card 1: Concentric Multi-Ring Task Status */}
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.32, delay: 0.14, ease: [0.16, 1, 0.3, 1] }}
          className="bg-white border border-[#EAECEF] rounded-xl p-5 flex flex-col justify-between"
        >
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-[15px] font-semibold text-[#111827]">Task Status Overview</h3>
            <button
              onClick={() => onNavigateTab('tasks')}
              title="Open Tasks"
              className="p-1 rounded-md text-[#6B7280] hover:text-[#111827] hover:bg-[#F3F4F6] cursor-pointer"
            >
              <MoreVertical className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-center justify-center my-2">
            <div className="relative w-40 h-40 flex items-center justify-center">
              <svg className="w-full h-full -rotate-90" viewBox="0 0 100 100">
                {/* Outer Ring: In Progress */}
                <circle cx="50" cy="50" r={doneRadius} fill="none" stroke="var(--surface-secondary)" strokeWidth="5.5" />
                <circle
                  cx="50"
                  cy="50"
                  r={doneRadius}
                  fill="none"
                  stroke="#F97316"
                  strokeWidth="5.5"
                  strokeLinecap="round"
                  strokeDasharray={`${(inProgressPct / 100) * ringCircumference(doneRadius)} ${ringCircumference(doneRadius)}`}
                  className="transition-[stroke-dasharray] duration-700 ease-out"
                />
                {/* Middle Ring: Done */}
                <circle cx="50" cy="50" r={inProgressRadius} fill="none" stroke="var(--surface-secondary)" strokeWidth="5.5" />
                <circle
                  cx="50"
                  cy="50"
                  r={inProgressRadius}
                  fill="none"
                  stroke="#10B981"
                  strokeWidth="5.5"
                  strokeLinecap="round"
                  strokeDasharray={`${(donePct / 100) * ringCircumference(inProgressRadius)} ${ringCircumference(inProgressRadius)}`}
                  className="transition-[stroke-dasharray] duration-700 ease-out"
                />
                {/* Inner Ring: Open / Blocked */}
                <circle cx="50" cy="50" r={openRadius} fill="none" stroke="var(--surface-secondary)" strokeWidth="5.5" />
                <circle
                  cx="50"
                  cy="50"
                  r={openRadius}
                  fill="none"
                  stroke="#F59E0B"
                  strokeWidth="5.5"
                  strokeLinecap="round"
                  strokeDasharray={`${(((todoPct + blockedPct) / 100)) * ringCircumference(openRadius)} ${ringCircumference(openRadius)}`}
                  className="transition-[stroke-dasharray] duration-700 ease-out"
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-lg font-semibold tabular-nums text-[#111827] leading-none">{totalTasks}</span>
                <span className="text-[10px] text-[#6B7280] mt-1">Total tasks</span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 pt-3 border-t border-[#F1F3F5]">
            <div className="flex items-center space-x-2">
              <span className="w-1 h-7 rounded-full bg-[#4F46E5] shrink-0" />
              <div>
                <p className="text-sm font-semibold tabular-nums text-[#111827] leading-none">{inProgressTasks}</p>
                <p className="text-[11px] text-[#6B7280] mt-1">Active</p>
              </div>
            </div>
            <div className="flex items-center space-x-2">
              <span className="w-1 h-7 rounded-full bg-[#10B981] shrink-0" />
              <div>
                <p className="text-sm font-semibold tabular-nums text-[#111827] leading-none">{doneTasks}</p>
                <p className="text-[11px] text-[#6B7280] mt-1">Done</p>
              </div>
            </div>
            <div className="flex items-center space-x-2">
              <span className="w-1 h-7 rounded-full bg-[#F59E0B] shrink-0" />
              <div>
                <p className="text-sm font-semibold tabular-nums text-[#111827] leading-none">{openTasksCount}</p>
                <p className="text-[11px] text-[#6B7280] mt-1">Open</p>
              </div>
            </div>
          </div>
        </motion.div>

        {/* Card 2: Vertical Bar Chart — Site Progress Summary */}
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.32, delay: 0.19, ease: [0.16, 1, 0.3, 1] }}
          className="bg-white border border-[#EAECEF] rounded-xl p-5 flex flex-col justify-between"
        >
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-[15px] font-semibold text-[#111827]">Site Progress Summary</h3>
            <button
              onClick={() => onNavigateTab('sites')}
              title="Manage Sites"
              className="p-1 rounded-md text-[#6B7280] hover:text-[#111827] hover:bg-[#F3F4F6] cursor-pointer"
            >
              <MoreVertical className="w-4 h-4" />
            </button>
          </div>

          {siteComparisons.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center py-8 text-center">
              <BarChart3 className="w-6 h-6 text-[#9CA3AF] mb-2" />
              <p className="text-xs font-medium text-[#111827]">No active sites yet</p>
              <p className="text-[11px] text-[#6B7280] mt-0.5">Site progress bars will appear once jobsites are active.</p>
            </div>
          ) : (
            <>
              <div className="relative h-44 flex items-end justify-around gap-3 pt-4 pb-2 px-2 border-b border-[#F1F3F5]">
                {/* Horizontal dashed gridlines */}
                <div className="absolute inset-x-0 top-4 bottom-2 flex flex-col justify-between pointer-events-none">
                  {[100, 75, 50, 25, 0].map((tick) => (
                    <div key={tick} className="flex items-center w-full">
                      <span className="text-[10px] text-[#9CA3AF] tabular-nums w-7 text-right pr-1.5">{tick}%</span>
                      <div className="flex-1 border-b border-dashed border-[#EAECEF]" />
                    </div>
                  ))}
                </div>

                {siteComparisons.slice(0, 5).map((site) => {
                  const pct = Math.min(100, Math.max(4, site.progress));
                  return (
                    <div key={site.name} className="relative z-10 flex flex-col items-center flex-1 h-full justify-end pl-5">
                      <div className="w-3.5 sm:w-4 bg-[#F3F4F6] rounded-full h-32 flex items-end overflow-hidden">
                        <div
                          className="w-full rounded-full bg-[#4F46E5] transition-all duration-700 ease-out animate-bar-grow"
                          style={{ height: `${pct}%` }}
                          title={`${site.name}: ${site.progress.toFixed(0)}%`}
                        />
                      </div>
                      <span className="text-[10px] text-[#6B7280] truncate max-w-[54px] mt-1.5" title={site.name}>
                        {site.name}
                      </span>
                    </div>
                  );
                })}
              </div>

              <div className="flex items-center justify-center gap-4 pt-3 text-[11px] text-[#6B7280]">
                <span className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-xs bg-[#4F46E5]" />
                  <span>Completed %</span>
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-xs bg-[#E5E7EB]" />
                  <span>Remaining</span>
                </span>
              </div>
            </>
          )}
        </motion.div>

        {/* Card 3: Overall Completion + Smooth Area Trend */}
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.32, delay: 0.24, ease: [0.16, 1, 0.3, 1] }}
          className="bg-white border border-[#EAECEF] rounded-xl p-5 flex flex-col justify-between"
        >
          <div className="flex items-start justify-between">
            <div>
              <h3 className="text-[15px] font-semibold text-[#111827]">Overall Completion</h3>
              <div className="text-2xl font-semibold tabular-nums text-[#111827] mt-1.5">
                {overallCompletionPct.toFixed(1)}%
              </div>
              <p className="text-[11px] text-[#059669] mt-0.5 flex items-center gap-1 font-medium">
                <ArrowUpRight className="w-3 h-3" />
                <span>{doneTasks} of {totalTasks} tasks completed</span>
              </p>
            </div>
            <button
              onClick={() => onNavigateTab('analytics')}
              title="Open Analytics"
              className="p-1 rounded-md text-[#6B7280] hover:text-[#111827] hover:bg-[#F3F4F6] cursor-pointer"
            >
              <MoreVertical className="w-4 h-4" />
            </button>
          </div>

          <div className="mt-3">
            <svg viewBox={`0 0 ${svgW} ${svgH}`} className="w-full h-32 overflow-visible">
              <defs>
                <linearGradient id="sitepointAreaGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#F97316" stopOpacity="0.32" />
                  <stop offset="100%" stopColor="#F97316" stopOpacity="0.02" />
                </linearGradient>
              </defs>
              {areaPath && <path d={areaPath} fill="url(#sitepointAreaGrad)" />}
              {linePath && <path d={linePath} fill="none" stroke="#F97316" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />}
              {highlightPoint && (
                <g>
                  <line
                    x1={highlightPoint.x}
                    y1={highlightPoint.y}
                    x2={highlightPoint.x}
                    y2={svgH - padY}
                    stroke="#F97316"
                    strokeWidth="1"
                    strokeDasharray="3 3"
                    opacity="0.7"
                  />
                  <circle cx={highlightPoint.x} cy={highlightPoint.y} r="4" fill="#F97316" stroke="var(--surface-primary)" strokeWidth="1.5" />
                </g>
              )}
            </svg>
            <div className="flex items-center justify-between text-[10px] text-[#9CA3AF] px-1 pt-1">
              {coords.map((c, idx) => (
                <span key={`${c.label}-${idx}`} className="truncate max-w-[48px]">{c.label}</span>
              ))}
            </div>
          </div>
        </motion.div>
      </div>

      {/* 4. BOTTOM ROW: 2 CLEAN DATA TABLE CARDS */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Left: Recent Tasks */}
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.32, delay: 0.26, ease: [0.16, 1, 0.3, 1] }}
          className="bg-white border border-[#EAECEF] rounded-xl p-5"
        >
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-[15px] font-semibold text-[#111827]">Recent Tasks</h3>
            <button
              onClick={() => onNavigateTab('tasks')}
              className="text-xs font-medium text-[#4F46E5] hover:text-[#4338CA] cursor-pointer"
            >
              View all
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#F1F3F5] text-[#6B7280] font-medium">
                  <th className="py-2.5 pr-3 font-medium">S/N</th>
                  <th className="py-2.5 pr-3 font-medium">Task</th>
                  <th className="py-2.5 pr-3 font-medium">Site</th>
                  <th className="py-2.5 pr-3 font-medium">Due Date</th>
                  <th className="py-2.5 font-medium text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F3F5]">
                {recentTasks.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-[#6B7280]">
                      No tasks recorded yet for the selected site scope.
                    </td>
                  </tr>
                ) : (
                  recentTasks.map((t, idx) => (
                    <tr key={t.id} className="hover:bg-[#F9FAFB] transition-colors">
                      <td className="py-3 pr-3 text-[#6B7280] tabular-nums">
                        {String(idx + 1).padStart(2, '0')}
                      </td>
                      <td className="py-3 pr-3 font-medium text-[#111827] max-w-[180px] truncate">
                        {t.title}
                      </td>
                      <td className="py-3 pr-3 text-[#4B5563] max-w-[120px] truncate">
                        {t.site}
                      </td>
                      <td className={`py-3 pr-3 tabular-nums ${t.isOverdue ? 'text-[#DC2626] font-medium' : 'text-[#6B7280]'}`}>
                        {t.dueDate}
                      </td>
                      <td className="py-3 text-right font-medium">
                        {t.status === 'done' ? (
                          <span className="text-[#059669]">Done</span>
                        ) : t.status === 'IN_PROGRESS' || t.status === 'in_progress' ? (
                          <span className="text-[#4F46E5]">In Progress</span>
                        ) : t.status === 'blocked' ? (
                          <span className="text-[#DC2626]">Blocked</span>
                        ) : (
                          <span className="text-[#D97706]">Pending</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </motion.div>

        {/* Right: Site Alerts & Activity */}
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.32, delay: 0.31, ease: [0.16, 1, 0.3, 1] }}
          className="bg-white border border-[#EAECEF] rounded-xl p-5"
        >
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-[15px] font-semibold text-[#111827]">Operational Alerts &amp; Activity</h3>
            <button
              onClick={() => onNavigateTab('analytics')}
              className="text-xs font-medium text-[#4F46E5] hover:text-[#4338CA] cursor-pointer"
            >
              Details
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#F1F3F5] text-[#6B7280] font-medium">
                  <th className="py-2.5 pr-3 font-medium">S/N</th>
                  <th className="py-2.5 pr-3 font-medium">Item</th>
                  <th className="py-2.5 pr-3 font-medium">Category</th>
                  <th className="py-2.5 font-medium text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F3F5]">
                {combinedAlerts.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-[#6B7280]">
                      <CheckCircle2 className="w-5 h-5 text-[#10B981] mx-auto mb-1.5" />
                      All operations clear — no blocked tasks, stock alerts, or equipment breakdowns.
                    </td>
                  </tr>
                ) : (
                  combinedAlerts.map((item, idx) => (
                    <tr
                      key={item.id}
                      onClick={() => onNavigateTab(item.linkTab)}
                      className="hover:bg-[#F9FAFB] transition-colors cursor-pointer"
                    >
                      <td className="py-3 pr-3 text-[#6B7280] tabular-nums">
                        {String(idx + 1).padStart(2, '0')}
                      </td>
                      <td className="py-3 pr-3 font-medium text-[#111827] max-w-[210px] truncate">
                        {item.title}
                      </td>
                      <td className="py-3 pr-3 text-[#4B5563]">
                        {item.category}
                      </td>
                      <td className={`py-3 text-right font-medium ${item.statusColor}`}>
                        {item.status}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </motion.div>
      </div>
    </div>
  );
};
