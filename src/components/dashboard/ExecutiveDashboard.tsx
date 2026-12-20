import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { motion } from 'motion/react';
import {
  Building2,
  CheckCircle2,
  AlertTriangle,
  BarChart3,
  ClipboardList,
  Users,
  ArrowUpRight,
  ArrowRight,
  Check,
  RefreshCw,
  FileText,
  Boxes,
  Plus,
  Compass,
  Shovel,
  Wrench,
  ShieldCheck,
  Activity,
} from 'lucide-react';
import { UserRole } from '../../types/auth.ts';
import { useSite } from '../../contexts/SiteContext.tsx';
import { useTheme } from '../../contexts/ThemeContext.tsx';
import { getValidAuthToken } from '../../lib/supabase.ts';
import { SiteAnalyticsData, CompanyAnalyticsData } from '../../types/analytics.ts';
import { TiltCard3D } from '../TiltCard3D.tsx';

export interface ExecutiveDashboardProps {
  userRole: UserRole;
  userName?: string;
  companyName?: string;
  onNavigateTab: (
    tab: 'tasks' | 'sites' | 'materials' | 'resources' | 'reports' | 'analytics' | 'invitations'
  ) => void;
  onSelectSite?: (siteId: string) => void;
}

const PERIOD_OPTIONS: Array<{ key: '7d' | '30d' | '90d'; label: string; long: string }> = [
  { key: '7d', label: '7D', long: 'Last 7 days' },
  { key: '30d', label: '30D', long: 'Last 30 days' },
  { key: '90d', label: '90D', long: 'Last 90 days' },
];

type TaskFilter = 'all' | 'active' | 'done' | 'blocked';

// Universal construction delivery lifecycle (fits roads, bridges, pipelines, plants, AND buildings)
const EXECUTION_STAGES = [
  { id: 'mobilization', label: 'Mobilization', range: [0, 20], icon: Compass },
  { id: 'site-prep', label: 'Site Prep', range: [20, 40], icon: Shovel },
  { id: 'execution', label: 'Execution', range: [40, 70], icon: Activity },
  { id: 'qa', label: 'Testing & QA', range: [70, 90], icon: Wrench },
  { id: 'handover', label: 'Handover', range: [90, 100], icon: ShieldCheck },
] as const;

function buildSmoothCurvePath(pts: Array<{ x: number; y: number }>): string {
  if (pts.length === 0) return '';
  if (pts.length === 1) return `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i];
    const p1 = pts[i + 1];
    const cpX = (p0.x + p1.x) / 2;
    d += ` C ${cpX.toFixed(1)} ${p0.y.toFixed(1)}, ${cpX.toFixed(1)} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
  }
  return d;
}

export const ExecutiveDashboard: React.FC<ExecutiveDashboardProps> = ({
  userRole,
  userName = 'Kishore Bhayani',
  companyName = 'Sarjan Construction',
  onNavigateTab,
  onSelectSite,
}) => {
  const { sites, selectedSiteId, isAllSites } = useSite();
  const { isDark } = useTheme();
  const isBoss = userRole === 'boss';

  const [period, setPeriod] = useState<'30d' | '7d' | '90d'>('30d');
  const [loading, setLoading] = useState<boolean>(false);
  const [taskFilter, setTaskFilter] = useState<TaskFilter>('all');
  const [hoveredRing, setHoveredRing] = useState<'active' | 'done' | 'open' | null>(null);
  const [hoveredVelocityIdx, setHoveredVelocityIdx] = useState<number | null>(null);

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

  const effectiveSiteId =
    selectedSiteId && selectedSiteId !== 'all'
      ? selectedSiteId
      : sites[0]?.id || null;

  const selectedSiteObj = sites.find((s) => s.id === effectiveSiteId) || null;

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

      const targetSiteId = effectiveSiteId || sites[0]?.id || null;
      if (targetSiteId) {
        const tasksRes = await fetch(`/api/sites/${targetSiteId}/tasks`, { headers });
        if (tasksRes.ok) {
          const tasksData = await tasksRes.json();
          const mapped = (tasksData.tasks || []).slice(0, 8).map((t: any) => ({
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
  const activeSitesCount = sites.filter((s) => s.status === 'active').length;
  const overallCompletionPct =
    isBoss && isAllSites
      ? companyData?.summaryKPIs?.companyProgressPct ?? 0
      : siteData?.kpiSummary?.overallProgressPct ?? 0;
  const activeWorkforceCount =
    isBoss && isAllSites
      ? companyData?.summaryKPIs?.totalWorkersDeployed ?? 0
      : siteData?.kpiSummary?.activeWorkersOnSite ?? 0;
  const criticalItemsCount =
    isBoss && isAllSites
      ? companyData?.summaryKPIs?.criticalAlertsCount ?? 0
      : siteData?.kpiSummary?.openAlertsCount ?? 0;
  const avgAttendanceRate =
    isBoss && isAllSites
      ? companyData?.summaryKPIs?.companyAttendanceRatePct ?? 0
      : siteData?.kpiSummary?.todayAttendanceRatePct ?? 0;

  // Site progress comparison list (universal across road, bridge, plant, or building jobsites)
  const siteComparisons = useMemo(() => {
    if (isBoss && isAllSites && (companyData?.siteComparisons?.length || 0) > 0) {
      return companyData!.siteComparisons.map((s) => ({
        id: s.siteId,
        name: s.siteName,
        progress: s.progressPct,
      }));
    }
    if (sites.length > 0) {
      return sites.map((s) => ({
        id: s.id,
        name: s.name,
        progress: s.id === siteData?.siteInfo?.id ? siteData?.kpiSummary?.overallProgressPct ?? 0 : 0,
      }));
    }
    return [];
  }, [isBoss, isAllSites, companyData, sites, siteData]);

  // Real task distribution calculations
  const totalTasks =
    isBoss && isAllSites
      ? companyData?.summaryKPIs?.totalTasks ?? 0
      : siteData?.kpiSummary?.totalTasks ?? 0;
  const doneTasks =
    isBoss && isAllSites
      ? companyData?.summaryKPIs?.totalDoneTasks ?? 0
      : siteData?.kpiSummary?.doneTasks ?? 0;
  const blockedTasks =
    isBoss && isAllSites
      ? companyData?.summaryKPIs?.totalBlockedTasks ?? 0
      : siteData?.kpiSummary?.blockedTasks ?? 0;
  const inProgressTasks =
    isBoss && isAllSites
      ? companyData?.siteComparisons?.reduce((acc, s) => acc + (s.inProgressTasks || 0), 0) ?? 0
      : siteData?.progressAnalytics?.statusBreakdown?.inProgress ?? 0;
  const todoTasks = Math.max(0, totalTasks - doneTasks - inProgressTasks - blockedTasks);
  const openTasksCount = Math.max(0, totalTasks - doneTasks);

  const donePct = totalTasks > 0 ? (doneTasks / totalTasks) * 100 : 0;
  const inProgressPct = totalTasks > 0 ? (inProgressTasks / totalTasks) * 100 : 0;
  const todoPct = totalTasks > 0 ? (todoTasks / totalTasks) * 100 : 0;
  const blockedPct = totalTasks > 0 ? (blockedTasks / totalTasks) * 100 : 0;

  // Derived operational health percentages (real tenant ratios)
  const alertStabilityPct =
    totalTasks > 0
      ? Math.max(0, Math.min(100, Math.round(100 - (criticalItemsCount / Math.max(1, totalTasks)) * 100)))
      : criticalItemsCount === 0
      ? 100
      : 60;
  const activeExecutionPct =
    totalTasks > 0 ? Math.min(100, Math.round(((doneTasks + inProgressTasks) / totalTasks) * 100)) : 0;

  // Real critical issues + breakdown activity
  const criticalIssues = siteData?.issuesAndAlerts?.criticalIssues || [];
  const activityItems = (siteData?.equipmentAnalytics?.recentBreakdowns || []).slice(0, 3).map((b) => ({
    id: b.id,
    title: `Breakdown: ${b.equipmentName}`,
    subtitle: `${b.code ? `${b.code} · ` : ''}${b.type || 'Maintenance'} · ${b.date}`,
  }));

  const combinedAlerts = [
    ...criticalIssues.map((issue) => ({
      id: issue.id,
      title: issue.title,
      category:
        issue.type === 'low_stock'
          ? 'Inventory'
          : issue.type === 'equipment_down'
          ? 'Equipment'
          : 'Task',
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

  // Filtered recent tasks
  const filteredTasks = useMemo(() => {
    const normalized = (status: string) => status.toLowerCase();
    if (taskFilter === 'all') return recentTasks.slice(0, 5);
    if (taskFilter === 'done') return recentTasks.filter((t) => normalized(t.status) === 'done').slice(0, 5);
    if (taskFilter === 'blocked') return recentTasks.filter((t) => normalized(t.status) === 'blocked').slice(0, 5);
    return recentTasks
      .filter((t) => {
        const s = normalized(t.status);
        return s === 'in_progress' || s === 'todo' || s === 'pending';
      })
      .slice(0, 5);
  }, [recentTasks, taskFilter]);

  // Orbital SVG constants
  const heroGaugeR = 54;
  const heroGaugeC = 2 * Math.PI * heroGaugeR;
  const doneRadius = 40;
  const inProgressRadius = 31;
  const openRadius = 22;
  const ringCircumference = (r: number) => 2 * Math.PI * r;

  // Completion Velocity smooth curve points
  const areaPoints: Array<{ label: string; value: number }> =
    siteData?.progressAnalytics?.dailyCompletionTrend &&
    siteData.progressAnalytics.dailyCompletionTrend.length > 0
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
          { label: 'W2', value: Math.round(overallCompletionPct * 0.35) },
          { label: 'W3', value: Math.round(overallCompletionPct * 0.68) },
          { label: 'W4', value: Math.round(overallCompletionPct * 0.85) },
          { label: 'Now', value: Math.round(overallCompletionPct) },
        ];

  const maxAreaVal = Math.max(100, ...areaPoints.map((p) => p.value));
  const svgW = 280;
  const svgH = 128;
  const padX = 14;
  const padY = 16;
  const coords = areaPoints.map((pt, idx) => {
    const x =
      areaPoints.length <= 1
        ? svgW / 2
        : padX + (idx / (areaPoints.length - 1)) * (svgW - padX * 2);
    const y = svgH - padY - (Math.max(0, pt.value) / maxAreaVal) * (svgH - padY * 2);
    return { x, y, ...pt };
  });
  const linePath = buildSmoothCurvePath(coords);
  const areaPath =
    coords.length > 0
      ? `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${(svgH - padY).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(svgH - padY).toFixed(1)} Z`
      : '';
  const activePointIdx = hoveredVelocityIdx !== null ? hoveredVelocityIdx : Math.max(0, coords.length - 1);
  const highlightPoint = coords[activePointIdx];

  const scopeHeading =
    isBoss && isAllSites
      ? 'Portfolio Overview'
      : selectedSiteObj?.name || 'Operations Overview';

  const activePeriodLabel =
    PERIOD_OPTIONS.find((p) => p.key === period)?.long || 'Last 30 days';

  const firstName = userName.split(' ')[0] || 'Team';
  const isInitialLoading = loading && !companyData && !siteData;

  const ringDisplay =
    hoveredRing === 'active'
      ? { value: inProgressTasks, label: `${inProgressPct.toFixed(0)}% active`, color: 'text-[#F97316]' }
      : hoveredRing === 'done'
      ? { value: doneTasks, label: `${donePct.toFixed(0)}% done`, color: 'text-[#10B981]' }
      : hoveredRing === 'open'
      ? { value: openTasksCount, label: `${(todoPct + blockedPct).toFixed(0)}% open`, color: 'text-[#F59E0B]' }
      : { value: totalTasks, label: 'Total tasks', color: 'text-[#111827]' };

  return (
    <div className="space-y-5 text-[#111827]">
      {/* ================================================================
          1. EXECUTIVE COMMAND HEADER (Clean, Focused, Over Live 3D Topo)
          ================================================================ */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
        className="flex flex-col sm:flex-row sm:items-end justify-between gap-4"
      >
        <div className="min-w-0">
          <p className="text-xs font-semibold text-[#EA580C]">
            {companyName}
          </p>
          <h1 className="text-2xl sm:text-3xl font-semibold text-[#111827] tracking-tight mt-0.5 truncate">
            {scopeHeading}
          </h1>
          <p className="text-xs text-[#6B7280] mt-1">
            Welcome back, {firstName} · {activePeriodLabel} · {activeSitesCount}{' '}
            {activeSitesCount === 1 ? 'active project' : 'active projects'}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0 self-start sm:self-auto">
          <div className="inline-flex items-center p-1 rounded-xl bg-white sp-glass-card border border-[#EAECEF] shadow-2xs">
            {PERIOD_OPTIONS.map((opt) => {
              const active = period === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  data-active={active ? 'true' : 'false'}
                  onClick={() => setPeriod(opt.key)}
                  className={`sp-no-hover sp-nav-pill relative px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap group ${
                    active ? 'text-white' : 'text-[#6B7280]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="overview-period-pill"
                      transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                      aria-hidden="true"
                      className="sp-active-pill absolute inset-0 rounded-lg bg-[#F97316] border border-[#F97316] shadow-[0_4px_14px_-4px_rgba(249,115,22,0.65)] transition-[border-color,box-shadow,filter] duration-150"
                    />
                  )}
                  <span className="relative z-10 tabular-nums">{opt.label}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={fetchDashboardData}
            disabled={loading}
            title="Refresh overview metrics"
            aria-label="Refresh overview metrics"
            className="h-[38px] w-[38px] rounded-xl bg-white sp-glass-card border border-[#EAECEF] hover:border-[#FED7AA] text-[#6B7280] hover:text-[#EA580C] flex items-center justify-center transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-[#F97316]' : ''}`} />
          </button>
        </div>
      </motion.div>

      {/* ================================================================
          2. UNIFIED HERO COMMAND BANNER (Orbital Progress + Quick Actions)
          ================================================================ */}
      <motion.div
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.36, delay: 0.04, ease: [0.16, 1, 0.3, 1] }}
      >
        <TiltCard3D maxTilt={2.2} className="rounded-2xl">
          <div className="relative overflow-hidden rounded-2xl bg-white sp-glass-card border border-[#EAECEF] p-5 sm:p-6 shadow-sm">
            {/* Amber horizon hairline edge */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-[#F97316] to-transparent"
            />
            {/* Soft warm glow */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -left-16 -top-16 w-72 h-72 rounded-full opacity-35"
              style={{
                background: 'radial-gradient(circle, rgba(249,115,22,0.22) 0%, rgba(249,115,22,0) 70%)',
              }}
            />

            <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
              {/* Left: Orbital Gauge + Executive Summary */}
              <div className="flex flex-col sm:flex-row sm:items-center gap-5 min-w-0">
                <div className="relative w-32 h-32 shrink-0 flex items-center justify-center">
                  <svg className="w-full h-full -rotate-90" viewBox="0 0 132 132">
                    <defs>
                      <linearGradient id="spHeroGaugeGrad" x1="0" y1="0" x2="1" y2="1">
                        <stop offset="0%" stopColor="#EA580C" />
                        <stop offset="55%" stopColor="#F97316" />
                        <stop offset="100%" stopColor="#FDBA74" />
                      </linearGradient>
                    </defs>
                    <circle
                      cx="66"
                      cy="66"
                      r="62"
                      fill="none"
                      stroke={isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.09)'}
                      strokeWidth="1"
                      strokeDasharray="2 7"
                    />
                    <circle
                      cx="66"
                      cy="66"
                      r={heroGaugeR}
                      fill="none"
                      stroke={isDark ? 'rgba(255,255,255,0.07)' : '#F1F3F5'}
                      strokeWidth="9"
                    />
                    <motion.circle
                      cx="66"
                      cy="66"
                      r={heroGaugeR}
                      fill="none"
                      stroke="url(#spHeroGaugeGrad)"
                      strokeWidth="9"
                      strokeLinecap="round"
                      strokeDasharray={heroGaugeC}
                      initial={{ strokeDashoffset: heroGaugeC }}
                      animate={{
                        strokeDashoffset:
                          heroGaugeC - (Math.min(100, Math.max(overallCompletionPct, 2)) / 100) * heroGaugeC,
                      }}
                      transition={{ duration: 1.0, ease: [0.16, 1, 0.3, 1] }}
                    />
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                    {isInitialLoading ? (
                      <div className="h-6 w-14 rounded bg-[#F3F4F6] animate-pulse" />
                    ) : (
                      <>
                        <span className="text-2xl font-semibold tabular-nums text-[#111827] leading-none">
                          {overallCompletionPct.toFixed(0)}%
                        </span>
                        <span className="text-[10px] text-[#6B7280] mt-1 font-medium">Complete</span>
                      </>
                    )}
                  </div>
                </div>

                <div className="space-y-2 min-w-0">
                  <div>
                    <p className="text-xs font-medium text-[#EA580C]">Execution pulse</p>
                    <h2 className="text-xl font-semibold text-[#111827] leading-snug mt-0.5">
                      {overallCompletionPct >= 75
                        ? 'Strong delivery momentum'
                        : overallCompletionPct >= 35
                        ? 'Operations moving steadily'
                        : 'Projects ready for execution'}
                    </h2>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-[#6B7280]">
                    <span>
                      <strong className="text-[#111827] tabular-nums">{doneTasks}</strong>/{totalTasks} tasks done
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      <strong className="text-[#F97316] tabular-nums">{inProgressTasks}</strong> in progress
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      <strong className="text-[#059669] tabular-nums">
                        {avgAttendanceRate > 0 ? `${avgAttendanceRate.toFixed(1)}%` : '0%'}
                      </strong>{' '}
                      attendance
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      <strong className={`tabular-nums ${criticalItemsCount > 0 ? 'text-[#DC2626]' : 'text-[#059669]'}`}>
                        {criticalItemsCount}
                      </strong>{' '}
                      {criticalItemsCount === 1 ? 'alert' : 'alerts'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Right: Quick Action Command Launchpad */}
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 gap-2 shrink-0 lg:min-w-[290px]">
                <button
                  type="button"
                  onClick={() => onNavigateTab('tasks')}
                  className="flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[#F97316] hover:bg-[#EA580C] text-white text-xs font-semibold shadow-[0_6px_18px_-6px_rgba(249,115,22,0.7)] transition-all cursor-pointer active:scale-[0.98]"
                >
                  <Plus className="w-3.5 h-3.5 shrink-0" />
                  <span className="whitespace-nowrap">New task</span>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateTab('sites')}
                  className="flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[#F9FAFB] hover:bg-[#FFF7ED] border border-[#EAECEF] hover:border-[#FED7AA] text-[#111827] hover:text-[#EA580C] text-xs font-medium transition-all cursor-pointer active:scale-[0.98]"
                >
                  <Building2 className="w-3.5 h-3.5 shrink-0" />
                  <span className="whitespace-nowrap">Manage sites</span>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateTab('reports')}
                  className="flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[#F9FAFB] hover:bg-[#FFF7ED] border border-[#EAECEF] hover:border-[#FED7AA] text-[#111827] hover:text-[#EA580C] text-xs font-medium transition-all cursor-pointer active:scale-[0.98]"
                >
                  <FileText className="w-3.5 h-3.5 shrink-0" />
                  <span className="whitespace-nowrap">Daily report</span>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateTab('materials')}
                  className="flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[#F9FAFB] hover:bg-[#FFF7ED] border border-[#EAECEF] hover:border-[#FED7AA] text-[#111827] hover:text-[#EA580C] text-xs font-medium transition-all cursor-pointer active:scale-[0.98]"
                >
                  <Boxes className="w-3.5 h-3.5 shrink-0" />
                  <span className="whitespace-nowrap">Inventory</span>
                </button>
              </div>
            </div>
          </div>
        </TiltCard3D>
      </motion.div>

      {/* ================================================================
          3. 3D TILT KPI SUMMARY CARDS (Mini Inline Visual Graphics)
          ================================================================ */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Card 1: Active Workforce */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
        >
          <TiltCard3D maxTilt={6} className="rounded-2xl h-full">
            <button
              type="button"
              onClick={() => onNavigateTab('resources')}
              className="group relative w-full h-full overflow-hidden text-left bg-white sp-glass-card border border-[#EAECEF] hover:border-[#FED7AA] rounded-2xl p-5 hover:shadow-md cursor-pointer transition-colors"
            >
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-[#F97316] to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-200"
              />
              <div className="flex items-start justify-between gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#FFF7ED] border border-[#FED7AA] flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-105">
                  <Users className="w-4.5 h-4.5 text-[#EA580C]" />
                </div>
                <div className="flex items-end gap-0.5 h-7" aria-hidden="true">
                  {[42, 68, 55, 84, 72, 92].map((h, i) => (
                    <span
                      key={i}
                      className="w-1.5 rounded-t-xs bg-[#F97316]/75 group-hover:bg-[#F97316] transition-all"
                      style={{ height: `${activeWorkforceCount > 0 ? h : Math.round(h * 0.28)}%` }}
                    />
                  ))}
                </div>
              </div>
              <div className="mt-4 flex items-end justify-between">
                <div>
                  <p className="text-3xl font-semibold tabular-nums text-[#111827] leading-none">
                    {activeWorkforceCount}
                  </p>
                  <p className="text-xs font-medium text-[#4B5563] mt-1.5">Active Workforce</p>
                </div>
                <ArrowUpRight className="w-4 h-4 text-[#9CA3AF] group-hover:text-[#F97316] transition-colors mb-0.5" />
              </div>
              <p className="text-[11px] text-[#059669] mt-3 flex items-center gap-1 font-medium">
                <ArrowUpRight className="w-3 h-3" />
                <span>
                  {avgAttendanceRate > 0 ? `${avgAttendanceRate.toFixed(1)}% attendance rate` : 'Ready for roll call'}
                </span>
              </p>
            </button>
          </TiltCard3D>
        </motion.div>

        {/* Card 2: Total Tasks */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, delay: 0.12, ease: [0.16, 1, 0.3, 1] }}
        >
          <TiltCard3D maxTilt={6} glowColor="rgba(16, 185, 129, 0.16)" className="rounded-2xl h-full">
            <button
              type="button"
              onClick={() => onNavigateTab('tasks')}
              className="group relative w-full h-full overflow-hidden text-left bg-white sp-glass-card border border-[#EAECEF] hover:border-[#A7F3D0] rounded-2xl p-5 hover:shadow-md cursor-pointer transition-colors"
            >
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-[#10B981] to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-200"
              />
              <div className="flex items-start justify-between gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#ECFDF5] border border-[#BBF7D0] flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-105">
                  <ClipboardList className="w-4.5 h-4.5 text-[#059669]" />
                </div>
                <div className="flex items-end gap-0.5 h-7" aria-hidden="true">
                  {[35, 58, 76, 62, 88, 96].map((h, i) => (
                    <span
                      key={i}
                      className="w-1.5 rounded-t-xs bg-[#10B981]/75 group-hover:bg-[#10B981] transition-all"
                      style={{ height: `${totalTasks > 0 ? h : Math.round(h * 0.28)}%` }}
                    />
                  ))}
                </div>
              </div>
              <div className="mt-4 flex items-end justify-between">
                <div>
                  <p className="text-3xl font-semibold tabular-nums text-[#111827] leading-none">
                    {totalTasks}
                  </p>
                  <p className="text-xs font-medium text-[#4B5563] mt-1.5">Total Tasks</p>
                </div>
                <ArrowUpRight className="w-4 h-4 text-[#9CA3AF] group-hover:text-[#059669] transition-colors mb-0.5" />
              </div>
              <p className="text-[11px] text-[#059669] mt-3 flex items-center gap-1 font-medium">
                <Check className="w-3 h-3" />
                <span>
                  {doneTasks} completed ({donePct.toFixed(0)}%)
                </span>
              </p>
            </button>
          </TiltCard3D>
        </motion.div>

        {/* Card 3: Active Jobsites */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, delay: 0.16, ease: [0.16, 1, 0.3, 1] }}
        >
          <TiltCard3D maxTilt={6} glowColor="rgba(245, 158, 11, 0.16)" className="rounded-2xl h-full">
            <button
              type="button"
              onClick={() => onNavigateTab('sites')}
              className="group relative w-full h-full overflow-hidden text-left bg-white sp-glass-card border border-[#EAECEF] hover:border-[#FDE68A] rounded-2xl p-5 hover:shadow-md cursor-pointer transition-colors"
            >
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-[#F59E0B] to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-200"
              />
              <div className="flex items-start justify-between gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-105">
                  <Compass className="w-4.5 h-4.5 text-[#D97706]" />
                </div>
                <div className="flex items-end gap-1 h-7" aria-hidden="true">
                  {[52, 85, 65, 95].map((h, i) => (
                    <span
                      key={i}
                      className="w-2 rounded-t-xs bg-[#F59E0B]/70 group-hover:bg-[#F59E0B] transition-all"
                      style={{ height: `${activeSitesCount > 0 ? h : 30}%` }}
                    />
                  ))}
                </div>
              </div>
              <div className="mt-4 flex items-end justify-between">
                <div>
                  <p className="text-3xl font-semibold tabular-nums text-[#111827] leading-none">
                    {activeSitesCount}
                  </p>
                  <p className="text-xs font-medium text-[#4B5563] mt-1.5">Active Projects</p>
                </div>
                <ArrowUpRight className="w-4 h-4 text-[#9CA3AF] group-hover:text-[#F59E0B] transition-colors mb-0.5" />
              </div>
              <p className="text-[11px] text-[#6B7280] mt-3 flex items-center gap-1 font-medium">
                <Check className="w-3 h-3 text-[#059669]" />
                <span>{activeSitesCount === 0 ? 'No sites added yet' : `${activeSitesCount} operational sites`}</span>
              </p>
            </button>
          </TiltCard3D>
        </motion.div>

        {/* Card 4: Critical Alerts */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, delay: 0.2, ease: [0.16, 1, 0.3, 1] }}
        >
          <TiltCard3D
            maxTilt={6}
            glowColor={criticalItemsCount > 0 ? 'rgba(220, 38, 38, 0.16)' : 'rgba(16, 185, 129, 0.16)'}
            className="rounded-2xl h-full"
          >
            <button
              type="button"
              onClick={() => onNavigateTab('materials')}
              className="group relative w-full h-full overflow-hidden text-left bg-white sp-glass-card border border-[#EAECEF] hover:border-[#FED7AA] rounded-2xl p-5 hover:shadow-md cursor-pointer transition-colors"
            >
              <div
                aria-hidden="true"
                className={`pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent ${
                  criticalItemsCount > 0 ? 'via-[#DC2626]' : 'via-[#10B981]'
                } to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-200`}
              />
              <div className="flex items-start justify-between gap-3">
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-105 ${
                    criticalItemsCount > 0
                      ? 'bg-[#FEF2F2] border border-[#FECACA]'
                      : 'bg-[#ECFDF5] border border-[#BBF7D0]'
                  }`}
                >
                  <AlertTriangle
                    className={`w-4.5 h-4.5 ${
                      criticalItemsCount > 0 ? 'text-[#DC2626]' : 'text-[#059669]'
                    }`}
                  />
                </div>
                <div className="flex items-center gap-1 h-7" aria-hidden="true">
                  {[0, 1, 2, 3].map((i) => (
                    <span
                      key={i}
                      className={`w-2 h-2 rounded-full ${
                        criticalItemsCount > i
                          ? 'bg-[#DC2626]'
                          : criticalItemsCount === 0
                          ? 'bg-[#10B981]/55'
                          : 'bg-[#E5E7EB]'
                      }`}
                    />
                  ))}
                </div>
              </div>
              <div className="mt-4 flex items-end justify-between">
                <div>
                  <p
                    className={`text-3xl font-semibold tabular-nums leading-none ${
                      criticalItemsCount > 0 ? 'text-[#DC2626]' : 'text-[#111827]'
                    }`}
                  >
                    {criticalItemsCount}
                  </p>
                  <p className="text-xs font-medium text-[#4B5563] mt-1.5">Critical Alerts</p>
                </div>
                <ArrowUpRight className="w-4 h-4 text-[#9CA3AF] group-hover:text-[#F97316] transition-colors mb-0.5" />
              </div>
              <p
                className={`text-[11px] mt-3 flex items-center gap-1 font-medium ${
                  criticalItemsCount > 0 ? 'text-[#DC2626]' : 'text-[#059669]'
                }`}
              >
                <Check className="w-3 h-3" />
                <span>{criticalItemsCount === 0 ? 'All operations clear' : 'Blocked / Low stock'}</span>
              </p>
            </button>
          </TiltCard3D>
        </motion.div>
      </div>

      {/* ================================================================
          4. INTERACTIVE ANALYTICS TRIO (Universal For Every Sector)
          ================================================================ */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Graphic 1: Interactive Multi-Ring Task Orbital Chart */}
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.34, delay: 0.14, ease: [0.16, 1, 0.3, 1] }}
          className="bg-white sp-glass-card border border-[#EAECEF] rounded-2xl p-5 flex flex-col justify-between shadow-2xs"
        >
          <div className="flex items-center justify-between mb-2">
            <div>
              <h3 className="text-sm font-semibold text-[#111827]">Task Orbital Breakdown</h3>
              <p className="text-[11px] text-[#6B7280] mt-0.5">Hover rings to inspect share</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('tasks')}
              className="text-xs font-medium text-[#EA580C] hover:text-[#C2410C] inline-flex items-center gap-1 cursor-pointer"
            >
              <span>View</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>

          <div className="flex items-center justify-center my-2">
            <div className="relative w-44 h-44 flex items-center justify-center">
              <svg className="w-full h-full -rotate-90" viewBox="0 0 100 100">
                <circle cx="50" cy="50" r={doneRadius} fill="none" stroke={isDark ? 'rgba(255,255,255,0.06)' : '#F3F4F6'} strokeWidth="5.8" />
                <circle
                  cx="50"
                  cy="50"
                  r={doneRadius}
                  fill="none"
                  stroke="#F97316"
                  strokeWidth={hoveredRing === 'active' ? '7.2' : '5.8'}
                  strokeLinecap="round"
                  strokeDasharray={`${(inProgressPct / 100) * ringCircumference(doneRadius)} ${ringCircumference(doneRadius)}`}
                  opacity={hoveredRing && hoveredRing !== 'active' ? 0.3 : 1}
                  className="transition-all duration-300 cursor-pointer"
                  onMouseEnter={() => setHoveredRing('active')}
                  onMouseLeave={() => setHoveredRing(null)}
                />
                <circle cx="50" cy="50" r={inProgressRadius} fill="none" stroke={isDark ? 'rgba(255,255,255,0.06)' : '#F3F4F6'} strokeWidth="5.8" />
                <circle
                  cx="50"
                  cy="50"
                  r={inProgressRadius}
                  fill="none"
                  stroke="#10B981"
                  strokeWidth={hoveredRing === 'done' ? '7.2' : '5.8'}
                  strokeLinecap="round"
                  strokeDasharray={`${(donePct / 100) * ringCircumference(inProgressRadius)} ${ringCircumference(inProgressRadius)}`}
                  opacity={hoveredRing && hoveredRing !== 'done' ? 0.3 : 1}
                  className="transition-all duration-300 cursor-pointer"
                  onMouseEnter={() => setHoveredRing('done')}
                  onMouseLeave={() => setHoveredRing(null)}
                />
                <circle cx="50" cy="50" r={openRadius} fill="none" stroke={isDark ? 'rgba(255,255,255,0.06)' : '#F3F4F6'} strokeWidth="5.8" />
                <circle
                  cx="50"
                  cy="50"
                  r={openRadius}
                  fill="none"
                  stroke="#F59E0B"
                  strokeWidth={hoveredRing === 'open' ? '7.2' : '5.8'}
                  strokeLinecap="round"
                  strokeDasharray={`${((todoPct + blockedPct) / 100) * ringCircumference(openRadius)} ${ringCircumference(openRadius)}`}
                  opacity={hoveredRing && hoveredRing !== 'open' ? 0.3 : 1}
                  className="transition-all duration-300 cursor-pointer"
                  onMouseEnter={() => setHoveredRing('open')}
                  onMouseLeave={() => setHoveredRing(null)}
                />
              </svg>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className={`text-2xl font-semibold tabular-nums leading-none ${ringDisplay.color}`}>
                  {ringDisplay.value}
                </span>
                <span className="text-[10px] text-[#6B7280] mt-1 font-medium">{ringDisplay.label}</span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 pt-3 border-t border-[#F1F3F5]">
            <button
              type="button"
              onMouseEnter={() => setHoveredRing('active')}
              onMouseLeave={() => setHoveredRing(null)}
              className="flex items-center space-x-2 text-left rounded-lg p-1 hover:bg-[#F9FAFB] transition-colors cursor-pointer"
            >
              <span className="w-2.5 h-2.5 rounded-xs bg-[#F97316] shrink-0" />
              <div>
                <p className="text-sm font-semibold tabular-nums text-[#111827] leading-none">{inProgressTasks}</p>
                <p className="text-[11px] text-[#6B7280] mt-0.5">Active</p>
              </div>
            </button>
            <button
              type="button"
              onMouseEnter={() => setHoveredRing('done')}
              onMouseLeave={() => setHoveredRing(null)}
              className="flex items-center space-x-2 text-left rounded-lg p-1 hover:bg-[#F9FAFB] transition-colors cursor-pointer"
            >
              <span className="w-2.5 h-2.5 rounded-xs bg-[#10B981] shrink-0" />
              <div>
                <p className="text-sm font-semibold tabular-nums text-[#111827] leading-none">{doneTasks}</p>
                <p className="text-[11px] text-[#6B7280] mt-0.5">Done</p>
              </div>
            </button>
            <button
              type="button"
              onMouseEnter={() => setHoveredRing('open')}
              onMouseLeave={() => setHoveredRing(null)}
              className="flex items-center space-x-2 text-left rounded-lg p-1 hover:bg-[#F9FAFB] transition-colors cursor-pointer"
            >
              <span className="w-2.5 h-2.5 rounded-xs bg-[#F59E0B] shrink-0" />
              <div>
                <p className="text-sm font-semibold tabular-nums text-[#111827] leading-none">{openTasksCount}</p>
                <p className="text-[11px] text-[#6B7280] mt-0.5">Open</p>
              </div>
            </button>
          </div>
        </motion.div>

        {/* Graphic 2: 3D-Extruded Project Progress Comparison */}
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.34, delay: 0.19, ease: [0.16, 1, 0.3, 1] }}
          className="bg-white sp-glass-card border border-[#EAECEF] rounded-2xl p-5 flex flex-col justify-between shadow-2xs"
        >
          <div className="flex items-center justify-between mb-2">
            <div>
              <h3 className="text-sm font-semibold text-[#111827]">Project Progress Comparison</h3>
              <p className="text-[11px] text-[#6B7280] mt-0.5">Completion across active sites</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('sites')}
              className="text-xs font-medium text-[#EA580C] hover:text-[#C2410C] inline-flex items-center gap-1 cursor-pointer"
            >
              <span>Sites</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>

          {siteComparisons.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center py-8 text-center">
              <BarChart3 className="w-7 h-7 text-[#9CA3AF] mb-2" />
              <p className="text-xs font-semibold text-[#111827]">No active projects yet</p>
              <p className="text-[11px] text-[#6B7280] mt-0.5 max-w-[210px]">
                Add any road, civil, industrial, or building project to track progress here.
              </p>
              <button
                type="button"
                onClick={() => onNavigateTab('sites')}
                className="mt-3 px-3 py-1.5 rounded-lg bg-[#FFF7ED] border border-[#FED7AA] text-xs font-medium text-[#EA580C] hover:bg-[#FFEDD5] transition-colors cursor-pointer"
              >
                Add first site
              </button>
            </div>
          ) : (
            <>
              <div className="relative h-44 flex items-end justify-around gap-2 pt-5 pb-2 px-1 border-b border-[#F1F3F5]">
                <div className="absolute inset-x-0 top-5 bottom-2 flex flex-col justify-between pointer-events-none">
                  {[100, 75, 50, 25, 0].map((tick) => (
                    <div key={tick} className="flex items-center w-full">
                      <span className="text-[10px] text-[#9CA3AF] tabular-nums w-7 text-right pr-1.5">
                        {tick}%
                      </span>
                      <div className="flex-1 border-b border-dashed border-[#EAECEF]" />
                    </div>
                  ))}
                </div>

                {siteComparisons.slice(0, 5).map((site, idx) => {
                  const pct = Math.min(100, Math.max(site.progress > 0 ? 8 : 3, site.progress));
                  return (
                    <div
                      key={site.id || site.name}
                      onClick={() => {
                        if (site.id && onSelectSite) onSelectSite(site.id);
                      }}
                      className="relative z-10 flex flex-col items-center flex-1 h-full justify-end pl-5 group/bar cursor-pointer"
                      title={`${site.name}: ${site.progress.toFixed(1)}%`}
                    >
                      <span className="text-[10px] font-mono tabular-nums text-[#EA580C] opacity-0 group-hover/bar:opacity-100 transition-opacity mb-1">
                        {site.progress.toFixed(0)}%
                      </span>
                      <div className="w-6 sm:w-7 h-32 flex items-end">
                        <motion.div
                          initial={{ scaleY: 0 }}
                          animate={{ scaleY: 1 }}
                          transition={{ duration: 0.65, delay: 0.1 + idx * 0.08, ease: [0.16, 1, 0.3, 1] }}
                          className="relative w-full rounded-t-xs shadow-[0_6px_18px_-6px_rgba(249,115,22,0.5)] group-hover/bar:brightness-110 transition-all"
                          style={{
                            height: `${pct}%`,
                            transformOrigin: 'bottom',
                            background: 'linear-gradient(180deg, #FDBA74 0%, #F97316 26%, #EA580C 100%)',
                          }}
                        >
                          <span
                            aria-hidden="true"
                            className="absolute inset-x-0 top-0 h-[3px] bg-white/45 rounded-t-xs"
                          />
                          <span
                            aria-hidden="true"
                            className="absolute right-0 top-0 bottom-0 w-1.5 bg-black/18"
                          />
                        </motion.div>
                      </div>
                      <span className="text-[10px] text-[#6B7280] group-hover/bar:text-[#EA580C] truncate max-w-[54px] mt-1.5 font-medium transition-colors">
                        {site.name}
                      </span>
                    </div>
                  );
                })}
              </div>

              <div className="flex items-center justify-center gap-5 pt-3 text-[11px] text-[#6B7280]">
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-[#F97316]" />
                  <span>Completed %</span>
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-[#FDBA74]" />
                  <span>Active target</span>
                </span>
              </div>
            </>
          )}
        </motion.div>

        {/* Graphic 3: Smooth Cubic Completion Velocity Area Chart */}
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.34, delay: 0.24, ease: [0.16, 1, 0.3, 1] }}
          className="bg-white sp-glass-card border border-[#EAECEF] rounded-2xl p-5 flex flex-col justify-between shadow-2xs"
        >
          <div className="flex items-start justify-between">
            <div>
              <h3 className="text-sm font-semibold text-[#111827]">Completion Velocity</h3>
              <div className="flex items-baseline gap-2 mt-1.5">
                <span className="text-2xl font-semibold tabular-nums text-[#111827]">
                  {highlightPoint ? `${highlightPoint.value.toFixed(0)}%` : `${overallCompletionPct.toFixed(1)}%`}
                </span>
                {highlightPoint && (
                  <span className="text-[11px] text-[#EA580C] font-medium">{highlightPoint.label}</span>
                )}
              </div>
              <p className="text-[11px] text-[#059669] mt-0.5 flex items-center gap-1 font-medium">
                <ArrowUpRight className="w-3 h-3" />
                <span>
                  {doneTasks} of {totalTasks} tasks completed
                </span>
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('analytics')}
              className="text-xs font-medium text-[#EA580C] hover:text-[#C2410C] inline-flex items-center gap-1 cursor-pointer"
            >
              <span>Report</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>

          <div className="mt-2">
            <svg viewBox={`0 0 ${svgW} ${svgH}`} className="w-full h-36 overflow-visible">
              <defs>
                <linearGradient id="sitepointVelGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#F97316" stopOpacity="0.42" />
                  <stop offset="65%" stopColor="#F97316" stopOpacity="0.1" />
                  <stop offset="100%" stopColor="#F97316" stopOpacity="0" />
                </linearGradient>
              </defs>
              {[0.25, 0.5, 0.75].map((r) => (
                <line
                  key={r}
                  x1={padX}
                  x2={svgW - padX}
                  y1={padY + (svgH - padY * 2) * r}
                  y2={padY + (svgH - padY * 2) * r}
                  stroke={isDark ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.06)'}
                  strokeDasharray="3 4"
                />
              ))}
              {areaPath && <path d={areaPath} fill="url(#sitepointVelGrad)" />}
              {linePath && (
                <motion.path
                  d={linePath}
                  fill="none"
                  stroke="#F97316"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  initial={{ pathLength: 0 }}
                  animate={{ pathLength: 1 }}
                  transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
                />
              )}
              {highlightPoint && (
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
              )}
              {coords.map((c, idx) => {
                const isSelected = idx === activePointIdx;
                return (
                  <g
                    key={`${c.label}-${idx}`}
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredVelocityIdx(idx)}
                    onMouseLeave={() => setHoveredVelocityIdx(null)}
                  >
                    <circle cx={c.x} cy={c.y} r="12" fill="transparent" />
                    <circle
                      cx={c.x}
                      cy={c.y}
                      r={isSelected ? '5' : '3'}
                      fill={isSelected ? '#F97316' : isDark ? '#18181B' : '#FFFFFF'}
                      stroke="#F97316"
                      strokeWidth="2"
                    />
                  </g>
                );
              })}
            </svg>
            <div className="flex items-center justify-between text-[10px] text-[#9CA3AF] px-1 pt-1">
              {coords.map((c, idx) => (
                <span
                  key={`${c.label}-${idx}`}
                  className={`truncate max-w-[48px] transition-colors ${
                    idx === activePointIdx ? 'text-[#EA580C] font-semibold' : ''
                  }`}
                >
                  {c.label}
                </span>
              ))}
            </div>
          </div>
        </motion.div>
      </div>

      {/* ================================================================
          5. UNIVERSAL DELIVERY PIPELINE + OPERATIONAL HEALTH METERS
          ================================================================ */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left: Universal Execution Lifecycle */}
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.34, delay: 0.27, ease: [0.16, 1, 0.3, 1] }}
          className="lg:col-span-7 bg-white sp-glass-card border border-[#EAECEF] rounded-2xl p-5 shadow-2xs flex flex-col justify-between"
        >
          <div className="flex items-center justify-between mb-5">
            <div>
              <h3 className="text-sm font-semibold text-[#111827]">Execution Stage Pipeline</h3>
              <p className="text-[11px] text-[#6B7280] mt-0.5">
                Delivery lifecycle mapped from live completion ({overallCompletionPct.toFixed(1)}%)
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums font-semibold text-[#EA580C]">
              Stage {Math.min(5, Math.max(1, Math.ceil((overallCompletionPct || 1) / 20)))} / 5
            </span>
          </div>

          <div className="relative pt-2 pb-1">
            <div
              aria-hidden="true"
              className="hidden sm:block absolute top-6 left-7 right-7 h-1 rounded-full bg-[#F1F3F5]"
            >
              <motion.div
                initial={{ scaleX: 0 }}
                animate={{ scaleX: 1 }}
                transition={{ duration: 0.85, ease: [0.16, 1, 0.3, 1] }}
                style={{
                  width: `${Math.min(100, Math.max(overallCompletionPct > 0 ? 6 : 0, overallCompletionPct))}%`,
                  transformOrigin: 'left',
                }}
                className="h-full rounded-full bg-gradient-to-r from-[#EA580C] via-[#F97316] to-[#FDBA74]"
              />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 relative z-10">
              {EXECUTION_STAGES.map((stage) => {
                const Icon = stage.icon;
                const isDone = overallCompletionPct >= stage.range[1];
                const isActive =
                  overallCompletionPct >= stage.range[0] && overallCompletionPct < stage.range[1];
                return (
                  <div key={stage.id} className="flex flex-col items-start sm:items-center text-left sm:text-center">
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center border transition-all ${
                        isDone
                          ? 'bg-[#F97316] border-[#F97316] text-white shadow-[0_6px_16px_-6px_rgba(249,115,22,0.6)]'
                          : isActive
                          ? 'bg-[#FFF7ED] border-[#F97316] text-[#EA580C] shadow-[0_0_0_4px_rgba(249,115,22,0.14)]'
                          : 'bg-[#F9FAFB] border-[#EAECEF] text-[#9CA3AF]'
                      }`}
                    >
                      {isDone ? <Check className="w-4 h-4" /> : <Icon className="w-4 h-4" />}
                    </div>
                    <p
                      className={`text-xs font-semibold mt-2.5 ${
                        isDone || isActive ? 'text-[#111827]' : 'text-[#6B7280]'
                      }`}
                    >
                      {stage.label}
                    </p>
                    <p className="text-[10px] font-mono tabular-nums text-[#9CA3AF] mt-0.5">
                      {stage.range[0]}–{stage.range[1]}%
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </motion.div>

        {/* Right: Operational Health Ratio Meters */}
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.34, delay: 0.31, ease: [0.16, 1, 0.3, 1] }}
          className="lg:col-span-5 bg-white sp-glass-card border border-[#EAECEF] rounded-2xl p-5 shadow-2xs space-y-4"
        >
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-[#111827]">Operational Health</h3>
              <p className="text-[11px] text-[#6B7280] mt-0.5">Live ratios across active sites</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('analytics')}
              className="text-xs font-medium text-[#EA580C] hover:text-[#C2410C] inline-flex items-center gap-1 cursor-pointer"
            >
              <span>Analytics</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>

          <div className="space-y-3.5">
            {[
              {
                label: 'Workforce attendance',
                value: avgAttendanceRate,
                display: avgAttendanceRate > 0 ? `${avgAttendanceRate.toFixed(1)}%` : '0%',
                bar: 'from-[#EA580C] to-[#FB923C]',
              },
              {
                label: 'Task completion rate',
                value: donePct,
                display: `${donePct.toFixed(0)}%`,
                bar: 'from-[#059669] to-[#34D399]',
              },
              {
                label: 'Active execution share',
                value: activeExecutionPct,
                display: `${activeExecutionPct}%`,
                bar: 'from-[#D97706] to-[#FBBF24]',
              },
              {
                label: 'Alert stability index',
                value: alertStabilityPct,
                display: `${alertStabilityPct}%`,
                bar: criticalItemsCount > 0 ? 'from-[#DC2626] to-[#F87171]' : 'from-[#059669] to-[#10B981]',
              },
            ].map((meter, idx) => (
              <div key={meter.label} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#4B5563] font-medium">{meter.label}</span>
                  <span className="font-mono tabular-nums font-semibold text-[#111827]">
                    {meter.display}
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-[#F3F4F6] overflow-hidden">
                  <motion.div
                    initial={{ scaleX: 0 }}
                    animate={{ scaleX: 1 }}
                    transition={{ duration: 0.7, delay: 0.15 + idx * 0.06, ease: [0.16, 1, 0.3, 1] }}
                    style={{
                      width: `${Math.min(100, Math.max(meter.value > 0 ? 4 : 0, meter.value))}%`,
                      transformOrigin: 'left',
                    }}
                    className={`h-full rounded-full bg-gradient-to-r ${meter.bar}`}
                  />
                </div>
              </div>
            ))}
          </div>
        </motion.div>
      </div>

      {/* ================================================================
          6. BOTTOM ROW: FILTERABLE RECENT TASKS + ALERTS FEED
          ================================================================ */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.34, delay: 0.34, ease: [0.16, 1, 0.3, 1] }}
          className="lg:col-span-7 bg-white sp-glass-card border border-[#EAECEF] rounded-2xl p-5 shadow-2xs"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3.5">
            <div>
              <h3 className="text-sm font-semibold text-[#111827]">Recent Tasks</h3>
              <p className="text-[11px] text-[#6B7280] mt-0.5">Filter latest field items inline</p>
            </div>

            <div className="flex items-center gap-3">
              <div className="inline-flex items-center p-0.5 rounded-lg bg-[#F3F4F6] border border-[#EAECEF]">
                {(
                  [
                    { key: 'all', label: 'All' },
                    { key: 'active', label: 'Active' },
                    { key: 'done', label: 'Done' },
                    { key: 'blocked', label: 'Blocked' },
                  ] as Array<{ key: TaskFilter; label: string }>
                ).map((tab) => {
                  const active = taskFilter === tab.key;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      data-active={active ? 'true' : 'false'}
                      onClick={() => setTaskFilter(tab.key)}
                      className={`sp-no-hover sp-nav-pill relative px-2.5 py-1 rounded-md text-[11px] font-medium cursor-pointer whitespace-nowrap ${
                        active
                          ? 'text-[#111827] dark:text-[#F4F4F5]'
                          : 'text-[#6B7280]'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="task-filter-pill"
                          transition={{ type: 'spring', stiffness: 500, damping: 38 }}
                          className="sp-active-pill absolute inset-0 rounded-md bg-[#FFF7ED] dark:bg-[#F97316]/18 shadow-2xs border border-[#FED7AA] dark:border-[#F97316]/50 transition-[border-color,box-shadow,filter] duration-150"
                        />
                      )}
                      <span className="relative z-10">{tab.label}</span>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => onNavigateTab('tasks')}
                className="sp-no-hover text-xs font-semibold text-[#EA580C] hover:text-[#C2410C] dark:hover:text-[#FDBA74] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap transition-colors"
              >
                <span>View all</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#F1F3F5] text-[#6B7280]">
                  <th className="py-2.5 pr-3 font-medium">S/N</th>
                  <th className="py-2.5 pr-3 font-medium">Task</th>
                  <th className="py-2.5 pr-3 font-medium">Site</th>
                  <th className="py-2.5 pr-3 font-medium">Due Date</th>
                  <th className="py-2.5 font-medium text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F3F5]">
                {filteredTasks.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-[#6B7280]">
                      <ClipboardList className="w-5 h-5 text-[#9CA3AF] mx-auto mb-1.5" />
                      <p>
                        {taskFilter === 'all'
                          ? 'No tasks recorded yet for the selected site scope.'
                          : `No ${taskFilter} tasks in this site scope.`}
                      </p>
                      <button
                        type="button"
                        onClick={() => onNavigateTab('tasks')}
                        className="mt-3 px-3 py-1.5 rounded-lg bg-[#FFF7ED] border border-[#FED7AA] text-xs font-medium text-[#EA580C] hover:bg-[#FFEDD5] transition-colors cursor-pointer"
                      >
                        Create task
                      </button>
                    </td>
                  </tr>
                ) : (
                  filteredTasks.map((t, idx) => (
                    <tr
                      key={t.id}
                      onClick={() => onNavigateTab('tasks')}
                      className="hover:bg-[#F9FAFB] transition-colors cursor-pointer"
                    >
                      <td className="py-3 pr-3 font-mono text-[#9CA3AF] tabular-nums">
                        {String(idx + 1).padStart(2, '0')}
                      </td>
                      <td className="py-3 pr-3 font-medium text-[#111827] max-w-[200px] truncate">
                        {t.title}
                      </td>
                      <td className="py-3 pr-3 text-[#4B5563] max-w-[130px] truncate">
                        {t.site}
                      </td>
                      <td
                        className={`py-3 pr-3 font-mono tabular-nums ${
                          t.isOverdue ? 'text-[#DC2626] font-semibold' : 'text-[#6B7280]'
                        }`}
                      >
                        {t.dueDate}
                      </td>
                      <td className="py-3 text-right font-semibold whitespace-nowrap">
                        {t.status.toLowerCase() === 'done' ? (
                          <span className="text-[#059669]">Done</span>
                        ) : t.status.toLowerCase() === 'in_progress' ? (
                          <span className="text-[#EA580C]">In Progress</span>
                        ) : t.status.toLowerCase() === 'blocked' ? (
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

        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.34, delay: 0.37, ease: [0.16, 1, 0.3, 1] }}
          className="lg:col-span-5 bg-white sp-glass-card border border-[#EAECEF] rounded-2xl p-5 shadow-2xs"
        >
          <div className="flex items-center justify-between mb-3.5">
            <div>
              <h3 className="text-sm font-semibold text-[#111827]">Alerts &amp; Activity</h3>
              <p className="text-[11px] text-[#6B7280] mt-0.5">Priority issues &amp; maintenance</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('analytics')}
              className="text-xs font-semibold text-[#EA580C] hover:text-[#C2410C] inline-flex items-center gap-1 cursor-pointer"
            >
              <span>Details</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#F1F3F5] text-[#6B7280]">
                  <th className="py-2.5 pr-3 font-medium">Item</th>
                  <th className="py-2.5 pr-3 font-medium">Type</th>
                  <th className="py-2.5 font-medium text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F3F5]">
                {combinedAlerts.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="py-10 text-center text-[#6B7280]">
                      <div className="w-10 h-10 rounded-full bg-[#ECFDF5] border border-[#BBF7D0] flex items-center justify-center mx-auto mb-2">
                        <CheckCircle2 className="w-5 h-5 text-[#10B981]" />
                      </div>
                      <p className="font-semibold text-[#111827] text-xs">All operations clear</p>
                      <p className="text-[11px] text-[#6B7280] mt-0.5 max-w-[220px] mx-auto">
                        No blocked tasks, low stock alerts, or equipment breakdowns detected.
                      </p>
                    </td>
                  </tr>
                ) : (
                  combinedAlerts.map((item) => (
                    <tr
                      key={item.id}
                      onClick={() => onNavigateTab(item.linkTab)}
                      className="hover:bg-[#F9FAFB] transition-colors cursor-pointer"
                    >
                      <td className="py-3 pr-3 font-medium text-[#111827] max-w-[180px] truncate">
                        {item.title}
                      </td>
                      <td className="py-3 pr-3 text-[#4B5563] whitespace-nowrap">
                        {item.category}
                      </td>
                      <td className={`py-3 text-right font-semibold whitespace-nowrap ${item.statusColor}`}>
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
