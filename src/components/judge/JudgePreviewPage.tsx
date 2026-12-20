import React, { useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  AlertTriangle,
  ArrowLeftRight,
  BarChart3,
  Boxes,
  Building2,
  Check,
  CheckCircle2,
  CheckSquare,
  FileText,
  HardHat,
  Home,
  LogIn,
  MapPin,
  Plus,
  Presentation,
  RotateCcw,
  ShieldCheck,
  Truck,
  Users,
  Wrench,
  XCircle,
} from 'lucide-react';
import reportPhoto from '../../assets/images/sitepoint_field_report_1797747360930.jpg';
import logisticsPhoto from '../../assets/images/sitepoint_logistics_yard_1797747359821.jpg';
import fleetPhoto from '../../assets/images/sitepoint_equipment_fleet_1797747359352.jpg';
import heroPhoto from '../../assets/images/sitepoint_hero_site_1797747357261.jpg';
import {
  DemoApproval,
  DemoEquipment,
  DemoMaterial,
  DemoReport,
  DemoRole,
  DemoSite,
  DemoTask,
  DemoTransfer,
  DemoWorker,
  INITIAL_APPROVALS,
  INITIAL_EQUIPMENT,
  INITIAL_MATERIALS,
  INITIAL_REPORTS,
  INITIAL_SITES,
  INITIAL_TASKS,
  INITIAL_TRANSFERS,
  INITIAL_WORKERS,
  JudgeTab,
  MONTHLY_ACTIVITY,
} from './judgeSeedData.ts';

const PHOTO_MAP = {
  report: reportPhoto,
  logistics: logisticsPhoto,
  fleet: fleetPhoto,
  hero: heroPhoto,
};

const NAV_ITEMS: { id: JudgeTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'overview', label: 'Overview', icon: BarChart3 },
  { id: 'sites', label: 'Sites', icon: Building2 },
  { id: 'tasks', label: 'Tasks', icon: CheckSquare },
  { id: 'reports', label: 'Daily Reports', icon: FileText },
  { id: 'materials', label: 'Materials & Stock', icon: Boxes },
  { id: 'workforce', label: 'Workforce', icon: Users },
  { id: 'equipment', label: 'Equipment', icon: Truck },
  { id: 'approvals', label: 'Approvals', icon: AlertTriangle },
];

const ROLE_META: Record<DemoRole, { label: string; desc: string; icon: React.ComponentType<{ className?: string }> }> = {
  BOSS: { label: 'Owner (Boss)', desc: 'Full portfolio & approvals', icon: ShieldCheck },
  PM: { label: 'Project Manager', desc: 'Tasks, stock & dispatches', icon: Building2 },
  SE: { label: 'Site Engineer', desc: 'Field logs, roll call & gear', icon: HardHat },
};

export interface JudgePreviewPageProps {
  onBackToSite: () => void;
  onOpenSignIn: () => void;
  onOpenPitch: () => void;
}

export const JudgePreviewPage: React.FC<JudgePreviewPageProps> = ({
  onBackToSite,
  onOpenSignIn,
  onOpenPitch,
}) => {
  const [role, setRole] = useState<DemoRole>('BOSS');
  const [activeTab, setActiveTab] = useState<JudgeTab>('overview');
  const [selectedSiteId, setSelectedSiteId] = useState<string>('ALL');

  const [sites, setSites] = useState<DemoSite[]>(INITIAL_SITES);
  const [tasks, setTasks] = useState<DemoTask[]>(INITIAL_TASKS);
  const [reports, setReports] = useState<DemoReport[]>(INITIAL_REPORTS);
  const [materials, setMaterials] = useState<DemoMaterial[]>(INITIAL_MATERIALS);
  const [transfers, setTransfers] = useState<DemoTransfer[]>(INITIAL_TRANSFERS);
  const [workers, setWorkers] = useState<DemoWorker[]>(INITIAL_WORKERS);
  const [equipment, setEquipment] = useState<DemoEquipment[]>(INITIAL_EQUIPMENT);
  const [approvals, setApprovals] = useState<DemoApproval[]>(INITIAL_APPROVALS);

  const [toast, setToast] = useState<string | null>(null);

  // Quick interactive form states
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newSiteName, setNewSiteName] = useState('');
  const [newSiteType, setNewSiteType] = useState<'High-Rise' | 'Infrastructure' | 'Industrial'>('High-Rise');
  const [newReportSummary, setNewReportSummary] = useState('');
  const [newReportWeather, setNewReportWeather] = useState('Clear · 26°C');

  const notify = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((prev) => (prev === msg ? null : prev)), 2600);
  };

  const resetDemo = () => {
    setSites(INITIAL_SITES);
    setTasks(INITIAL_TASKS);
    setReports(INITIAL_REPORTS);
    setMaterials(INITIAL_MATERIALS);
    setTransfers(INITIAL_TRANSFERS);
    setWorkers(INITIAL_WORKERS);
    setEquipment(INITIAL_EQUIPMENT);
    setApprovals(INITIAL_APPROVALS);
    setSelectedSiteId('ALL');
    notify('Demo sandbox reset to initial state.');
  };

  const siteNameById = useMemo(
    () => Object.fromEntries(sites.map((s) => [s.id, s.name])),
    [sites]
  );

  const matchesSite = (siteId: string) => selectedSiteId === 'ALL' || siteId === selectedSiteId;

  const filteredTasks = tasks.filter((t) => matchesSite(t.siteId));
  const filteredReports = reports.filter((r) => matchesSite(r.siteId));
  const filteredMaterials = materials.filter((m) => matchesSite(m.siteId));
  const filteredWorkers = workers.filter((w) => matchesSite(w.siteId));
  const filteredEquipment = equipment.filter((e) => matchesSite(e.siteId));
  const filteredApprovals = approvals.filter((a) => matchesSite(a.siteId));

  const pendingApprovalsCount = approvals.filter((a) => a.status === 'Pending').length;
  const lowStockCount = filteredMaterials.filter((m) => m.onHand < m.minLevel).length;
  const blockedTasksCount = filteredTasks.filter((t) => t.status === 'BLOCKED').length;
  const doneTasksCount = filteredTasks.filter((t) => t.status === 'DONE').length;
  const presentWorkersCount = filteredWorkers.filter((w) => w.attendance === 'Present').length;

  const handleAddTask = (e: React.FormEvent) => {
    e.preventDefault();
    const title = newTaskTitle.trim();
    if (!title) return;
    const siteId = selectedSiteId === 'ALL' ? sites[0].id : selectedSiteId;
    setTasks((prev) => [
      {
        id: `t-${Date.now()}`,
        siteId,
        title,
        assignee: role === 'SE' ? 'Site Field Crew' : 'Vikram Joshi',
        priority: 'High',
        status: 'TODO',
        due: 'Today',
        category: 'General',
      },
      ...prev,
    ]);
    setNewTaskTitle('');
    notify(`Task added to ${siteNameById[siteId]}`);
  };

  const cycleTaskStatus = (taskId: string) => {
    const order: DemoTask['status'][] = ['TODO', 'IN_PROGRESS', 'BLOCKED', 'DONE'];
    setTasks((prev) =>
      prev.map((t) => {
        if (t.id !== taskId) return t;
        const next = order[(order.indexOf(t.status) + 1) % order.length];
        return { ...t, status: next, due: next === 'DONE' ? 'Completed' : t.due };
      })
    );
    notify('Task status updated (demo sandbox).');
  };

  const handleAddSite = (e: React.FormEvent) => {
    e.preventDefault();
    const name = newSiteName.trim();
    if (!name) return;
    const id = `site-${Date.now()}`;
    setSites((prev) => [
      ...prev,
      {
        id,
        name,
        code: `SP-${Math.floor(10 + Math.random() * 89)}`,
        type: newSiteType,
        location: 'New Region',
        manager: 'Assigned PM',
        progress: 8,
        status: 'Active',
        crewCount: 12,
        openAlerts: 0,
      },
    ]);
    setNewSiteName('');
    notify(`Created demo site "${name}"`);
  };

  const handleAddReport = (e: React.FormEvent) => {
    e.preventDefault();
    const summary = newReportSummary.trim();
    if (!summary) return;
    const siteId = selectedSiteId === 'ALL' ? sites[0].id : selectedSiteId;
    setReports((prev) => [
      {
        id: `r-${Date.now()}`,
        siteId,
        date: 'Just now',
        author: role === 'BOSS' ? 'Owner Review' : role === 'PM' ? 'Project Manager' : 'Field Engineer',
        role: ROLE_META[role].label,
        weather: newReportWeather,
        workers: sites.find((s) => s.id === siteId)?.crewCount || 24,
        summary,
        photo: 'hero',
      },
      ...prev,
    ]);
    setNewReportSummary('');
    notify('Daily site report submitted.');
  };

  const adjustMaterial = (id: string, delta: number) => {
    setMaterials((prev) =>
      prev.map((m) =>
        m.id === id
          ? { ...m, onHand: Math.max(0, Number((m.onHand + delta).toFixed(1))), lastUpdated: 'Just now' }
          : m
      )
    );
    notify(delta > 0 ? 'Stock receipt recorded.' : 'Daily usage logged.');
  };

  const advanceTransfer = (id: string) => {
    setTransfers((prev) =>
      prev.map((tr) => {
        if (tr.id !== id) return tr;
        const next: DemoTransfer['status'] =
          tr.status === 'Pending' ? 'In Transit' : tr.status === 'In Transit' ? 'Delivered' : 'Delivered';
        return { ...tr, status: next };
      })
    );
    notify('Transfer status advanced.');
  };

  const toggleAttendance = (id: string) => {
    const order: DemoWorker['attendance'][] = ['Present', 'Late', 'Absent'];
    setWorkers((prev) =>
      prev.map((w) => {
        if (w.id !== id) return w;
        return { ...w, attendance: order[(order.indexOf(w.attendance) + 1) % order.length] };
      })
    );
  };

  const cycleEquipmentStatus = (id: string) => {
    const order: DemoEquipment['status'][] = ['Operational', 'Maintenance', 'Idle'];
    setEquipment((prev) =>
      prev.map((eq) =>
        eq.id === id ? { ...eq, status: order[(order.indexOf(eq.status) + 1) % order.length] } : eq
      )
    );
    notify('Equipment status updated.');
  };

  const decideApproval = (id: string, decision: 'Approved' | 'Rejected') => {
    setApprovals((prev) => prev.map((a) => (a.id === id ? { ...a, status: decision } : a)));
    notify(`Request ${decision.toLowerCase()}.`);
  };

  const statusBadge = (status: DemoTask['status']) => {
    if (status === 'DONE') return 'bg-[#0F2418] text-[#4ADE80] border-[#22C55E]/35';
    if (status === 'BLOCKED') return 'bg-[#2A1417] text-[#F87171] border-[#EF4444]/40';
    if (status === 'IN_PROGRESS') return 'bg-[#26180F] text-[#FB923C] border-[#F97316]/40';
    return 'bg-[#1B1B24] text-[#D4D4D8] border-[#2E2E3A]';
  };

  return (
    <div className="min-h-screen bg-[#09090B] text-[#F4F4F5] font-sans flex flex-col">
      {/* Persistent Judge Preview Ribbon */}
      <div className="sticky top-0 z-50 bg-[#140F0C] border-b border-[#7C3512] px-4 sm:px-6 py-2">
        <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src="/assets/logos/sitepoint-circular.png?v=2"
              alt="SITEPOINT"
              className="w-6 h-6 rounded-full object-contain shrink-0"
            />
            <span className="font-mono text-[10px] sm:text-[11px] font-bold tracking-widest text-[#FB923C] uppercase shrink-0">
              Judge Live Preview
            </span>
            <span className="hidden md:inline text-xs text-[#E4E4E7] truncate">
              Zero-login interactive sandbox — explore every module with realistic demo data.
            </span>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={resetDemo}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#1F1713] hover:bg-[#2B1F19] border border-[#7C3512]/70 text-[11px] text-[#FED7AA] cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span className="hidden sm:inline">Reset</span>
            </button>
            <button
              type="button"
              onClick={onOpenPitch}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#1F1713] hover:bg-[#2B1F19] border border-[#7C3512]/70 text-[11px] text-[#FED7AA] cursor-pointer"
            >
              <Presentation className="w-3 h-3" />
              <span>Pitch Deck</span>
            </button>
            <button
              type="button"
              onClick={onOpenSignIn}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#1A1A22] hover:bg-[#262632] border border-[#2E2E3A] text-[11px] text-[#E4E4E7] cursor-pointer"
            >
              <LogIn className="w-3 h-3" />
              <span className="hidden sm:inline">Real Login</span>
            </button>
            <button
              type="button"
              onClick={onBackToSite}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#F97316] hover:bg-[#EA580C] text-[11px] font-semibold text-white cursor-pointer"
            >
              <Home className="w-3 h-3" />
              <span>Home</span>
            </button>
          </div>
        </div>
      </div>

      {/* Workspace Shell */}
      <div className="flex-1 flex flex-col lg:flex-row max-w-[1440px] w-full mx-auto">
        {/* Left Sidebar */}
        <aside className="lg:w-64 shrink-0 border-b lg:border-b-0 lg:border-r border-[#1E1E27] bg-[#0B0B0F] p-4 flex flex-col gap-5">
          {/* Role Switcher */}
          <div>
            <p className="font-mono text-[10px] uppercase tracking-widest text-[#71717A] mb-2">
              Switch Judge View Role
            </p>
            <div className="grid grid-cols-3 lg:grid-cols-1 gap-1.5">
              {(['BOSS', 'PM', 'SE'] as DemoRole[]).map((r) => {
                const Icon = ROLE_META[r].icon;
                const active = role === r;
                return (
                  <button
                    key={r}
                    type="button"
                    onClick={() => {
                      setRole(r);
                      notify(`Switched preview perspective to ${ROLE_META[r].label}`);
                    }}
                    className={`sp-no-hover flex items-center gap-2.5 px-3 py-2 rounded-lg border text-left transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#1A130F] border-[#F97316]/60 text-[#FDBA74]'
                        : 'bg-[#111116] border-[#22222C] text-[#A1A1AA] hover:border-[#F97316]/40 hover:text-white'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold truncate">{ROLE_META[r].label}</p>
                      <p className="text-[10px] text-[#71717A] hidden lg:block truncate">{ROLE_META[r].desc}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Module Navigation */}
          <nav className="flex lg:flex-col gap-1 overflow-x-auto pb-1 lg:pb-0">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              const badge =
                item.id === 'approvals' && pendingApprovalsCount > 0
                  ? pendingApprovalsCount
                  : item.id === 'materials' && lowStockCount > 0
                  ? lowStockCount
                  : item.id === 'tasks' && blockedTasksCount > 0
                  ? blockedTasksCount
                  : null;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`sp-no-hover flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 border ${
                    active
                      ? 'bg-[#1A130F] border-[#F97316]/55 text-[#FB923C]'
                      : 'bg-transparent border-transparent text-[#A1A1AA] hover:bg-[#14141B] hover:border-[#262632] hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="w-4 h-4" />
                    <span>{item.label}</span>
                  </span>
                  {badge !== null && (
                    <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-[#F97316]/20 text-[#FB923C]">
                      {badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Demo Workspace Info */}
          <div className="hidden lg:block mt-auto rounded-xl bg-[#111116] border border-[#22222C] p-3.5 space-y-1.5">
            <p className="font-mono text-[9px] uppercase tracking-widest text-[#FB923C]">Sandbox Mode</p>
            <p className="text-[11px] text-[#A1A1AA] leading-relaxed">
              Every action works live in your browser without touching real customer data or requiring a password.
            </p>
          </div>
        </aside>

        {/* Main Content Canvas */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 overflow-x-clip">
          {/* Top Page Header + Global Site Switcher */}
          <div className="flex flex-wrap items-center justify-between gap-4 pb-6 mb-6 border-b border-[#1E1E27]">
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#FB923C]">
                SITEPOINT Workspace · {ROLE_META[role].label}
              </p>
              <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-white mt-1">
                {NAV_ITEMS.find((n) => n.id === activeTab)?.label}
              </h1>
            </div>

            <div className="flex items-center gap-2.5">
              <label htmlFor="judge-site-filter" className="text-xs text-[#71717A] hidden sm:inline">
                Site Scope:
              </label>
              <select
                id="judge-site-filter"
                value={selectedSiteId}
                onChange={(e) => setSelectedSiteId(e.target.value)}
                className="px-3.5 py-2 rounded-lg bg-[#111116] border border-[#262632] text-xs font-medium text-white focus:border-[#F97316] focus:outline-none cursor-pointer"
              >
                <option value="ALL">All Sites ({sites.length})</option>
                {sites.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.code})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <AnimatePresence mode="wait">
            <motion.div
              key={`${activeTab}-${selectedSiteId}-${role}`}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="space-y-6"
            >
              {/* ================= OVERVIEW ================= */}
              {activeTab === 'overview' && (
                <>
                  <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
                    {[
                      { label: 'Active Sites', value: sites.length, sub: `${sites.reduce((a, s) => a + s.crewCount, 0)} crew deployed`, accent: false },
                      { label: 'Tasks Completed', value: `${doneTasksCount}/${filteredTasks.length}`, sub: `${blockedTasksCount} blocked`, accent: true },
                      { label: 'Low Stock Alerts', value: lowStockCount, sub: 'Below minimum threshold', accent: lowStockCount > 0 },
                      { label: 'Pending Approvals', value: pendingApprovalsCount, sub: 'Awaiting Boss review', accent: pendingApprovalsCount > 0 },
                    ].map((k) => (
                      <div key={k.label} className="rounded-2xl bg-[#111116] border border-[#24242F] p-5">
                        <p className="text-xs text-[#A1A1AA]">{k.label}</p>
                        <p className={`text-3xl font-semibold mt-2 tabular-nums ${k.accent ? 'text-[#FB923C]' : 'text-white'}`}>
                          {k.value}
                        </p>
                        <p className="text-[11px] font-mono text-[#71717A] mt-1">{k.sub}</p>
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
                    {/* Weekly Output Chart */}
                    <div className="xl:col-span-7 rounded-2xl bg-[#111116] border border-[#24242F] p-5 space-y-4">
                      <div className="flex items-center justify-between">
                        <div>
                          <h2 className="text-sm font-semibold text-white">Task &amp; Report Throughput</h2>
                          <p className="text-xs text-[#71717A]">6-week multi-site velocity trend</p>
                        </div>
                        <span className="font-mono text-[10px] text-[#FB923C]">Live Sandbox</span>
                      </div>
                      <div className="h-44 flex items-end gap-3 pt-4">
                        {MONTHLY_ACTIVITY.map((w) => (
                          <div key={w.label} className="flex-1 flex flex-col items-center gap-2 h-full justify-end">
                            <div className="w-full flex items-end justify-center gap-1.5 h-32">
                              <div
                                className="w-4 sm:w-6 rounded-t bg-gradient-to-t from-[#EA580C] to-[#FDBA74]"
                                style={{ height: `${Math.round((w.tasks / 55) * 100)}%` }}
                                title={`${w.tasks} tasks`}
                              />
                              <div
                                className="w-4 sm:w-6 rounded-t bg-[#2A2A38]"
                                style={{ height: `${Math.round((w.reports / 55) * 100)}%` }}
                                title={`${w.reports} reports`}
                              />
                            </div>
                            <span className="font-mono text-[10px] text-[#71717A]">{w.label}</span>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Quick Module Launchers */}
                    <div className="xl:col-span-5 rounded-2xl bg-[#111116] border border-[#24242F] p-5 space-y-3">
                      <h2 className="text-sm font-semibold text-white">Jump Into Any Workflow</h2>
                      <p className="text-xs text-[#71717A]">Click any card to test live interactions:</p>
                      <div className="grid grid-cols-2 gap-2.5 pt-1">
                        {[
                          { tab: 'tasks' as JudgeTab, title: 'Update Tasks', note: 'Cycle status live' },
                          { tab: 'reports' as JudgeTab, title: 'Submit Report', note: 'Adds to feed' },
                          { tab: 'materials' as JudgeTab, title: 'Adjust Stock', note: 'Receive / issue' },
                          { tab: 'workforce' as JudgeTab, title: 'Roll Call', note: 'Toggle attendance' },
                          { tab: 'equipment' as JudgeTab, title: 'Fleet Status', note: 'Flag service' },
                          { tab: 'approvals' as JudgeTab, title: 'Approvals', note: `${pendingApprovalsCount} pending` },
                        ].map((btn) => (
                          <button
                            key={btn.tab}
                            type="button"
                            onClick={() => setActiveTab(btn.tab)}
                            className="sp-no-hover text-left rounded-xl bg-[#16161E] hover:bg-[#1E1612] border border-[#262632] hover:border-[#F97316]/55 p-3 transition-colors cursor-pointer"
                          >
                            <p className="text-xs font-semibold text-white">{btn.title}</p>
                            <p className="text-[10px] text-[#A1A1AA] mt-0.5">{btn.note}</p>
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Portfolio Table */}
                  <div className="rounded-2xl bg-[#111116] border border-[#24242F] overflow-hidden">
                    <div className="px-5 py-4 border-b border-[#1E1E27] flex items-center justify-between">
                      <h2 className="text-sm font-semibold text-white">Active Construction Sites</h2>
                      <button
                        type="button"
                        onClick={() => setActiveTab('sites')}
                        className="text-xs font-medium text-[#FB923C] hover:underline cursor-pointer"
                      >
                        Manage sites →
                      </button>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-[#0E0E13] text-[#71717A] font-mono uppercase text-[10px]">
                          <tr>
                            <th className="px-5 py-3">Site</th>
                            <th className="px-4 py-3">Type</th>
                            <th className="px-4 py-3">Manager</th>
                            <th className="px-4 py-3">Progress</th>
                            <th className="px-4 py-3">Crew</th>
                            <th className="px-4 py-3">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#1E1E27]">
                          {sites.map((s) => (
                            <tr key={s.id} className="hover:bg-[#16161E]">
                              <td className="px-5 py-3.5 font-semibold text-white">{s.name}</td>
                              <td className="px-4 py-3.5 text-[#A1A1AA]">{s.type}</td>
                              <td className="px-4 py-3.5 text-[#D4D4D8]">{s.manager}</td>
                              <td className="px-4 py-3.5">
                                <div className="flex items-center gap-2">
                                  <div className="w-20 h-1.5 rounded-full bg-[#24242F] overflow-hidden">
                                    <div className="h-full bg-[#F97316]" style={{ width: `${s.progress}%` }} />
                                  </div>
                                  <span className="font-mono text-[11px] tabular-nums">{s.progress}%</span>
                                </div>
                              </td>
                              <td className="px-4 py-3.5 font-mono tabular-nums">{s.crewCount}</td>
                              <td className="px-4 py-3.5">
                                <span
                                  className={`px-2 py-0.5 rounded text-[10px] font-semibold border ${
                                    s.status === 'At Risk'
                                      ? 'bg-[#2A1417] text-[#F87171] border-[#EF4444]/35'
                                      : 'bg-[#0F2418] text-[#4ADE80] border-[#22C55E]/35'
                                  }`}
                                >
                                  {s.status}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </>
              )}

              {/* ================= SITES ================= */}
              {activeTab === 'sites' && (
                <>
                  <form
                    onSubmit={handleAddSite}
                    className="rounded-2xl bg-[#111116] border border-[#24242F] p-5 flex flex-wrap items-end gap-3"
                  >
                    <div className="flex-1 min-w-[200px]">
                      <label className="block text-[11px] text-[#A1A1AA] mb-1">Create Demo Site</label>
                      <input
                        value={newSiteName}
                        onChange={(e) => setNewSiteName(e.target.value)}
                        placeholder="e.g., Eastside Hospital Annex"
                        className="w-full px-3.5 py-2 rounded-lg bg-[#09090B] border border-[#262632] text-sm text-white focus:border-[#F97316] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#A1A1AA] mb-1">Project Type</label>
                      <select
                        value={newSiteType}
                        onChange={(e) => setNewSiteType(e.target.value as DemoSite['type'])}
                        className="px-3.5 py-2 rounded-lg bg-[#09090B] border border-[#262632] text-sm text-white focus:border-[#F97316] focus:outline-none"
                      >
                        <option value="High-Rise">High-Rise</option>
                        <option value="Infrastructure">Infrastructure</option>
                        <option value="Industrial">Industrial</option>
                      </select>
                    </div>
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#F97316] hover:bg-[#EA580C] text-xs font-semibold text-white cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      Add Site
                    </button>
                  </form>

                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                    {sites.map((s) => (
                      <div key={s.id} className="rounded-2xl bg-[#111116] border border-[#24242F] p-5 space-y-4">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="font-mono text-[10px] text-[#FB923C]">{s.code} · {s.type}</p>
                            <h3 className="text-base font-semibold text-white mt-0.5">{s.name}</h3>
                            <p className="text-xs text-[#A1A1AA] flex items-center gap-1 mt-1">
                              <MapPin className="w-3 h-3" /> {s.location}
                            </p>
                          </div>
                          <span className="px-2 py-0.5 rounded bg-[#18120F] border border-[#7C3512] text-[10px] font-mono text-[#FDBA74]">
                            {s.progress}%
                          </span>
                        </div>
                        <div className="w-full h-2 rounded-full bg-[#1E1E27] overflow-hidden">
                          <div className="h-full bg-gradient-to-r from-[#EA580C] to-[#FDBA74]" style={{ width: `${s.progress}%` }} />
                        </div>
                        <div className="flex items-center justify-between text-xs text-[#A1A1AA] pt-2 border-t border-[#1E1E27]">
                          <span>PM: <strong className="text-white">{s.manager}</strong></span>
                          <span>Crew: <strong className="text-white">{s.crewCount}</strong></span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedSiteId(s.id);
                            setActiveTab('tasks');
                          }}
                          className="w-full py-2 rounded-lg bg-[#16161E] hover:bg-[#1E1612] border border-[#262632] hover:border-[#F97316]/50 text-xs font-medium text-[#E4E4E7] hover:text-[#FB923C] cursor-pointer"
                        >
                          Open Site Tasks →
                        </button>
                      </div>
                    ))}
                  </div>
                </>
              )}

              {/* ================= TASKS ================= */}
              {activeTab === 'tasks' && (
                <>
                  <form
                    onSubmit={handleAddTask}
                    className="rounded-2xl bg-[#111116] border border-[#24242F] p-5 flex flex-wrap items-center gap-3"
                  >
                    <input
                      value={newTaskTitle}
                      onChange={(e) => setNewTaskTitle(e.target.value)}
                      placeholder="Add a new site task (e.g., Inspect Level 15 formwork)..."
                      className="flex-1 min-w-[240px] px-3.5 py-2.5 rounded-lg bg-[#09090B] border border-[#262632] text-sm text-white focus:border-[#F97316] focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#F97316] hover:bg-[#EA580C] text-xs font-semibold text-white cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      Create Task
                    </button>
                  </form>

                  <div className="space-y-2.5">
                    {filteredTasks.map((t) => (
                      <div
                        key={t.id}
                        className="rounded-xl bg-[#111116] border border-[#24242F] p-4 flex flex-wrap items-center justify-between gap-3"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-[10px] text-[#FB923C]">{siteNameById[t.siteId]}</span>
                            <span className="text-[10px] text-[#71717A]">· {t.category} · {t.priority} Priority</span>
                          </div>
                          <p className="text-sm font-semibold text-white mt-0.5">{t.title}</p>
                          <p className="text-xs text-[#A1A1AA] mt-0.5">Assignee: {t.assignee} · Due: {t.due}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => cycleTaskStatus(t.id)}
                          title="Click to cycle status"
                          className={`sp-no-hover px-3 py-1.5 rounded-lg border text-[11px] font-mono font-bold cursor-pointer ${statusBadge(t.status)}`}
                        >
                          {t.status.replace('_', ' ')} ↻
                        </button>
                      </div>
                    ))}
                  </div>
                </>
              )}

              {/* ================= DAILY REPORTS ================= */}
              {activeTab === 'reports' && (
                <>
                  <form
                    onSubmit={handleAddReport}
                    className="rounded-2xl bg-[#111116] border border-[#24242F] p-5 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="text-sm font-semibold text-white">Submit New Daily Site Report</h2>
                      <input
                        value={newReportWeather}
                        onChange={(e) => setNewReportWeather(e.target.value)}
                        className="px-3 py-1 rounded-lg bg-[#09090B] border border-[#262632] text-xs text-white focus:border-[#F97316] focus:outline-none"
                      />
                    </div>
                    <textarea
                      rows={2}
                      value={newReportSummary}
                      onChange={(e) => setNewReportSummary(e.target.value)}
                      placeholder="Summarize today's completed work, deliveries, or blockers..."
                      className="w-full px-3.5 py-2.5 rounded-lg bg-[#09090B] border border-[#262632] text-sm text-white focus:border-[#F97316] focus:outline-none resize-none"
                    />
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#F97316] hover:bg-[#EA580C] text-xs font-semibold text-white cursor-pointer"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      Post Report
                    </button>
                  </form>

                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                    {filteredReports.map((r) => (
                      <div key={r.id} className="rounded-2xl bg-[#111116] border border-[#24242F] overflow-hidden flex flex-col">
                        <img src={PHOTO_MAP[r.photo]} alt={r.summary} className="w-full h-40 object-cover" />
                        <div className="p-4 space-y-2 flex-1 flex flex-col justify-between">
                          <div>
                            <p className="font-mono text-[10px] text-[#FB923C]">{siteNameById[r.siteId]} · {r.date}</p>
                            <p className="text-xs text-[#E4E4E7] leading-relaxed mt-1.5">{r.summary}</p>
                          </div>
                          <div className="flex items-center justify-between pt-3 border-t border-[#1E1E27] text-[11px] text-[#A1A1AA]">
                            <span>{r.author} ({r.role})</span>
                            <span className="font-mono">{r.weather}</span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}

              {/* ================= MATERIALS & LOGISTICS ================= */}
              {activeTab === 'materials' && (
                <div className="space-y-6">
                  <div className="rounded-2xl bg-[#111116] border border-[#24242F] overflow-hidden">
                    <div className="px-5 py-4 border-b border-[#1E1E27]">
                      <h2 className="text-sm font-semibold text-white">Live Site Stock Ledger</h2>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-[#0E0E13] text-[#71717A] font-mono uppercase text-[10px]">
                          <tr>
                            <th className="px-5 py-3">Item</th>
                            <th className="px-4 py-3">Site</th>
                            <th className="px-4 py-3">On Hand</th>
                            <th className="px-4 py-3">Status</th>
                            <th className="px-4 py-3 text-right">Quick Log</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#1E1E27]">
                          {filteredMaterials.map((m) => {
                            const low = m.onHand < m.minLevel;
                            return (
                              <tr key={m.id}>
                                <td className="px-5 py-3.5">
                                  <p className="font-semibold text-white">{m.name}</p>
                                  <p className="font-mono text-[10px] text-[#71717A]">{m.sku}</p>
                                </td>
                                <td className="px-4 py-3.5 text-[#A1A1AA]">{siteNameById[m.siteId]}</td>
                                <td className="px-4 py-3.5 font-mono text-white">
                                  {m.onHand} {m.unit}
                                  <span className="text-[#71717A] ml-1.5">(min {m.minLevel})</span>
                                </td>
                                <td className="px-4 py-3.5">
                                  <span
                                    className={`px-2 py-0.5 rounded text-[10px] font-semibold border ${
                                      low
                                        ? 'bg-[#2A1417] text-[#F87171] border-[#EF4444]/35'
                                        : 'bg-[#0F2418] text-[#4ADE80] border-[#22C55E]/35'
                                    }`}
                                  >
                                    {low ? 'Low Stock' : 'Healthy'}
                                  </span>
                                </td>
                                <td className="px-4 py-3.5 text-right whitespace-nowrap space-x-1.5">
                                  <button
                                    type="button"
                                    onClick={() => adjustMaterial(m.id, 25)}
                                    className="px-2.5 py-1 rounded bg-[#0F2418] border border-[#22C55E]/35 text-[#4ADE80] text-[10px] font-mono cursor-pointer"
                                  >
                                    +25 Receive
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => adjustMaterial(m.id, -10)}
                                    className="px-2.5 py-1 rounded bg-[#1F1713] border border-[#F97316]/35 text-[#FB923C] text-[10px] font-mono cursor-pointer"
                                  >
                                    -10 Issue
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <div className="rounded-2xl bg-[#111116] border border-[#24242F] p-5 space-y-3">
                    <div className="flex items-center gap-2">
                      <ArrowLeftRight className="w-4 h-4 text-[#FB923C]" />
                      <h2 className="text-sm font-semibold text-white">Inter-Site Truck Transfers</h2>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      {transfers.map((tr) => (
                        <div key={tr.id} className="rounded-xl bg-[#16161E] border border-[#262632] p-4 space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="font-mono text-[10px] text-[#FB923C]">{tr.truck}</span>
                            <span className="text-[10px] font-mono text-[#D4D4D8]">{tr.status}</span>
                          </div>
                          <p className="text-xs font-semibold text-white">{tr.item} · {tr.qty}</p>
                          <p className="text-[11px] text-[#A1A1AA]">{tr.fromSite} → {tr.toSite}</p>
                          {tr.status !== 'Delivered' && (
                            <button
                              type="button"
                              onClick={() => advanceTransfer(tr.id)}
                              className="w-full py-1.5 rounded-lg bg-[#1F1713] border border-[#F97316]/45 text-[11px] font-medium text-[#FDBA74] cursor-pointer"
                            >
                              Mark as {tr.status === 'Pending' ? 'In Transit' : 'Delivered'}
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* ================= WORKFORCE ================= */}
              {activeTab === 'workforce' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#111116] border border-[#24242F] p-5">
                    <div>
                      <h2 className="text-sm font-semibold text-white">Daily Crew Roll Call</h2>
                      <p className="text-xs text-[#A1A1AA] mt-0.5">
                        Click any status badge to toggle Present / Late / Absent live.
                      </p>
                    </div>
                    <span className="font-mono text-xs text-[#4ADE80]">
                      {presentWorkersCount} / {filteredWorkers.length} Present Today
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
                    {filteredWorkers.map((w) => (
                      <div key={w.id} className="rounded-xl bg-[#111116] border border-[#24242F] p-4 flex items-center justify-between gap-3">
                        <div>
                          <p className="text-sm font-semibold text-white">{w.name}</p>
                          <p className="text-xs text-[#A1A1AA]">{w.trade} · {w.shift} Shift</p>
                          <p className="font-mono text-[10px] text-[#71717A] mt-0.5">{siteNameById[w.siteId]}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => toggleAttendance(w.id)}
                          className={`sp-no-hover px-3 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                            w.attendance === 'Present'
                              ? 'bg-[#0F2418] border-[#22C55E]/35 text-[#4ADE80]'
                              : w.attendance === 'Late'
                              ? 'bg-[#26180F] border-[#F97316]/40 text-[#FB923C]'
                              : 'bg-[#2A1417] border-[#EF4444]/40 text-[#F87171]'
                          }`}
                        >
                          {w.attendance}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* ================= EQUIPMENT ================= */}
              {activeTab === 'equipment' && (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                  {filteredEquipment.map((eq) => (
                    <div key={eq.id} className="rounded-2xl bg-[#111116] border border-[#24242F] p-5 space-y-3">
                      <div className="flex items-start justify-between">
                        <div>
                          <p className="font-mono text-[10px] text-[#FB923C]">{eq.assetCode} · {eq.category}</p>
                          <h3 className="text-base font-semibold text-white mt-0.5">{eq.name}</h3>
                          <p className="text-xs text-[#A1A1AA] mt-0.5">{siteNameById[eq.siteId]}</p>
                        </div>
                        <Wrench className="w-4 h-4 text-[#71717A]" />
                      </div>
                      <div className="flex items-center justify-between text-xs text-[#A1A1AA] pt-2 border-t border-[#1E1E27]">
                        <span>Hours: <strong className="text-white font-mono">{eq.hours}h</strong></span>
                        <span>Service: <strong className="text-white">{eq.lastService}</strong></span>
                      </div>
                      <button
                        type="button"
                        onClick={() => cycleEquipmentStatus(eq.id)}
                        className={`sp-no-hover w-full py-2 rounded-lg border text-xs font-semibold cursor-pointer ${
                          eq.status === 'Operational'
                            ? 'bg-[#0F2418] border-[#22C55E]/35 text-[#4ADE80]'
                            : eq.status === 'Maintenance'
                            ? 'bg-[#2A1417] border-[#EF4444]/40 text-[#F87171]'
                            : 'bg-[#1B1B24] border-[#2E2E3A] text-[#D4D4D8]'
                        }`}
                      >
                        {eq.status} (Click to Toggle)
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {/* ================= APPROVALS ================= */}
              {activeTab === 'approvals' && (
                <div className="space-y-3">
                  {filteredApprovals.map((a) => (
                    <div
                      key={a.id}
                      className="rounded-2xl bg-[#111116] border border-[#24242F] p-5 flex flex-wrap items-center justify-between gap-4"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-[10px] text-[#FB923C]">{a.type}</span>
                          <span className="text-[10px] text-[#71717A]">· {siteNameById[a.siteId]} · {a.submittedAt}</span>
                        </div>
                        <p className="text-sm font-semibold text-white mt-1">{a.title}</p>
                        <p className="text-xs text-[#A1A1AA] mt-0.5">
                          Requested by {a.requestedBy} · Estimate: <strong className="text-white">{a.amount}</strong>
                        </p>
                      </div>

                      {a.status === 'Pending' ? (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => decideApproval(a.id, 'Approved')}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0F2418] hover:bg-[#163623] border border-[#22C55E]/40 text-xs font-semibold text-[#4ADE80] cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                            Approve
                          </button>
                          <button
                            type="button"
                            onClick={() => decideApproval(a.id, 'Rejected')}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#2A1417] hover:bg-[#3A1B20] border border-[#EF4444]/40 text-xs font-semibold text-[#F87171] cursor-pointer"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            Reject
                          </button>
                        </div>
                      ) : (
                        <span
                          className={`px-3 py-1 rounded-lg border text-xs font-mono font-bold ${
                            a.status === 'Approved'
                              ? 'bg-[#0F2418] border-[#22C55E]/40 text-[#4ADE80]'
                              : 'bg-[#2A1417] border-[#EF4444]/40 text-[#F87171]'
                          }`}
                        >
                          {a.status}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      {/* Transient Toast */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            className="fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-xl bg-[#18120F] border border-[#F97316] text-xs font-medium text-[#FED7AA] shadow-2xl"
          >
            {toast}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
