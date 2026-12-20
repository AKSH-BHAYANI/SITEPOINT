import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Maximize2,
  Minimize2,
  Home,
} from 'lucide-react';
import heroSiteImg from '../assets/images/sitepoint_hero_site_1797747357261.jpg';
import bossPreviewImg from '../assets/images/boss_dashboard_preview_1793515945111.jpg';
import pmPreviewImg from '../assets/images/pm_dashboard_preview_1793515957542.jpg';
import sePreviewImg from '../assets/images/se_dashboard_preview_1793515971933.jpg';
import reportStripImg from '../assets/images/sitepoint_field_report_1797747360930.jpg';
import logisticsStripImg from '../assets/images/sitepoint_logistics_yard_1797747359821.jpg';
import fleetStripImg from '../assets/images/sitepoint_equipment_fleet_1797747359352.jpg';

const LIVE_URL = 'https://ais-pre-ksj4kdkkzytoserdluqjn4-264842513555.asia-east1.run.app';
const DEMO_EMAIL = 'test@sitepoint.com';
const DEMO_PASS = 'test@1234';
const PPTX_DOWNLOAD_PATH = '/downloads/SITEPOINT_Hackathon_Pitch_Deck.pptx';

const SPEAKER_NOTES = [
  'OPENING (20s): Ask judges how most construction companies track a live site today — WhatsApp threads, random spreadsheets, and midnight calls. SITEPOINT replaces that with one fast, role-based workspace that is live and testable right now.',
  'PROBLEM (30s): Builders do not fail from bad concrete — they lose margin from coordination lag. Updates get buried in chat, stock drifts in Excel, attendance is re-typed days later, and gear moves without service logs.',
  'SOLUTION (35s): Walk through the Before → After shift. Point to the live Executive Dashboard preview showing portfolio KPIs, site filters, approvals, and zero spreadsheets.',
  'CORE MODULES (40s): Emphasize these 6 modules are NOT static mockups — every single one is wired to live PostgreSQL schemas and Express APIs, including multi-truck transfers and private photo evidence.',
  'ROLES & SECURITY (30s): Explain true B2B SaaS tenant isolation. An engineer assigned to Site A cannot view Site B. New companies apply and are approved via the isolated Super Admin Console using single-use 72h setup links.',
  'ARCHITECTURE (35s): Highlight production engineering depth: 316/316 automated tests passing across 24 suites, 18 SQL migrations (8,710 lines), atomic RPC task transitions, optimistic concurrency (409), and idempotent stock math.',
  'CLOSING (20s): Leave this slide on screen during Q&A so judges can scan the QR code or log in instantly with the demo credentials shown here.',
];

const SLIDE_LABELS = [
  'Cover',
  'Problem',
  'Solution',
  'Modules',
  'Roles',
  'Tech & Security',
  'Judge Access',
];

export interface PitchDeckPageProps {
  onBackToSite: () => void;
}

export const PitchDeckPage: React.FC<PitchDeckPageProps> = ({ onBackToSite }) => {
  const [index, setIndex] = useState(0);
  const [showNotes, setShowNotes] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);

  const total = SLIDE_LABELS.length;
  const goNext = () => setIndex((i) => Math.min(total - 1, i + 1));
  const goPrev = () => setIndex((i) => Math.max(0, i - 1));

  const copyText = (key: string, val: string) => {
    navigator.clipboard?.writeText(val).catch(() => {});
    setCopied(key);
    window.setTimeout(() => setCopied((prev) => (prev === key ? null : prev)), 1600);
  };

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight' || e.key === ' ') {
        e.preventDefault();
        setIndex((i) => Math.min(total - 1, i + 1));
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setIndex((i) => Math.max(0, i - 1));
      } else if (e.key.toLowerCase() === 'f') {
        toggleFullscreen();
      } else if (e.key.toLowerCase() === 'n') {
        setShowNotes((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [total]);

  const TopBar = ({ eyebrow, num }: { eyebrow: string; num: string }) => (
    <div className="relative z-10 flex items-center justify-between pb-3 mb-5 border-b border-[#262632]">
      <div className="flex items-center gap-2.5">
        <img
          src="/assets/logos/sitepoint-circular.png?v=2"
          alt="SITEPOINT"
          className="w-7 h-7 rounded-full object-contain"
        />
        <span className="text-xs font-bold tracking-[0.2em] text-white">SITEPOINT</span>
      </div>
      <span className="font-mono text-[10px] sm:text-xs text-[#FB923C] tracking-wider">
        {eyebrow} &nbsp;·&nbsp; {num} / 07
      </span>
    </div>
  );

  const renderSlide = () => {
    switch (index) {
      case 0:
        return (
          <div className="relative w-full h-full flex flex-col justify-between p-8 sm:p-14 overflow-hidden bg-[#09090B]">
            <img
              src={heroSiteImg}
              alt="Twilight construction tower"
              className="absolute inset-0 w-full h-full object-cover object-right opacity-85"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-[#09090B] via-[#09090B]/88 to-[#09090B]/18" />
            <div className="absolute inset-0 bg-gradient-to-t from-[#09090B] via-transparent to-[#09090B]/50" />
            <div className="absolute inset-x-0 top-0 h-1 bg-[#F97316]" />

            <div className="relative z-10 flex items-center gap-3.5">
              <img
                src="/assets/logos/sitepoint-circular.png?v=2"
                alt="SITEPOINT"
                className="w-12 h-12 sm:w-14 sm:h-14 rounded-full object-contain shadow-[0_0_24px_rgba(249,115,22,0.3)]"
              />
              <div>
                <p className="text-lg sm:text-2xl font-bold tracking-[0.22em] text-white">SITEPOINT</p>
                <p className="font-mono text-[9px] sm:text-[10px] tracking-[0.2em] text-[#FB923C]">
                  CONSTRUCTION OPERATIONS OS
                </p>
              </div>
            </div>

            <div className="relative z-10 max-w-2xl space-y-4">
              <h1 className="text-4xl sm:text-6xl font-semibold tracking-[-0.04em] leading-[1.03] text-white">
                Run Every Site.
                <br />
                <span className="text-[#F97316]">Zero Guesswork.</span>
              </h1>
              <p className="text-sm sm:text-lg text-[#E4E4E7] max-w-xl leading-relaxed">
                One workspace built for multi-site construction teams — projects, stock ledgers, crew roll calls, equipment fleets, and verified daily reports.
              </p>
            </div>

            <div className="relative z-10 flex flex-wrap items-end justify-between gap-4 border-t border-white/15 pt-5">
              <div className="grid grid-cols-3 gap-6 sm:gap-10">
                {[
                  { v: '4 Roles', l: 'Boss · PM · Site Eng · Admin' },
                  { v: '6 Modules', l: 'Sites, stock, crew & gear' },
                  { v: '316 / 316', l: 'Automated tests passing', accent: true },
                ].map((s) => (
                  <div key={s.v}>
                    <p className={`text-base sm:text-xl font-bold ${s.accent ? 'text-[#FB923C]' : 'text-white'}`}>
                      {s.v}
                    </p>
                    <p className="text-[10px] sm:text-xs text-[#A1A1AA]">{s.l}</p>
                  </div>
                ))}
              </div>
              <p className="font-mono text-[9px] sm:text-[10px] tracking-widest text-[#FDBA74]">
                HACKATHON PITCH DECK · LIVE DEMO INCLUDED
              </p>
            </div>
          </div>
        );

      case 1:
        return (
          <div className="relative w-full h-full flex flex-col justify-between p-7 sm:p-11 bg-[#09090B] overflow-hidden">
            <div className="absolute inset-0 bg-[linear-gradient(to_right,rgba(255,255,255,0.03)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.03)_1px,transparent_1px)] bg-[size:80px_80px]" />
            <div className="absolute -top-24 -right-24 w-96 h-96 rounded-full bg-[#F97316]/10 blur-3xl pointer-events-none" />
            <div className="absolute inset-x-0 top-0 h-1 bg-[#F97316]" />

            <TopBar eyebrow="THE PROBLEM" num="02" />

            <div className="relative z-10 flex-1 flex flex-col justify-between gap-4">
              <div>
                <p className="font-mono text-[10px] tracking-[0.18em] text-[#FB923C] font-semibold">
                  WHY JOBSITES LOSE TIME & MONEY
                </p>
                <h2 className="mt-1.5 text-2xl sm:text-4xl font-semibold tracking-tight text-white leading-tight">
                  Construction still runs on five disconnected apps — and late-night phone calls.
                </h2>
              </div>

              <div className="grid grid-cols-2 gap-3.5 sm:gap-5">
                {[
                  { n: '01', tag: 'LOST CONTEXT', t: 'WhatsApp Update Chaos', d: 'Daily notes, site photos, and blockers get buried inside group threads within hours.' },
                  { n: '02', tag: 'STOCK WASTE', t: 'Spreadsheet Blind Spots', d: 'Cement, steel, and aggregates tracked separately mean nobody trusts the live balance.' },
                  { n: '03', tag: 'DELAYED PAYROLL', t: 'Paper Roll Calls', d: 'Attendance sheets are re-typed days late, delaying headcount checks and hiding anomalies.' },
                  { n: '04', tag: 'IDLE FLEET', t: 'Missing Equipment History', d: 'Machines move across sites with no shared ledger for transfers, downtime, or service.' },
                ].map((p) => (
                  <div
                    key={p.n}
                    className="relative rounded-xl bg-[#111116] border border-[#262632] p-4 sm:p-5 pl-6 overflow-hidden"
                  >
                    <span className="absolute left-0 top-4 bottom-4 w-1 bg-[#F97316] rounded-r" />
                    <div className="flex items-center justify-between mb-1">
                      <span className="font-mono text-lg font-bold text-[#FB923C]">{p.n}</span>
                      <span className="font-mono text-[9px] text-[#71717A] tracking-wider">{p.tag}</span>
                    </div>
                    <h3 className="text-sm sm:text-lg font-semibold text-white">{p.t}</h3>
                    <p className="mt-1 text-[11px] sm:text-xs text-[#A1A1AA] leading-relaxed">{p.d}</p>
                  </div>
                ))}
              </div>

              <div className="rounded-xl bg-[#18120F] border border-[#7C3512] px-4 py-3 flex items-center gap-3">
                <span className="font-mono text-[10px] font-bold text-[#FB923C] shrink-0">REAL IMPACT:</span>
                <p className="text-xs sm:text-sm text-white">
                  Work stalls waiting for approvals, materials vanish between sites, and owners stay blind until issues get expensive.
                </p>
              </div>
            </div>
          </div>
        );

      case 2:
        return (
          <div className="relative w-full h-full flex flex-col p-7 sm:p-11 bg-[#09090B] overflow-hidden">
            <div className="absolute inset-0 bg-[linear-gradient(to_right,rgba(255,255,255,0.03)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.03)_1px,transparent_1px)] bg-[size:80px_80px]" />
            <div className="absolute inset-x-0 top-0 h-1 bg-[#F97316]" />

            <TopBar eyebrow="THE SOLUTION" num="03" />

            <div className="relative z-10 flex-1 grid grid-cols-12 gap-6 items-center">
              <div className="col-span-5 flex flex-col gap-3.5">
                <p className="font-mono text-[10px] tracking-[0.18em] text-[#FB923C] font-semibold">
                  ONE OPERATIONAL PLATFORM
                </p>
                <h2 className="text-2xl sm:text-4xl font-semibold tracking-tight text-white leading-[1.08]">
                  One system from groundbreaking to handover.
                </h2>
                <p className="text-xs sm:text-sm text-[#A1A1AA] leading-relaxed">
                  Unifies field execution and owner oversight in one role-scoped workspace — built for building sites and infrastructure projects alike.
                </p>
                <div className="space-y-2 pt-1">
                  {[
                    ['Scattered chat photos', 'Verified reports + private photo proof'],
                    ['Guessing stock balances', 'Idempotent ledger & site transfers'],
                    ['Delayed paper roll calls', 'Live trade rosters & anomaly alerts'],
                    ['Lost maintenance logs', 'Central fleet register & service history'],
                  ].map(([b, a]) => (
                    <div
                      key={b}
                      className="rounded-lg bg-[#111116] border border-[#262632] px-3 py-2 flex items-center gap-2 text-[10px] sm:text-xs"
                    >
                      <span className="text-[#71717A] line-through truncate w-[42%]">{b}</span>
                      <span className="text-[#F97316] font-bold">→</span>
                      <span className="text-white font-medium flex-1">{a}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="col-span-7 flex flex-col gap-3">
                <div className="rounded-2xl bg-[#111116] border border-[#7C3512] p-2.5 shadow-2xl">
                  <div className="flex items-center gap-1.5 px-1 pb-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#3F3F46]" />
                    <span className="w-2.5 h-2.5 rounded-full bg-[#3F3F46]" />
                    <span className="w-2.5 h-2.5 rounded-full bg-[#F97316]" />
                    <span className="ml-2 font-mono text-[10px] text-[#A1A1AA]">
                      app.sitepoint / executive-overview
                    </span>
                  </div>
                  <img
                    src={bossPreviewImg}
                    alt="Executive Overview"
                    className="w-full rounded-lg object-cover aspect-video"
                  />
                </div>
                <div className="grid grid-cols-4 gap-2">
                  {['Multi-Site Ready', 'Audit-Logged', 'Direct Contact Mail', 'Mobile Responsive'].map((b) => (
                    <div
                      key={b}
                      className="rounded-md bg-[#18120F] border border-[#7C3512] py-1.5 text-center text-[9px] sm:text-[10px] font-semibold text-[#FDBA74]"
                    >
                      {b}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        );

      case 3:
        return (
          <div className="relative w-full h-full flex flex-col p-7 sm:p-11 bg-[#09090B] overflow-hidden">
            <div className="absolute inset-0 bg-[linear-gradient(to_right,rgba(255,255,255,0.03)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.03)_1px,transparent_1px)] bg-[size:80px_80px]" />
            <div className="absolute inset-x-0 top-0 h-1 bg-[#F97316]" />

            <TopBar eyebrow="CORE MODULES" num="04" />

            <div className="relative z-10 flex-1 flex flex-col justify-between gap-3.5">
              <div>
                <p className="font-mono text-[10px] tracking-[0.18em] text-[#FB923C] font-semibold">
                  SIX INTEGRATED MODULES
                </p>
                <h2 className="text-2xl sm:text-3xl font-semibold text-white">
                  Everything happening on site, connected by default.
                </h2>
              </div>

              <div className="grid grid-cols-3 gap-3 sm:gap-4">
                {[
                  { n: '01', k: 'MATERIALS & LOGISTICS', t: 'Inventory Management', d: 'Stock balances, receiving, daily usage, requests, and multi-truck transfers.' },
                  { n: '02', k: 'VERIFIED EVIDENCE', t: 'Daily Site Reports', d: 'Structured shift summaries, weather notes, and private photo proof.' },
                  { n: '03', k: 'FLEET & SERVICE', t: 'Equipment Tracking', d: 'Live asset register, inter-site movements, and timestamped service logs.' },
                  { n: '04', k: 'MULTI-SITE EXECUTION', t: 'Projects & Tasks', d: 'Multi-site scoping, crew assignment, and atomic status history.' },
                  { n: '05', k: 'ROSTER & ROLL CALL', t: 'Workforce Management', d: 'Craft worker directories separate from daily attendance & anomaly alerts.' },
                  { n: '06', k: 'CONTROLS & ALERTS', t: 'Issues & Approvals', d: 'Low-stock triggers, blocked tasks, approvals, and audit trails.' },
                ].map((m) => (
                  <div
                    key={m.n}
                    className="relative rounded-xl bg-[#111116] border border-[#262632] p-3.5 sm:p-4 overflow-hidden"
                  >
                    <div className="absolute top-0 left-4 w-16 h-0.5 bg-[#F97316]" />
                    <div className="flex items-center justify-between mb-1">
                      <span className="font-mono text-[8px] sm:text-[9px] text-[#FDBA74] tracking-wider">{m.k}</span>
                      <span className="font-mono text-xs font-bold text-[#FB923C]">{m.n}</span>
                    </div>
                    <h3 className="text-sm sm:text-base font-semibold text-white">{m.t}</h3>
                    <p className="mt-1 text-[10px] sm:text-xs text-[#A1A1AA] leading-snug">{m.d}</p>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-3 gap-3 sm:gap-4">
                {[
                  { img: reportStripImg, label: 'Daily Field Reporting' },
                  { img: logisticsStripImg, label: 'Material Yard & Transfers' },
                  { img: fleetStripImg, label: 'Heavy Equipment Fleet' },
                ].map((st) => (
                  <div
                    key={st.label}
                    className="rounded-xl bg-[#111116] border border-[#262632] overflow-hidden"
                  >
                    <img src={st.img} alt={st.label} className="w-full h-16 sm:h-20 object-cover" />
                    <p className="px-3 py-1.5 font-mono text-[9px] sm:text-[10px] text-[#FDBA74]">{st.label}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        );

      case 4:
        return (
          <div className="relative w-full h-full flex flex-col p-7 sm:p-11 bg-[#09090B] overflow-hidden">
            <div className="absolute inset-0 bg-[linear-gradient(to_right,rgba(255,255,255,0.03)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.03)_1px,transparent_1px)] bg-[size:80px_80px]" />
            <div className="absolute inset-x-0 top-0 h-1 bg-[#F97316]" />

            <TopBar eyebrow="ROLE-BASED WORKSPACES" num="05" />

            <div className="relative z-10 flex-1 flex flex-col justify-between gap-4">
              <div>
                <p className="font-mono text-[10px] tracking-[0.18em] text-[#FB923C] font-semibold">
                  TAILORED TO EVERY ROLE
                </p>
                <h2 className="text-2xl sm:text-3xl font-semibold text-white">
                  Every person sees what matters to their job — nothing more.
                </h2>
              </div>

              <div className="grid grid-cols-3 gap-4 flex-1">
                {[
                  {
                    img: bossPreviewImg,
                    eyebrow: 'EXECUTIVE OVERSIGHT',
                    title: 'Company Boss',
                    accent: true,
                    pts: ['Portfolio KPIs across all sites', 'Approve transfers & access requests', 'Audit logs & team invitations'],
                  },
                  {
                    img: pmPreviewImg,
                    eyebrow: 'SITE COORDINATION',
                    title: 'Project Manager',
                    pts: ['Assign tasks & track deadlines', 'Manage stock & site dispatches', 'Review daily reports & crew stats'],
                  },
                  {
                    img: sePreviewImg,
                    eyebrow: 'FIELD EXECUTION',
                    title: 'Site Engineer',
                    pts: ['Fast reports & photo upload', 'Quick trade roll-call attendance', 'Log deliveries & flag breakdowns'],
                  },
                ].map((r) => (
                  <div
                    key={r.title}
                    className={`rounded-xl bg-[#111116] border ${
                      r.accent ? 'border-[#7C3512]' : 'border-[#262632]'
                    } p-2.5 flex flex-col justify-between`}
                  >
                    <img src={r.img} alt={r.title} className="w-full rounded-lg aspect-video object-cover" />
                    <div className="p-2 flex-1 flex flex-col justify-center">
                      <p className="font-mono text-[9px] text-[#FB923C] tracking-wider">{r.eyebrow}</p>
                      <h3 className="text-base sm:text-lg font-semibold text-white mt-0.5">{r.title}</h3>
                      <ul className="mt-2 space-y-1 text-[10px] sm:text-xs text-[#D4D4D8]">
                        {r.pts.map((pt) => (
                          <li key={pt} className="flex items-center gap-1.5">
                            <span className="w-1.5 h-1.5 rounded-full bg-[#F97316] shrink-0" />
                            <span>{pt}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                ))}
              </div>

              <div className="rounded-xl bg-[#18120F] border border-[#7C3512] px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-[10px] font-bold text-[#FB923C]">
                  4TH ROLE · ISOLATED SUPER ADMIN CONSOLE
                </span>
                <span className="text-[11px] sm:text-xs text-white">
                  Approval-based company onboarding · Single-use 72h setup tokens · Strict cross-tenant isolation
                </span>
              </div>
            </div>
          </div>
        );

      case 5:
        return (
          <div className="relative w-full h-full flex flex-col p-7 sm:p-11 bg-[#09090B] overflow-hidden">
            <div className="absolute inset-0 bg-[linear-gradient(to_right,rgba(255,255,255,0.03)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.03)_1px,transparent_1px)] bg-[size:80px_80px]" />
            <div className="absolute inset-x-0 top-0 h-1 bg-[#F97316]" />

            <TopBar eyebrow="ARCHITECTURE & SECURITY" num="06" />

            <div className="relative z-10 flex-1 flex flex-col justify-between gap-4">
              <div>
                <p className="font-mono text-[10px] tracking-[0.18em] text-[#FB923C] font-semibold">
                  PRODUCTION-GRADE ENGINEERING
                </p>
                <h2 className="text-2xl sm:text-3xl font-semibold text-white">
                  Not a hackathon prototype. Built to ship safely.
                </h2>
              </div>

              <div className="grid grid-cols-4 gap-3">
                {[
                  { v: '316 / 316', l: 'Automated Tests', s: '24 suites · 0 failures', hi: true },
                  { v: '18 SQL', l: 'DB Migrations', s: '8,710 lines · RLS + RPCs' },
                  { v: '16 Suites', l: 'API Route Files', s: 'Strict RBAC & validation' },
                  { v: '0 Leaks', l: 'Server-Only Keys', s: 'Rate-limited & fail-closed' },
                ].map((m) => (
                  <div
                    key={m.v}
                    className={`rounded-xl p-3.5 sm:p-4 border ${
                      m.hi ? 'bg-[#18120F] border-[#F97316]' : 'bg-[#111116] border-[#262632]'
                    }`}
                  >
                    <p className={`text-xl sm:text-2xl font-bold ${m.hi ? 'text-[#FDBA74]' : 'text-white'}`}>
                      {m.v}
                    </p>
                    <p className="text-xs font-semibold text-[#E4E4E7] mt-1">{m.l}</p>
                    <p className="font-mono text-[9px] text-[#71717A] mt-0.5">{m.s}</p>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-4 flex-1">
                <div className="rounded-xl bg-[#111116] border border-[#262632] p-4 sm:p-5 flex flex-col justify-between">
                  <p className="font-mono text-[10px] font-bold text-[#FB923C] tracking-wider mb-2">TECH STACK</p>
                  <div className="space-y-2.5 text-xs">
                    {[
                      ['Frontend', 'React 19 · TypeScript · Vite 8 · Tailwind CSS v4'],
                      ['3D & Motion', 'Three.js interactive tower + Motion scroll stages'],
                      ['Backend API', 'Node.js · Express (server.ts) · Strict validation'],
                      ['Database', 'Supabase PostgreSQL · RLS · Atomic RPCs'],
                      ['Direct Mail', 'Server-side Nodemailer SMTP & Resend HTTPS'],
                      ['Deployment', 'Cloud Run · Render Blueprint · Cloudflare parity'],
                    ].map(([k, v]) => (
                      <div key={k} className="flex items-center gap-3 border-b border-[#1F1F28] pb-2 last:border-0 last:pb-0">
                        <span className="font-mono text-[10px] text-[#FDBA74] w-24 shrink-0">{k}</span>
                        <span className="text-[#E4E4E7]">{v}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-xl bg-[#111116] border border-[#262632] p-4 sm:p-5 flex flex-col justify-between">
                  <p className="font-mono text-[10px] font-bold text-[#FB923C] tracking-wider mb-2">
                    ENGINEERING & SECURITY HIGHLIGHTS
                  </p>
                  <div className="space-y-2.5 text-xs text-[#E4E4E7]">
                    {[
                      'Atomic RPC task transitions prevent partial / split writes',
                      'Optimistic concurrency guards block stale edits (409)',
                      'Idempotent stock ledger stops duplicate receipt math',
                      'Fail-closed 403/404 isolation across sites & companies',
                      'Sliding-window rate limits + honeypot + HTML escaping',
                      'Append-only audit trail for every security & status change',
                    ].map((sg) => (
                      <div key={sg} className="flex items-center gap-2.5">
                        <span className="w-4 h-4 rounded bg-[#F97316] text-[#09090B] flex items-center justify-center shrink-0">
                          <Check className="w-3 h-3 stroke-[3]" />
                        </span>
                        <span>{sg}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        );

      default:
        return (
          <div className="relative w-full h-full flex flex-col p-7 sm:p-11 bg-[#09090B] overflow-hidden">
            <img
              src={heroSiteImg}
              alt=""
              className="absolute inset-0 w-full h-full object-cover opacity-15"
            />
            <div className="absolute -right-20 top-1/2 -translate-y-1/2 w-[500px] h-[500px] rounded-full bg-[#F97316]/12 blur-3xl pointer-events-none" />
            <div className="absolute inset-x-0 top-0 h-1 bg-[#F97316]" />

            <TopBar eyebrow="LIVE DEMO & JUDGE ACCESS" num="07" />

            <div className="relative z-10 flex-1 flex flex-col justify-between gap-4">
              <div className="grid grid-cols-12 gap-6 items-center flex-1">
                <div className="col-span-8 flex flex-col gap-4">
                  <div>
                    <p className="font-mono text-[10px] tracking-[0.18em] text-[#FB923C] font-semibold">
                      TRY IT RIGHT NOW
                    </p>
                    <h2 className="mt-1 text-3xl sm:text-5xl font-semibold tracking-tight text-white leading-[1.06]">
                      Don&apos;t just read the slides.
                      <br />
                      Explore the live site.
                    </h2>
                  </div>

                  <div className="rounded-2xl bg-[#111116] border border-[#F97316] p-4 sm:p-5 space-y-3 shadow-2xl">
                    <p className="font-mono text-[10px] font-bold text-[#FB923C] tracking-widest">
                      JUDGE DEMO ACCOUNT
                    </p>

                    <div className="rounded-lg bg-[#09090B] border border-[#262632] px-3.5 py-2 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-mono text-[8px] text-[#71717A]">LIVE URL</p>
                        <a
                          href={LIVE_URL}
                          target="_blank"
                          rel="noreferrer"
                          className="font-mono text-[10px] sm:text-xs text-[#FDBA74] hover:underline truncate block"
                        >
                          {LIVE_URL}
                        </a>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => copyText('url', LIVE_URL)}
                          className="px-2 py-1 rounded bg-[#1A1A22] hover:bg-[#262632] border border-[#2E2E3A] text-[10px] text-white inline-flex items-center gap-1 cursor-pointer"
                        >
                          {copied === 'url' ? <Check className="w-3 h-3 text-[#4ADE80]" /> : <Copy className="w-3 h-3" />}
                          {copied === 'url' ? 'Copied' : 'Copy'}
                        </button>
                        <a
                          href={LIVE_URL}
                          target="_blank"
                          rel="noreferrer"
                          className="p-1 rounded bg-[#F97316] text-white hover:bg-[#EA580C]"
                          title="Open live site"
                        >
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      {[
                        { key: 'email', label: 'LOGIN ID / EMAIL', value: DEMO_EMAIL },
                        { key: 'pass', label: 'PASSWORD', value: DEMO_PASS },
                      ].map((cr) => (
                        <div
                          key={cr.key}
                          className="rounded-lg bg-[#18120F] border border-[#7C3512] px-3.5 py-2.5 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <p className="font-mono text-[8px] text-[#FB923C]">{cr.label}</p>
                            <p className="font-mono text-sm sm:text-base font-bold text-white truncate">
                              {cr.value}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => copyText(cr.key, cr.value)}
                            className="p-1.5 rounded bg-[#2A1B16] hover:bg-[#3A241C] border border-[#7C3512] text-[#FED7AA] cursor-pointer shrink-0"
                            title={`Copy ${cr.label}`}
                          >
                            {copied === cr.key ? (
                              <Check className="w-3.5 h-3.5 text-[#4ADE80]" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                      <p className="text-[10px] sm:text-xs text-[#A1A1AA]">
                        Skip login? Open the full interactive sandbox with one click:
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          window.history.pushState({}, '', '/judge');
                          window.dispatchEvent(new PopStateEvent('popstate'));
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F97316] hover:bg-[#EA580C] text-white text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                      >
                        <ExternalLink className="w-3 h-3" />
                        Open Judge Preview (No Login)
                      </button>
                    </div>
                  </div>
                </div>

                <div className="col-span-4 rounded-2xl bg-[#111116] border border-[#7C3512] p-5 flex flex-col items-center text-center gap-3">
                  <p className="font-mono text-[10px] font-bold text-[#FB923C] tracking-widest">
                    SCAN TO OPEN SITE
                  </p>
                  <div className="rounded-xl bg-white p-2.5 border-2 border-[#F97316] shadow-xl">
                    <img
                      src="/downloads/sitepoint-qr.png"
                      alt="QR code to open SITEPOINT live"
                      className="w-40 h-40 sm:w-48 sm:h-48 object-contain"
                    />
                  </div>
                  <div>
                    <p className="text-xs sm:text-sm font-semibold text-white">Works on desktop &amp; mobile</p>
                    <p className="text-[10px] text-[#A1A1AA] mt-0.5">Point camera to launch SITEPOINT live</p>
                  </div>
                </div>
              </div>

              <div className="rounded-xl bg-[#16161E] border border-[#262632] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] sm:text-xs">
                <span className="text-[#E4E4E7]">
                  DIRECT CONTACT: akshbhayani23@gmail.com &nbsp;·&nbsp; +91 9428801035
                </span>
                <span className="text-[#FB923C] font-bold">THANK YOU · QUESTIONS?</span>
              </div>
            </div>
          </div>
        );
    }
  };

  return (
    <div className="min-h-screen bg-[#060608] text-[#F4F4F5] flex flex-col font-sans">
      {/* Presenter Toolbar */}
      <header className="h-14 px-4 sm:px-6 bg-[#0B0B0F] border-b border-[#1D1D26] flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBackToSite}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#14141B] hover:bg-[#1E1E28] border border-[#262632] text-xs font-medium text-[#E4E4E7] hover:text-[#FB923C] transition-colors cursor-pointer"
          >
            <Home className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Back to Site</span>
          </button>
          <span className="text-xs font-semibold text-white hidden md:inline">
            SITEPOINT Hackathon Pitch Deck
          </span>
          <span className="font-mono text-[11px] text-[#FB923C] bg-[#18120F] border border-[#7C3512] px-2 py-0.5 rounded">
            Slide {index + 1} / {total}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowNotes((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
              showNotes
                ? 'bg-[#18120F] border-[#F97316] text-[#FDBA74]'
                : 'bg-[#14141B] border-[#262632] text-[#A1A1AA] hover:text-[#FB923C]'
            }`}
            title="Toggle speaker notes (N)"
          >
            <FileText className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Notes</span>
          </button>
          <button
            type="button"
            onClick={toggleFullscreen}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#14141B] border border-[#262632] text-xs text-[#A1A1AA] hover:text-[#FB923C] cursor-pointer"
            title="Toggle fullscreen (F)"
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
          <a
            href={PPTX_DOWNLOAD_PATH}
            download="SITEPOINT_Hackathon_Pitch_Deck.pptx"
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#F97316] hover:bg-[#EA580C] text-white text-xs font-semibold transition-colors shadow-[0_6px_20px_-6px_rgba(249,115,22,0.7)]"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download .pptx</span>
          </a>
        </div>
      </header>

      {/* Main 16:9 Stage */}
      <main className="flex-1 flex flex-col items-center justify-center p-4 sm:p-6 gap-4">
        <div className="relative w-full max-w-[1200px] aspect-video rounded-2xl overflow-hidden border border-[#262632] shadow-[0_32px_90px_-24px_rgba(0,0,0,0.95)] bg-[#09090B]">
          <AnimatePresence mode="wait">
            <motion.div
              key={index}
              initial={{ opacity: 0, x: 24 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -24 }}
              transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
              className="w-full h-full"
            >
              {renderSlide()}
            </motion.div>
          </AnimatePresence>
        </div>

        {/* Navigation Strip */}
        <div className="w-full max-w-[1200px] flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={goPrev}
            disabled={index === 0}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#14141B] hover:bg-[#1E1E28] border border-[#262632] text-xs font-medium text-white disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Previous
          </button>

          <div className="flex items-center gap-1.5 overflow-x-auto py-1">
            {SLIDE_LABELS.map((label, i) => (
              <button
                key={label}
                type="button"
                onClick={() => setIndex(i)}
                className={`px-3 py-1.5 rounded-lg text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap border ${
                  i === index
                    ? 'bg-[#18120F] border-[#F97316] text-[#FDBA74]'
                    : 'bg-[#111116] border-[#262632] text-[#A1A1AA] hover:text-white'
                }`}
              >
                {i + 1}. {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={goNext}
            disabled={index === total - 1}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#F97316] hover:bg-[#EA580C] text-xs font-semibold text-white disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
          >
            Next
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {showNotes && (
          <div className="w-full max-w-[1200px] rounded-xl bg-[#111116] border border-[#262632] px-5 py-3.5">
            <p className="font-mono text-[10px] font-bold text-[#FB923C] uppercase tracking-wider mb-1">
              Speaker Notes · Slide {index + 1}
            </p>
            <p className="text-xs sm:text-sm text-[#D4D4D8] leading-relaxed">{SPEAKER_NOTES[index]}</p>
          </div>
        )}
      </main>
    </div>
  );
};
