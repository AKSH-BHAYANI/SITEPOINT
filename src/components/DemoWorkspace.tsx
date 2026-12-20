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
  RotateCcw,
  ShieldCheck,
  Truck,
  Users,
  Wrench,
  XCircle,
} from 'lucide-react';
import reportPhoto from '../assets/images/sitepoint_field_report_1797747360930.jpg';
import logisticsPhoto from '../assets/images/sitepoint_logistics_yard_1797747359821.jpg';
import fleetPhoto from '../assets/images/sitepoint_equipment_fleet_1797747359352.jpg';
import heroPhoto from '../assets/images/sitepoint_hero_site_1797747357261.jpg';
import { SitepointWordmark3D } from './SitepointWordmark3D.tsx';

type DemoRole = 'BOSS' | 'PM' | 'SE';
type DemoTab =
  | 'overview'
  | 'sites'
  | 'tasks'
  | 'reports'
  | 'materials'
  | 'workforce'
  | 'equipment'
  | 'approvals';

interface DemoSite {
  id: string;
  name: string;
  code: string;
  type: 'High-Rise' | 'Infrastructure' | 'Industrial';
  location: string;
  manager: string;
  progress: number;
  status: 'Active' | 'Ahead' | 'At Risk';
  crewCount: number;
}

interface DemoTask {
  id: string;
  siteId: string;
  title: string;
  assignee: string;
  priority: 'High' | 'Medium' | 'Low';
  status: 'TODO' | 'IN_PROGRESS' | 'BLOCKED' | 'DONE';
  due: string;
  category: string;
}

interface DemoReport {
  id: string;
  siteId: string;
  date: string;
  author: string;
  role: string;
  weather: string;
  summary: string;
  photo: 'report' | 'logistics' | 'fleet' | 'hero';
}

interface DemoMaterial {
  id: string;
  siteId: string;
  sku: string;
  name: string;
  unit: string;
  onHand: number;
  minLevel: number;
}

interface DemoTransfer {
  id: string;
  fromSite: string;
  toSite: string;
  item: string;
  qty: string;
  truck: string;
  status: 'Pending' | 'In Transit' | 'Delivered';
}

interface DemoWorker {
  id: string;
  siteId: string;
  name: string;
  trade: string;
  shift: 'Day' | 'Night';
  attendance: 'Present' | 'Late' | 'Absent';
}

interface DemoEquipment {
  id: string;
  siteId: string;
  assetCode: string;
  name: string;
  category: string;
  status: 'Operational' | 'Maintenance' | 'Idle';
  hours: number;
  lastService: string;
}

interface DemoApproval {
  id: string;
  siteId: string;
  type: string;
  title: string;
  requestedBy: string;
  amount: string;
  submittedAt: string;
  status: 'Pending' | 'Approved' | 'Rejected';
}

const PHOTO_MAP = {
  report: reportPhoto,
  logistics: logisticsPhoto,
  fleet: fleetPhoto,
  hero: heroPhoto,
};

const INITIAL_SITES: DemoSite[] = [
  { id: 'site-a', name: 'Harborline Tower A', code: 'HLT-01', type: 'High-Rise', location: 'Surat Waterfront', manager: 'Rohan Patel', progress: 72, status: 'Ahead', crewCount: 48 },
  { id: 'site-b', name: 'Metro West Viaduct', code: 'MWV-04', type: 'Infrastructure', location: 'NH-48 Corridor', manager: 'Meera Desai', progress: 54, status: 'At Risk', crewCount: 36 },
  { id: 'site-c', name: 'Solstice Logistics Park', code: 'SLP-09', type: 'Industrial', location: 'Vapi Industrial Zone', manager: 'Karan Shah', progress: 86, status: 'Active', crewCount: 24 },
];

const INITIAL_TASKS: DemoTask[] = [
  { id: 't1', siteId: 'site-a', title: 'Level 14 post-tension slab pour', assignee: 'Vikram Joshi', priority: 'High', status: 'IN_PROGRESS', due: 'Today', category: 'Structural' },
  { id: 't2', siteId: 'site-a', title: 'Curtain wall bracket QA inspection', assignee: 'Neha Kulkarni', priority: 'Medium', status: 'TODO', due: 'Tomorrow', category: 'Facade' },
  { id: 't3', siteId: 'site-b', title: 'Pier P-12 rebar cage sign-off', assignee: 'Arjun Nair', priority: 'High', status: 'BLOCKED', due: 'Today', category: 'Civil' },
  { id: 't4', siteId: 'site-b', title: 'Asphalt binder batch delivery check', assignee: 'Meera Desai', priority: 'High', status: 'IN_PROGRESS', due: 'Dec 21', category: 'Roadwork' },
  { id: 't5', siteId: 'site-c', title: 'Bay 4 laser screed floor finish', assignee: 'Karan Shah', priority: 'Medium', status: 'DONE', due: 'Completed', category: 'Concrete' },
  { id: 't6', siteId: 'site-c', title: 'Fire sprinkler pressure test', assignee: 'Deepak Verma', priority: 'Low', status: 'DONE', due: 'Completed', category: 'MEP' },
];

const INITIAL_REPORTS: DemoReport[] = [
  { id: 'r1', siteId: 'site-a', date: 'Dec 20, 2026', author: 'Vikram Joshi', role: 'Site Engineer', weather: 'Clear · 27°C', summary: 'Completed rebar tying across East Deck Zone B. Concrete pump primed for morning pour with zero safety issues.', photo: 'report' },
  { id: 'r2', siteId: 'site-b', date: 'Dec 20, 2026', author: 'Arjun Nair', role: 'Site Engineer', weather: 'Windy · 24°C', summary: 'Pier P-12 paused waiting on updated bearing pad drawing. Crew shifted to Pier P-13 shuttering.', photo: 'logistics' },
  { id: 'r3', siteId: 'site-c', date: 'Dec 19, 2026', author: 'Karan Shah', role: 'Project Manager', weather: 'Sunny · 28°C', summary: 'Bay 4 slab curing finished and dock frames cleared. Boom lift BL-09 queued for sensor calibration.', photo: 'fleet' },
];

const INITIAL_MATERIALS: DemoMaterial[] = [
  { id: 'm1', siteId: 'site-a', sku: 'CEM-OPC53', name: 'OPC 53 Grade Cement', unit: 'Bags', onHand: 420, minLevel: 200 },
  { id: 'm2', siteId: 'site-a', sku: 'STL-TMT16', name: 'TMT Steel Rebar (16mm)', unit: 'Tons', onHand: 18.5, minLevel: 12 },
  { id: 'm3', siteId: 'site-b', sku: 'BIT-VG30', name: 'Bitumen VG-30 Drums', unit: 'Drums', onHand: 22, minLevel: 40 },
  { id: 'm4', siteId: 'site-b', sku: 'AGG-20MM', name: 'Crushed Aggregate 20mm', unit: 'm³', onHand: 64, minLevel: 80 },
  { id: 'm5', siteId: 'site-c', sku: 'RMC-M35', name: 'Ready-Mix Concrete M35', unit: 'm³', onHand: 95, minLevel: 50 },
  { id: 'm6', siteId: 'site-a', sku: 'PLY-18SH', name: 'Shuttering Plywood 18mm', unit: 'Sheets', onHand: 110, minLevel: 150 },
];

const INITIAL_TRANSFERS: DemoTransfer[] = [
  { id: 'tr1', fromSite: 'Solstice Logistics Park', toSite: 'Harborline Tower A', item: 'Shuttering Plywood 18mm', qty: '80 Sheets', truck: 'GJ-05-BT-4412', status: 'In Transit' },
  { id: 'tr2', fromSite: 'Harborline Tower A', toSite: 'Metro West Viaduct', item: 'TMT Steel Rebar (16mm)', qty: '4.0 Tons', truck: 'GJ-01-HT-8820', status: 'Pending' },
  { id: 'tr3', fromSite: 'Solstice Logistics Park', toSite: 'Metro West Viaduct', item: 'Bitumen VG-30 Drums', qty: '15 Drums', truck: 'GJ-15-CK-3019', status: 'Delivered' },
];

const INITIAL_WORKERS: DemoWorker[] = [
  { id: 'w1', siteId: 'site-a', name: 'Ramesh Solanki', trade: 'Steel Fixer', shift: 'Day', attendance: 'Present' },
  { id: 'w2', siteId: 'site-a', name: 'Harish Chauhan', trade: 'Mason', shift: 'Day', attendance: 'Present' },
  { id: 'w3', siteId: 'site-a', name: 'Sandeep Yadav', trade: 'Crane Operator', shift: 'Day', attendance: 'Late' },
  { id: 'w4', siteId: 'site-b', name: 'Dinesh Rathod', trade: 'Excavator Op.', shift: 'Day', attendance: 'Present' },
  { id: 'w5', siteId: 'site-b', name: 'Farhan Shaikh', trade: 'Paver Crew Lead', shift: 'Night', attendance: 'Absent' },
  { id: 'w6', siteId: 'site-c', name: 'Manoj Parmar', trade: 'MEP Technician', shift: 'Day', attendance: 'Present' },
];

const INITIAL_EQUIPMENT: DemoEquipment[] = [
  { id: 'e1', siteId: 'site-a', assetCode: 'TC-02', name: 'Tower Crane 80T', category: 'Lifting', status: 'Operational', hours: 1420, lastService: 'Dec 12' },
  { id: 'e2', siteId: 'site-b', assetCode: 'EX-14', name: 'Hydraulic Excavator 210', category: 'Earthmoving', status: 'Maintenance', hours: 2180, lastService: 'Due Today' },
  { id: 'e3', siteId: 'site-b', assetCode: 'PV-06', name: 'Asphalt Paver AP655', category: 'Roadwork', status: 'Operational', hours: 865, lastService: 'Dec 08' },
  { id: 'e4', siteId: 'site-c', assetCode: 'BL-09', name: 'Articulated Boom Lift', category: 'Access', status: 'Idle', hours: 410, lastService: 'Dec 18' },
  { id: 'e5', siteId: 'site-a', assetCode: 'CP-03', name: 'Concrete Boom Pump 42m', category: 'Concrete', status: 'Operational', hours: 1095, lastService: 'Dec 15' },
];

const INITIAL_APPROVALS: DemoApproval[] = [
  { id: 'a1', siteId: 'site-b', type: 'Material Request', title: 'Urgent order: 35 Drums Bitumen VG-30', requestedBy: 'Meera Desai (PM)', amount: '₹2,45,000', submittedAt: '18m ago', status: 'Pending' },
  { id: 'a2', siteId: 'site-a', type: 'Site Transfer', title: 'Dispatch 4.0T TMT Rebar to Metro West', requestedBy: 'Rohan Patel (PM)', amount: 'Inter-Site', submittedAt: '1h ago', status: 'Pending' },
  { id: 'a3', siteId: 'site-b', type: 'Maintenance Cost', title: 'Excavator EX-14 hydraulic hose replacement', requestedBy: 'Arjun Nair (SE)', amount: '₹38,500', submittedAt: '3h ago', status: 'Pending' },
];

const WEEKLY_ACTIVITY = [
  { label: 'Wk 1', tasks: 24, reports: 18 },
  { label: 'Wk 2', tasks: 31, reports: 21 },
  { label: 'Wk 3', tasks: 28, reports: 24 },
  { label: 'Wk 4', tasks: 39, reports: 27 },
  { label: 'Wk 5', tasks: 44, reports: 29 },
  { label: 'Wk 6', tasks: 52, reports: 32 },
];

const NAV_ITEMS: { id: DemoTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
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
  BOSS: { label: 'Owner (Boss)', desc: 'Portfolio & approvals', icon: ShieldCheck },
  PM: { label: 'Project Manager', desc: 'Tasks & dispatches', icon: Building2 },
  SE: { label: 'Site Engineer', desc: 'Logs & roll call', icon: HardHat },
};

export interface DemoWorkspaceProps {
  onBackToSignIn: () => void;
  onBackToHome: () => void;
}

/**
 * Isolated in-memory interactive demo workspace triggered from the Login screen.
 * Uses sample data only — never touches Supabase, real user records, or hardcoded passwords.
 */
export const DemoWorkspace: React.FC<DemoWorkspaceProps> = ({
  onBackToSignIn,
  onBackToHome,
}) => {
  const [role, setRole] = useState<DemoRole>('BOSS');
  const [activeTab, setActiveTab] = useState<DemoTab>('overview');
  const [selectedSiteId, setSelectedSiteId] = useState<string>('ALL');

  const [sites, setSites] = useState<DemoSite[]>(INITIAL_SITES);
  const [tasks, setTasks] = useState<DemoTask[]>(INITIAL_TASKS);
  const [reports, setReports] = useState<DemoReport[]>(INITIAL_REPORTS);
  const [materials, setMaterials] = useState<DemoMaterial[]>(INITIAL_MATERIALS);
  const [transfers, setTransfers] = useState<DemoTransfer[]>(INITIAL_TRANSFERS);
  const [workers, setWorkers] = useState<DemoWorker[]>(INITIAL_WORKERS);
  const [equipment, setEquipment] = useState<DemoEquipment[]>(INITIAL_EQUIPMENT);
  const [approvals, setApprovals] = useState<DemoApproval[]>(INITIAL_APPROVALS);

  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newSiteName, setNewSiteName] = useState('');
  const [newSiteType, setNewSiteType] = useState<DemoSite['type']>('High-Rise');
  const [newReportSummary, setNewReportSummary] = useState('');
  const [toast, setToast] = useState<string | null>(null);

  const notify = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((prev) => (prev === msg ? null : prev)), 2400);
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
    notify('Sample data reset.');
  };

  const siteNameById = useMemo(() => Object.fromEntries(sites.map((s) => [s.id, s.name])), [sites]);
  const matchesSite = (siteId: string) => selectedSiteId === 'ALL' || siteId === selectedSiteId;

  const filteredTasks = tasks.filter((t) => matchesSite(t.siteId));
  const filteredReports = reports.filter((r) => matchesSite(r.siteId));
  const filteredMaterials = materials.filter((m) => matchesSite(m.siteId));
  const filteredWorkers = workers.filter((w) => matchesSite(w.siteId));
  const filteredEquipment = equipment.filter((e) => matchesSite(e.siteId));
  const filteredApprovals = approvals.filter((a) => matchesSite(a.siteId));

  const pendingApprovals = approvals.filter((a) => a.status === 'Pending').length;
  const lowStockCount = filteredMaterials.filter((m) => m.onHand < m.minLevel).length;
  const blockedCount = filteredTasks.filter((t) => t.status === 'BLOCKED').length;
  const doneCount = filteredTasks.filter((t) => t.status === 'DONE').length;
  const presentCount = filteredWorkers.filter((w) => w.attendance === 'Present').length;

  const handleAddTask = (e: React.FormEvent) => {
    e.preventDefault();
    const title = newTaskTitle.trim();
    if (!title) return;
    const siteId = selectedSiteId === 'ALL' ? sites[0].id : selectedSiteId;
    setTasks((prev) => [
      { id: `t-${Date.now()}`, siteId, title, assignee: role === 'SE' ? 'Site Crew' : 'Vikram Joshi', priority: 'High', status: 'TODO', due: 'Today', category: 'General' },
      ...prev,
    ]);
    setNewTaskTitle('');
    notify(`Task added to ${siteNameById[siteId]}.`);
  };

  const cycleTaskStatus = (id: string) => {
    const order: DemoTask['status'][] = ['TODO', 'IN_PROGRESS', 'BLOCKED', 'DONE'];
    setTasks((prev) =>
      prev.map((t) => {
        if (t.id !== id) return t;
        const next = order[(order.indexOf(t.status) + 1) % order.length];
        return { ...t, status: next, due: next === 'DONE' ? 'Completed' : t.due };
      })
    );
  };

  const handleAddSite = (e: React.FormEvent) => {
    e.preventDefault();
    const name = newSiteName.trim();
    if (!name) return;
    setSites((prev) => [
      ...prev,
      { id: `site-${Date.now()}`, name, code: `SP-${Math.floor(10 + Math.random() * 89)}`, type: newSiteType, location: 'New Site Region', manager: 'Assigned PM', progress: 10, status: 'Active', crewCount: 14 },
    ]);
    setNewSiteName('');
    notify(`Added "${name}" to demo.`);
  };

  const handleAddReport = (e: React.FormEvent) => {
    e.preventDefault();
    const summary = newReportSummary.trim();
    if (!summary) return;
    const siteId = selectedSiteId === 'ALL' ? sites[0].id : selectedSiteId;
    setReports((prev) => [
      { id: `r-${Date.now()}`, siteId, date: 'Just now', author: ROLE_META[role].label, role: ROLE_META[role].label, weather: 'Clear · 26°C', summary, photo: 'hero' },
      ...prev,
    ]);
    setNewReportSummary('');
    notify('Daily site report posted.');
  };

  const adjustMaterial = (id: string, delta: number) => {
    setMaterials((prev) => prev.map((m) => (m.id === id ? { ...m, onHand: Math.max(0, Number((m.onHand + delta).toFixed(1))) } : m)));
    notify(delta > 0 ? 'Receipt logged.' : 'Usage logged.');
  };

  const advanceTransfer = (id: string) => {
    setTransfers((prev) => prev.map((tr) => (tr.id === id ? { ...tr, status: tr.status === 'Pending' ? 'In Transit' : 'Delivered' } : tr)));
    notify('Transfer updated.');
  };

  const toggleAttendance = (id: string) => {
    const order: DemoWorker['attendance'][] = ['Present', 'Late', 'Absent'];
    setWorkers((prev) => prev.map((w) => (w.id === id ? { ...w, attendance: order[(order.indexOf(w.attendance) + 1) % order.length] } : w)));
  };

  const cycleEquipmentStatus = (id: string) => {
    const order: DemoEquipment['status'][] = ['Operational', 'Maintenance', 'Idle'];
    setEquipment((prev) => prev.map((eq) => (eq.id === id ? { ...eq, status: order[(order.indexOf(eq.status) + 1) % order.length] } : eq)));
  };

  const decideApproval = (id: string, decision: 'Approved' | 'Rejected') => {
    setApprovals((prev) => prev.map((a) => (a.id === id ? { ...a, status: decision } : a)));
    notify(`Request ${decision.toLowerCase()}.`);
  };

  const taskBadgeClass = (s: DemoTask['status']) =>
    s === 'DONE'
      ? 'bg-[#0F2418] text-[#4ADE80] border-[#22C55E]/35'
      : s === 'BLOCKED'
      ? 'bg-[#2A1417] text-[#F87171] border-[#EF4444]/40'
      : s === 'IN_PROGRESS'
      ? 'bg-[#26180F] text-[#FB923C] border-[#F97316]/40'
      : 'bg-[#1B1B24] text-[#D4D4D8] border-[#2E2E3A]';

  return (
    <div className="min-h-screen bg-[#09090B] text-[#F4F4F5] font-sans flex flex-col">
      {/* Top Demo Banner */}
      <div className="sticky top-0 z-50 bg-[#140F0C] border-b border-[#7C3512] px-4 sm:px-6 py-2.5">
        <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <img src="/assets/logos/sitepoint-circular.png?v=2" alt="SITEPOINT" className="w-6 h-6 rounded-full object-contain shrink-0" />
            <SitepointWordmark3D size="sm" />
            <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-[#F97316]/15 border border-[#F97316]/45 text-[#FB923C] shrink-0">
              DEMO MODE
            </span>
            <span className="hidden md:inline text-xs text-[#D4D4D8] truncate">
              Interactive sample data — real accounts and database stay untouched.
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={resetDemo}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#1F1713] hover:bg-[#2B1F19] border border-[#7C3512]/70 text-[11px] text-[#FED7AA] cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span className="hidden sm:inline">Reset</span>
            </button>
            <button
              type="button"
              onClick={onBackToSignIn}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#1A1A22] hover:bg-[#262632] border border-[#2E2E3A] text-[11px] text-[#E4E4E7] cursor-pointer"
            >
              <LogIn className="w-3 h-3" />
              <span>Real Sign In</span>
            </button>
            <button
              type="button"
              onClick={onBackToHome}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#F97316] hover:bg-[#EA580C] text-[11px] font-semibold text-white cursor-pointer"
            >
              <Home className="w-3 h-3" />
              <span>Home</span>
            </button>
          </div>
        </div>
      </div>

      {/* Main Workspace */}
      <div className="flex-1 flex flex-col lg:flex-row max-w-[1440px] w-full mx-auto">
        <aside className="lg:w-64 shrink-0 border-b lg:border-b-0 lg:border-r border-[#1E1E27] bg-[#0B0B0F] p-4 flex flex-col gap-5">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-widest text-[#71717A] mb-2">Role View</p>
            <div className="grid grid-cols-3 lg:grid-cols-1 gap-1.5">
              {(['BOSS', 'PM', 'SE'] as DemoRole[]).map((r) => {
                const Icon = ROLE_META[r].icon;
                const active = role === r;
                return (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setRole(r)}
                    className={`sp-no-hover flex items-center gap-2.5 px-3 py-2 rounded-lg border text-left transition-colors cursor-pointer ${
                      active ? 'bg-[#1A130F] border-[#F97316]/60 text-[#FDBA74]' : 'bg-[#111116] border-[#22222C] text-[#A1A1AA] hover:border-[#F97316]/40 hover:text-white'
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

          <nav className="flex lg:flex-col gap-1 overflow-x-auto pb-1 lg:pb-0">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              const badge =
                item.id === 'approvals' && pendingApprovals > 0
                  ? pendingApprovals
                  : item.id === 'materials' && lowStockCount > 0
                  ? lowStockCount
                  : item.id === 'tasks' && blockedCount > 0
                  ? blockedCount
                  : null;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`sp-no-hover flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 border ${
                    active ? 'bg-[#1A130F] border-[#F97316]/55 text-[#FB923C]' : 'bg-transparent border-transparent text-[#A1A1AA] hover:bg-[#14141B] hover:border-[#262632] hover:text-white'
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
        </aside>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 overflow-x-clip">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-6 mb-6 border-b border-[#1E1E27]">
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#FB923C]">
                {ROLE_META[role].label} · Sample Workspace
              </p>
              <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-white mt-1">
                {NAV_ITEMS.find((n) => n.id === activeTab)?.label}
              </h1>
            </div>

            <select
              aria-label="Filter by site"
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

          <AnimatePresence mode="wait">
            <motion.div
              key={`${activeTab}-${selectedSiteId}-${role}`}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="space-y-6"
            >
              {activeTab === 'overview' && (
                <>
                  <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
                    {[
                      { label: 'Active Sites', value: sites.length, sub: `${sites.reduce((a, s) => a + s.crewCount, 0)} crew deployed`, hi: false },
                      { label: 'Tasks Done', value: `${doneCount}/${filteredTasks.length}`, sub: `${blockedCount} blocked`, hi: true },
                      { label: 'Low Stock Alerts', value: lowStockCount, sub: 'Below minimum level', hi: lowStockCount > 0 },
                      { label: 'Pending Approvals', value: pendingApprovals, sub: 'Waiting on review', hi: pendingApprovals > 0 },
                    ].map((k) => (
                      <div key={k.label} className="rounded-2xl bg-[#111116] border border-[#24242F] p-5">
                        <p className="text-xs text-[#A1A1AA]">{k.label}</p>
                        <p className={`text-3xl font-semibold mt-2 tabular-nums ${k.hi ? 'text-[#FB923C]' : 'text-white'}`}>{k.value}</p>
                        <p className="text-[11px] font-mono text-[#71717A] mt-1">{k.sub}</p>
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
                    <div className="xl:col-span-7 rounded-2xl bg-[#111116] border border-[#24242F] p-5 space-y-4">
                      <div>
                        <h2 className="text-sm font-semibold text-white">Task &amp; Report Output</h2>
                        <p className="text-xs text-[#71717A]">6-week sample activity across active jobsites</p>
                      </div>
                      <div className="h-44 flex items-end gap-3 pt-4">
                        {WEEKLY_ACTIVITY.map((w) => (
                          <div key={w.label} className="flex-1 flex flex-col items-center gap-2 h-full justify-end">
                            <div className="w-full flex items-end justify-center gap-1.5 h-32">
                              <div className="w-4 sm:w-6 rounded-t bg-gradient-to-t from-[#EA580C] to-[#FDBA74]" style={{ height: `${Math.round((w.tasks / 55) * 100)}%` }} />
                              <div className="w-4 sm:w-6 rounded-t bg-[#2A2A38]" style={{ height: `${Math.round((w.reports / 55) * 100)}%` }} />
                            </div>
                            <span className="font-mono text-[10px] text-[#71717A]">{w.label}</span>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="xl:col-span-5 rounded-2xl bg-[#111116] border border-[#24242F] p-5 space-y-3">
                      <h2 className="text-sm font-semibold text-white">Try Any Module</h2>
                      <div className="grid grid-cols-2 gap-2.5">
                        {[
                          { tab: 'tasks' as DemoTab, title: 'Tasks', note: 'Cycle status live' },
                          { tab: 'reports' as DemoTab, title: 'Daily Reports', note: 'Post a log' },
                          { tab: 'materials' as DemoTab, title: 'Materials', note: 'Receive / issue' },
                          { tab: 'workforce' as DemoTab, title: 'Workforce', note: 'Roll call toggle' },
                          { tab: 'equipment' as DemoTab, title: 'Equipment', note: 'Fleet status' },
                          { tab: 'approvals' as DemoTab, title: 'Approvals', note: `${pendingApprovals} open` },
                        ].map((b) => (
                          <button
                            key={b.tab}
                            type="button"
                            onClick={() => setActiveTab(b.tab)}
                            className="sp-no-hover text-left rounded-xl bg-[#16161E] hover:bg-[#1E1612] border border-[#262632] hover:border-[#F97316]/55 p-3 transition-colors cursor-pointer"
                          >
                            <p className="text-xs font-semibold text-white">{b.title}</p>
                            <p className="text-[10px] text-[#A1A1AA] mt-0.5">{b.note}</p>
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </>
              )}

              {activeTab === 'sites' && (
                <>
                  <form onSubmit={handleAddSite} className="rounded-2xl bg-[#111116] border border-[#24242F] p-5 flex flex-wrap items-end gap-3">
                    <div className="flex-1 min-w-[200px]">
                      <label className="block text-[11px] text-[#A1A1AA] mb-1">Add Sample Site</label>
                      <input value={newSiteName} onChange={(e) => setNewSiteName(e.target.value)} placeholder="e.g., Eastside Hospital Annex" className="w-full px-3.5 py-2 rounded-lg bg-[#09090B] border border-[#262632] text-sm text-white focus:border-[#F97316] focus:outline-none" />
                    </div>
                    <select value={newSiteType} onChange={(e) => setNewSiteType(e.target.value as DemoSite['type'])} className="px-3.5 py-2 rounded-lg bg-[#09090B] border border-[#262632] text-sm text-white focus:border-[#F97316] focus:outline-none">
                      <option value="High-Rise">High-Rise</option>
                      <option value="Infrastructure">Infrastructure</option>
                      <option value="Industrial">Industrial</option>
                    </select>
                    <button type="submit" className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#F97316] hover:bg-[#EA580C] text-xs font-semibold text-white cursor-pointer">
                      <Plus className="w-4 h-4" /> Add Site
                    </button>
                  </form>

                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                    {sites.map((s) => (
                      <div key={s.id} className="rounded-2xl bg-[#111116] border border-[#24242F] p-5 space-y-4">
                        <div className="flex items-start justify-between">
                          <div>
                            <p className="font-mono text-[10px] text-[#FB923C]">{s.code} · {s.type}</p>
                            <h3 className="text-base font-semibold text-white mt-0.5">{s.name}</h3>
                            <p className="text-xs text-[#A1A1AA] flex items-center gap-1 mt-1"><MapPin className="w-3 h-3" /> {s.location}</p>
                          </div>
                          <span className="px-2 py-0.5 rounded bg-[#18120F] border border-[#7C3512] text-[10px] font-mono text-[#FDBA74]">{s.progress}%</span>
                        </div>
                        <div className="w-full h-2 rounded-full bg-[#1E1E27] overflow-hidden">
                          <div className="h-full bg-gradient-to-r from-[#EA580C] to-[#FDBA74]" style={{ width: `${s.progress}%` }} />
                        </div>
                        <div className="flex items-center justify-between text-xs text-[#A1A1AA] pt-2 border-t border-[#1E1E27]">
                          <span>PM: <strong className="text-white">{s.manager}</strong></span>
                          <span>Crew: <strong className="text-white">{s.crewCount}</strong></span>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}

              {activeTab === 'tasks' && (
                <>
                  <form onSubmit={handleAddTask} className="rounded-2xl bg-[#111116] border border-[#24242F] p-5 flex flex-wrap gap-3">
                    <input value={newTaskTitle} onChange={(e) => setNewTaskTitle(e.target.value)} placeholder="Add a sample task..." className="flex-1 min-w-[220px] px-3.5 py-2.5 rounded-lg bg-[#09090B] border border-[#262632] text-sm text-white focus:border-[#F97316] focus:outline-none" />
                    <button type="submit" className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#F97316] hover:bg-[#EA580C] text-xs font-semibold text-white cursor-pointer">
                      <Plus className="w-4 h-4" /> Create Task
                    </button>
                  </form>
                  <div className="space-y-2.5">
                    {filteredTasks.map((t) => (
                      <div key={t.id} className="rounded-xl bg-[#111116] border border-[#24242F] p-4 flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <p className="font-mono text-[10px] text-[#FB923C]">{siteNameById[t.siteId]} · {t.category}</p>
                          <p className="text-sm font-semibold text-white mt-0.5">{t.title}</p>
                          <p className="text-xs text-[#A1A1AA]">{t.assignee} · Due: {t.due}</p>
                        </div>
                        <button type="button" onClick={() => cycleTaskStatus(t.id)} className={`sp-no-hover px-3 py-1.5 rounded-lg border text-[11px] font-mono font-bold cursor-pointer ${taskBadgeClass(t.status)}`}>
                          {t.status.replace('_', ' ')} ↻
                        </button>
                      </div>
                    ))}
                  </div>
                </>
              )}

              {activeTab === 'reports' && (
                <>
                  <form onSubmit={handleAddReport} className="rounded-2xl bg-[#111116] border border-[#24242F] p-5 space-y-3">
                    <textarea rows={2} value={newReportSummary} onChange={(e) => setNewReportSummary(e.target.value)} placeholder="Write a sample daily shift report..." className="w-full px-3.5 py-2.5 rounded-lg bg-[#09090B] border border-[#262632] text-sm text-white focus:border-[#F97316] focus:outline-none resize-none" />
                    <button type="submit" className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#F97316] hover:bg-[#EA580C] text-xs font-semibold text-white cursor-pointer">
                      <CheckCircle2 className="w-4 h-4" /> Post Report
                    </button>
                  </form>
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                    {filteredReports.map((r) => (
                      <div key={r.id} className="rounded-2xl bg-[#111116] border border-[#24242F] overflow-hidden flex flex-col">
                        <img src={PHOTO_MAP[r.photo]} alt={r.summary} className="w-full h-40 object-cover" />
                        <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                          <div>
                            <p className="font-mono text-[10px] text-[#FB923C]">{siteNameById[r.siteId]} · {r.date}</p>
                            <p className="text-xs text-[#E4E4E7] mt-1.5 leading-relaxed">{r.summary}</p>
                          </div>
                          <div className="flex justify-between text-[11px] text-[#A1A1AA] border-t border-[#1E1E27] pt-2.5">
                            <span>{r.author}</span>
                            <span className="font-mono">{r.weather}</span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}

              {activeTab === 'materials' && (
                <div className="space-y-5">
                  <div className="rounded-2xl bg-[#111116] border border-[#24242F] overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[#0E0E13] text-[#71717A] font-mono uppercase text-[10px]">
                        <tr>
                          <th className="px-5 py-3">Item</th>
                          <th className="px-4 py-3">Site</th>
                          <th className="px-4 py-3">Balance</th>
                          <th className="px-4 py-3 text-right">Adjust</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#1E1E27]">
                        {filteredMaterials.map((m) => (
                          <tr key={m.id}>
                            <td className="px-5 py-3 font-semibold text-white">{m.name}</td>
                            <td className="px-4 py-3 text-[#A1A1AA]">{siteNameById[m.siteId]}</td>
                            <td className={`px-4 py-3 font-mono ${m.onHand < m.minLevel ? 'text-[#F87171]' : 'text-[#4ADE80]'}`}>
                              {m.onHand} {m.unit}
                            </td>
                            <td className="px-4 py-3 text-right whitespace-nowrap space-x-1.5">
                              <button type="button" onClick={() => adjustMaterial(m.id, 25)} className="px-2 py-1 rounded bg-[#0F2418] border border-[#22C55E]/35 text-[#4ADE80] text-[10px] font-mono cursor-pointer">+25</button>
                              <button type="button" onClick={() => adjustMaterial(m.id, -10)} className="px-2 py-1 rounded bg-[#1F1713] border border-[#F97316]/35 text-[#FB923C] text-[10px] font-mono cursor-pointer">-10</button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    {transfers.map((tr) => (
                      <div key={tr.id} className="rounded-xl bg-[#111116] border border-[#24242F] p-4 space-y-2">
                        <div className="flex items-center justify-between text-[10px] font-mono">
                          <span className="text-[#FB923C] inline-flex items-center gap-1"><ArrowLeftRight className="w-3 h-3" /> {tr.truck}</span>
                          <span className="text-[#D4D4D8]">{tr.status}</span>
                        </div>
                        <p className="text-xs font-semibold text-white">{tr.item} · {tr.qty}</p>
                        <p className="text-[11px] text-[#A1A1AA]">{tr.fromSite} → {tr.toSite}</p>
                        {tr.status !== 'Delivered' && (
                          <button type="button" onClick={() => advanceTransfer(tr.id)} className="w-full py-1.5 rounded-lg bg-[#1F1713] border border-[#F97316]/45 text-[11px] text-[#FDBA74] cursor-pointer">
                            Advance to {tr.status === 'Pending' ? 'In Transit' : 'Delivered'}
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {activeTab === 'workforce' && (
                <div className="space-y-4">
                  <div className="rounded-2xl bg-[#111116] border border-[#24242F] p-4 flex items-center justify-between text-xs">
                    <span className="text-[#A1A1AA]">Click any badge to toggle attendance:</span>
                    <span className="font-mono text-[#4ADE80]">{presentCount}/{filteredWorkers.length} Present</span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
                    {filteredWorkers.map((w) => (
                      <div key={w.id} className="rounded-xl bg-[#111116] border border-[#24242F] p-4 flex items-center justify-between">
                        <div>
                          <p className="text-sm font-semibold text-white">{w.name}</p>
                          <p className="text-xs text-[#A1A1AA]">{w.trade} · {w.shift} Shift</p>
                        </div>
                        <button type="button" onClick={() => toggleAttendance(w.id)} className={`sp-no-hover px-3 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer ${w.attendance === 'Present' ? 'bg-[#0F2418] border-[#22C55E]/35 text-[#4ADE80]' : w.attendance === 'Late' ? 'bg-[#26180F] border-[#F97316]/40 text-[#FB923C]' : 'bg-[#2A1417] border-[#EF4444]/40 text-[#F87171]'}`}>
                          {w.attendance}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {activeTab === 'equipment' && (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                  {filteredEquipment.map((eq) => (
                    <div key={eq.id} className="rounded-2xl bg-[#111116] border border-[#24242F] p-5 space-y-3">
                      <div className="flex items-start justify-between">
                        <div>
                          <p className="font-mono text-[10px] text-[#FB923C]">{eq.assetCode} · {eq.category}</p>
                          <h3 className="text-base font-semibold text-white mt-0.5">{eq.name}</h3>
                        </div>
                        <Wrench className="w-4 h-4 text-[#71717A]" />
                      </div>
                      <p className="text-xs text-[#A1A1AA]">{eq.hours} hrs · Last service: {eq.lastService}</p>
                      <button type="button" onClick={() => cycleEquipmentStatus(eq.id)} className={`sp-no-hover w-full py-2 rounded-lg border text-xs font-semibold cursor-pointer ${eq.status === 'Operational' ? 'bg-[#0F2418] border-[#22C55E]/35 text-[#4ADE80]' : eq.status === 'Maintenance' ? 'bg-[#2A1417] border-[#EF4444]/40 text-[#F87171]' : 'bg-[#1B1B24] border-[#2E2E3A] text-[#D4D4D8]'}`}>
                        {eq.status} ↻
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {activeTab === 'approvals' && (
                <div className="space-y-3">
                  {filteredApprovals.map((a) => (
                    <div key={a.id} className="rounded-2xl bg-[#111116] border border-[#24242F] p-5 flex flex-wrap items-center justify-between gap-4">
                      <div>
                        <p className="font-mono text-[10px] text-[#FB923C]">{a.type} · {siteNameById[a.siteId]}</p>
                        <p className="text-sm font-semibold text-white mt-0.5">{a.title}</p>
                        <p className="text-xs text-[#A1A1AA]">{a.requestedBy} · {a.amount}</p>
                      </div>
                      {a.status === 'Pending' ? (
                        <div className="flex gap-2">
                          <button type="button" onClick={() => decideApproval(a.id, 'Approved')} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#0F2418] border border-[#22C55E]/40 text-xs font-semibold text-[#4ADE80] cursor-pointer"><Check className="w-3.5 h-3.5" /> Approve</button>
                          <button type="button" onClick={() => decideApproval(a.id, 'Rejected')} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#2A1417] border border-[#EF4444]/40 text-xs font-semibold text-[#F87171] cursor-pointer"><XCircle className="w-3.5 h-3.5" /> Reject</button>
                        </div>
                      ) : (
                        <span className={`px-3 py-1 rounded-lg border text-xs font-mono font-bold ${a.status === 'Approved' ? 'bg-[#0F2418] border-[#22C55E]/40 text-[#4ADE80]' : 'bg-[#2A1417] border-[#EF4444]/40 text-[#F87171]'}`}>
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

      <AnimatePresence>
        {toast && (
          <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 10 }} className="fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-xl bg-[#18120F] border border-[#F97316] text-xs font-medium text-[#FED7AA] shadow-2xl">
            {toast}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
