import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  ArrowRight,
  ArrowUp,
  BarChart3,
  Boxes,
  Building2,
  Camera,
  Check,
  CheckCircle2,
  CheckSquare,
  ClipboardList,
  Copy,
  FileText,
  HardHat,
  Loader2,
  LogIn,
  Mail,
  Phone,
  Send,
  ShieldCheck,
  Truck,
  Users,
  AlertTriangle,
  Wrench,
  Layers,
  MapPin,
} from 'lucide-react';
import heroSiteImg from '../assets/images/sitepoint_hero_site_1797747357261.jpg';
import fieldReportImg from '../assets/images/sitepoint_field_report_1797747360930.jpg';
import logisticsYardImg from '../assets/images/sitepoint_logistics_yard_1797747359821.jpg';
import equipmentFleetImg from '../assets/images/sitepoint_equipment_fleet_1797747359352.jpg';
import { RisingBuilding3D } from './RisingBuilding3D.tsx';
import { TiltCard3D } from './TiltCard3D.tsx';
import { SitepointWordmark3D } from './SitepointWordmark3D.tsx';
import { ScrollSectionStage } from './ScrollSectionStage.tsx';
import { HeroHeadlineSpotlight } from './HeroHeadlineSpotlight.tsx';

export interface LandingPageProps {
  onSignIn: () => void;
  onRequestAccess: () => void;
  onOpenSuperAdmin: () => void;
}

type ShowcaseView = 'overview' | 'reports' | 'inventory' | 'workforce' | 'equipment' | 'approvals';
type EquipmentSubView = 'register' | 'movements' | 'maintenance';

const SHOWCASE_BARS = [
  { label: 'Mon', pct: 58 },
  { label: 'Tue', pct: 74 },
  { label: 'Wed', pct: 66 },
  { label: 'Thu', pct: 88 },
  { label: 'Fri', pct: 79 },
  { label: 'Sat', pct: 46 },
  { label: 'Sun', pct: 32 },
];

const SHOWCASE_SITES = [
  { code: 'NORTH-01', name: 'Harborview Commercial Tower', progress: 78, crew: 42, status: 'On Track' },
  { code: 'WEST-04', name: 'Westside Civic Annex', progress: 64, crew: 28, status: 'Active' },
  { code: 'IND-02', name: 'Oakridge Logistics Hub', progress: 91, crew: 19, status: 'Finishing' },
  { code: 'EAST-07', name: 'Metro Rail Depot Extension', progress: 41, crew: 34, status: 'Attention' },
];

const SCATTERED_ITEMS = [
  'Daily site photos buried in group chats',
  'Paper attendance sheets re-typed at week end',
  'Material stock tracked across separate spreadsheets',
  'Equipment maintenance history missing between sites',
  'Delayed issue escalation from field to leadership',
];

const UNIFIED_ITEMS = [
  'Structured daily reports with verified photo evidence',
  'Direct roll-call attendance tied to each site and trade',
  'Live stock ledger covering receipts, use, and transfers',
  'Centralized equipment register, movements, and service logs',
  'Clear alerts and approval queues visible by role',
];

export const LandingPage: React.FC<LandingPageProps> = ({
  onSignIn,
  onRequestAccess,
  onOpenSuperAdmin,
}) => {
  const [showcaseView, setShowcaseView] = useState<ShowcaseView>('overview');
  const [equipmentSubView, setEquipmentSubView] = useState<EquipmentSubView>('register');
  const [approvedIds, setApprovedIds] = useState<string[]>([]);
  const [imageErrors, setImageErrors] = useState<Record<string, boolean>>({});
  const [copiedField, setCopiedField] = useState<'email' | 'phone' | null>(null);
  const [inquiryName, setInquiryName] = useState('');
  const [inquiryEmail, setInquiryEmail] = useState('');
  const [inquiryCompany, setInquiryCompany] = useState('');
  const [inquiryMessage, setInquiryMessage] = useState('');
  const [inquiryWebsite, setInquiryWebsite] = useState('');
  const [inquiryStatus, setInquiryStatus] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [inquiryFeedback, setInquiryFeedback] = useState<string>('');
  const [copiedDraft, setCopiedDraft] = useState(false);

  const markImgError = (key: string) => {
    setImageErrors((prev) => ({ ...prev, [key]: true }));
  };

  const toggleApprove = (id: string) => {
    setApprovedIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
  };

  const handleCopy = (field: 'email' | 'phone', value: string) => {
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(value).catch(() => {});
    }
    setCopiedField(field);
    window.setTimeout(() => {
      setCopiedField((prev) => (prev === field ? null : prev));
    }, 1800);
  };

  const handleCopyDraft = () => {
    const draft = [
      `To: akshbhayani23@gmail.com`,
      inquiryName.trim() ? `Name: ${inquiryName.trim()}` : '',
      inquiryEmail.trim() ? `Reply-To: ${inquiryEmail.trim()}` : '',
      inquiryCompany.trim() ? `Company / Site: ${inquiryCompany.trim()}` : '',
      '',
      inquiryMessage.trim(),
    ]
      .filter((line, idx) => idx === 4 || Boolean(line))
      .join('\n');
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(draft).catch(() => {});
    }
    setCopiedDraft(true);
    window.setTimeout(() => setCopiedDraft(false), 2000);
  };

  const focusContactComposer = () => {
    const input = document.getElementById('contact-name') as HTMLInputElement | null;
    if (input) {
      input.scrollIntoView({ behavior: 'smooth', block: 'center' });
      window.setTimeout(() => input.focus(), 320);
    }
  };

  const handleSendInquiry = async (e: React.FormEvent) => {
    e.preventDefault();
    setInquiryFeedback('');

    const cleanName = inquiryName.trim();
    const cleanEmail = inquiryEmail.trim();
    const cleanCompany = inquiryCompany.trim();
    const cleanMessage = inquiryMessage.trim();

    if (cleanName.length < 2) {
      setInquiryStatus('error');
      setInquiryFeedback('Please enter your name.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) {
      setInquiryStatus('error');
      setInquiryFeedback('Please enter a valid email address so we can reply.');
      return;
    }
    if (cleanMessage.length < 10) {
      setInquiryStatus('error');
      setInquiryFeedback('Write a short message (at least 10 characters) before sending.');
      return;
    }

    setInquiryStatus('sending');
    try {
      const response = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: cleanName,
          email: cleanEmail,
          company: cleanCompany,
          message: cleanMessage,
          website: inquiryWebsite,
        }),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setInquiryStatus('error');
        setInquiryFeedback(
          data?.error || 'Could not send right now. Try again in a minute or call us directly.'
        );
        return;
      }

      setInquiryStatus('sent');
      setInquiryFeedback(data?.message || 'Message sent! We will get back to you shortly.');
      setInquiryName('');
      setInquiryEmail('');
      setInquiryCompany('');
      setInquiryMessage('');
      setInquiryWebsite('');
    } catch {
      setInquiryStatus('error');
      setInquiryFeedback('Network error while sending. Check your connection and try again.');
    }
  };

  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="bg-[#09090B] text-[#F4F4F5] font-sans overflow-x-clip">
      {/* ================================================================
          1. HERO SECTION — Full-Bleed 3D Rising Construction Tower Backdrop
          ================================================================ */}
      <section className="relative min-h-[680px] sm:min-h-[760px] flex flex-col justify-center overflow-hidden border-b border-[#18181E]">
        {/* Full-bleed interactive 3D rising skyscraper filling the entire hero background */}
        <div className="absolute inset-0 z-0">
          <RisingBuilding3D showControls={true} />
        </div>

        {/* Directional obsidian gradient scrim so headline on left stays razor sharp while skyscraper shines on right */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-[1] bg-gradient-to-r from-[#09090B]/95 via-[#09090B]/62 to-[#09090B]/12"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-44 z-[1] bg-gradient-to-t from-[#09090B] via-[#09090B]/65 to-transparent"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-24 z-[1] bg-gradient-to-b from-[#09090B]/70 to-transparent"
        />

        {/* Foreground Hero Content (pointer-events-none on wrapper so user can drag/orbit the 3D background!) */}
        <div className="relative z-10 pointer-events-none max-w-6xl w-full mx-auto px-4 sm:px-6 pt-20 pb-24">
          <div className="max-w-xl text-left space-y-6 pointer-events-auto">
            <motion.p
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.38, ease: [0.16, 1, 0.3, 1] }}
              className="text-xs sm:text-[13px] font-medium text-[#FB923C] tracking-wide"
            >
              Built for Construction Teams
            </motion.p>

            <HeroHeadlineSpotlight />

            <motion.p
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.48, delay: 0.14, ease: [0.16, 1, 0.3, 1] }}
              className="text-base sm:text-lg text-[#D4D4D8] max-w-lg leading-relaxed"
            >
              Keep every project, crew, material ledger, and daily site report in one place. From groundbreaking to handover.
            </motion.p>

            <motion.div
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.42, delay: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="pt-1 flex flex-wrap items-center gap-3.5"
            >
              <button
                type="button"
                onClick={onRequestAccess}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-[#F97316] hover:bg-[#EA580C] text-white text-sm font-semibold transition-all duration-150 hover:shadow-[0_12px_34px_-8px_rgba(249,115,22,0.75)] active:scale-[0.98] cursor-pointer shadow-[0_8px_30px_-8px_rgba(249,115,22,0.6)] whitespace-nowrap"
              >
                <span>Request Company Access</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onSignIn}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-[#111115]/90 hover:bg-[#1A1A22] border border-[#2A2A34] hover:border-[#F97316]/60 text-[#F4F4F5] hover:text-[#FB923C] text-sm font-medium transition-all duration-150 active:scale-[0.98] cursor-pointer whitespace-nowrap"
              >
                <span>Sign In</span>
              </button>
            </motion.div>

            {/* Quiet structural summary line */}
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, delay: 0.28, ease: [0.16, 1, 0.3, 1] }}
              className="pt-6 border-t border-white/10 grid grid-cols-3 gap-4 max-w-md"
            >
              {[
                { val: '4 Roles', label: 'Owner · PM · Site Eng · Admin' },
                { val: '6 Modules', label: 'Sites, stock, crew & gear' },
                { val: 'Live Sync', label: 'Field to office, instant' },
              ].map((stat) => (
                <div key={stat.val}>
                  <p className="text-sm font-semibold text-white tabular-nums">{stat.val}</p>
                  <p className="text-[11px] text-[#A1A1AA] mt-0.5 leading-snug">{stat.label}</p>
                </div>
              ))}
            </motion.div>
          </div>
        </div>
      </section>

      {/* ================================================================
          1B. INTERACTIVE 3D WORKSPACE COMMAND CENTER SHOWCASE
          ================================================================ */}
      <section id="workspace" className="relative scroll-mt-16 pt-16 sm:pt-24 pb-20 sm:pb-28 px-4 sm:px-6 overflow-hidden bg-[#09090B]">
        {/* Architectural section heading above showcase */}
        <motion.div
          initial={{ opacity: 0, y: 18 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 'some' }}
          transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
          className="max-w-3xl mx-auto text-center mb-10"
        >
          <p className="text-xs font-medium text-[#FB923C] tracking-wide mb-2.5">
            Live Command Console
          </p>
          <h2
            className="text-3xl sm:text-4xl font-semibold tracking-[-0.025em] leading-[1.1] text-white"
            style={{ textWrap: 'balance' }}
          >
            Every site, report, and stock ledger in one view.
          </h2>
          <p className="mt-3 text-sm text-[#A1A1AA] max-w-xl mx-auto">
            Switch views below to preview how leaders, project managers, and engineers track active builds in real time.
          </p>
        </motion.div>

        {/* Hero Dashboard Showcase with Dramatic Amber Horizon Arc */}
        <div className="relative max-w-6xl mx-auto pt-8 sp-horizon-arc">
          <motion.div
            initial={{ opacity: 0, y: 34, rotateX: 4 }}
            whileInView={{ opacity: 1, y: 0, rotateX: 0 }}
            viewport={{ once: true, amount: 'some' }}
            transition={{ duration: 0.65, ease: [0.16, 1, 0.3, 1] }}
            style={{ transformPerspective: 1400 }}
            className="relative z-10 rounded-2xl border border-[#2A2A34] bg-[#0C0C11]/95 backdrop-blur-md shadow-[0_40px_100px_-24px_rgba(0,0,0,0.95)] overflow-hidden"
          >
            {/* Amber top architectural steel edge */}
            <div
              aria-hidden="true"
              className="h-[2px] w-full bg-gradient-to-r from-transparent via-[#F97316] to-transparent opacity-80"
            />

            {/* Preview Top Chrome */}
            <div className="px-4 sm:px-6 h-14 border-b border-[#202028] flex items-center justify-between gap-4 bg-[#101016]">
              <div className="flex items-center gap-3 min-w-0">
                <img
                  src="/assets/logos/sitepoint-circular.png?v=2"
                  alt="SITEPOINT"
                  className="w-6 h-6 rounded-full object-contain shrink-0"
                  referrerPolicy="no-referrer"
                />
                <SitepointWordmark3D size="sm" />
                <span className="hidden xl:inline text-[#3F3F46]" aria-hidden="true">·</span>
                <span className="hidden xl:inline text-xs font-medium text-[#A1A1AA] truncate">
                  Workspace Command Console
                </span>
              </div>

              {/* Interactive Preview Mode Switcher */}
              <div className="flex items-center gap-1 p-1 rounded-lg bg-[#08080B] border border-[#23232C] overflow-x-auto max-w-full">
                {(
                  [
                    { key: 'overview', label: 'Overview' },
                    { key: 'reports', label: 'Reports' },
                    { key: 'inventory', label: 'Inventory' },
                    { key: 'workforce', label: 'Workforce' },
                    { key: 'equipment', label: 'Equipment' },
                    { key: 'approvals', label: 'Approvals' },
                  ] as Array<{ key: ShowcaseView; label: string }>
                ).map((tab) => {
                  const active = showcaseView === tab.key;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      data-active={active ? 'true' : 'false'}
                      onClick={() => setShowcaseView(tab.key)}
                      className={`sp-no-hover sp-nav-pill sp-nav-pill-dark relative px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap shrink-0 group ${
                        active ? 'text-white' : 'text-[#A1A1AA]'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="landing-showcase-tab"
                          transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                          className="sp-active-pill absolute inset-0 rounded-md bg-gradient-to-b from-[#231914] to-[#1A1412] border border-[#F97316]/50 transition-[border-color,box-shadow,filter] duration-150"
                          aria-hidden="true"
                        />
                      )}
                      <span className="relative z-10">{tab.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Preview Body with sleek mini architectural nav rail */}
            <div className="grid grid-cols-1 lg:grid-cols-12">
              {/* Mini Left Command Rail */}
              <aside className="hidden lg:flex lg:col-span-2 flex-col justify-between p-4 border-r border-[#1D1D25] bg-[#09090D]">
                <div className="space-y-1 text-xs">
                  {[
                    { id: 'overview' as ShowcaseView, icon: BarChart3, label: 'Portfolio' },
                    { id: 'reports' as ShowcaseView, icon: FileText, label: 'Daily Logs' },
                    { id: 'inventory' as ShowcaseView, icon: Boxes, label: 'Inventory' },
                  ].map((item) => {
                    const Icon = item.icon;
                    const active = showcaseView === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        data-solid-active={active ? 'true' : 'false'}
                        onClick={() => setShowcaseView(item.id)}
                        className={`sp-no-hover sp-nav-pill sp-nav-pill-dark w-full flex items-center gap-2.5 px-3 py-2 rounded-lg font-medium cursor-pointer ${
                          active
                            ? 'bg-[#1D1510] text-[#FB923C] border border-[#F97316]/45'
                            : 'text-[#A1A1AA]'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5 shrink-0" />
                        <span>{item.label}</span>
                      </button>
                    );
                  })}

                  <div className="pt-3 mt-3 border-t border-[#1D1D25] space-y-1">
                    {[
                      { id: 'workforce' as ShowcaseView, icon: Users, label: 'Workforce' },
                      { id: 'equipment' as ShowcaseView, icon: Truck, label: 'Equipment' },
                      { id: 'approvals' as ShowcaseView, icon: AlertTriangle, label: 'Approvals' },
                    ].map((extra) => {
                      const Icon = extra.icon;
                      const active = showcaseView === extra.id;
                      const pendingCount = extra.id === 'approvals' ? 3 - approvedIds.length : 0;
                      return (
                        <button
                          key={extra.id}
                          type="button"
                          data-solid-active={active ? 'true' : 'false'}
                          onClick={() => setShowcaseView(extra.id)}
                          className={`sp-no-hover sp-nav-pill sp-nav-pill-dark w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-[11px] font-medium cursor-pointer ${
                            active
                              ? 'bg-[#1D1510] text-[#FB923C] border border-[#F97316]/45'
                              : 'text-[#A1A1AA]'
                          }`}
                        >
                          <span className="flex items-center gap-2.5 min-w-0">
                            <Icon className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">{extra.label}</span>
                          </span>
                          {pendingCount > 0 && (
                            <span className="font-mono text-[10px] text-[#FB923C] tabular-nums">
                              {pendingCount}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="p-3 rounded-lg bg-[#121217] border border-[#202028] space-y-1.5">
                  <p className="text-[10px] font-mono text-[#FB923C]">SYNC STATUS</p>
                  <p className="text-[11px] text-[#D4D4D8] font-medium">4 sites reporting</p>
                  <div className="w-full h-1 rounded-full bg-[#22222B] overflow-hidden">
                    <div className="w-[82%] h-full rounded-full bg-gradient-to-r from-[#EA580C] to-[#FDBA74]" />
                  </div>
                </div>
              </aside>

              {/* Main Dynamic Tab View */}
              <div className="lg:col-span-10 p-5 sm:p-7">
                <AnimatePresence mode="wait">
                  {showcaseView === 'overview' && (
                    <motion.div
                      key="showcase-overview"
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                      className="space-y-6"
                    >
                      {/* 4 Elevated KPI Cards */}
                      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
                        {[
                          { label: 'Active Jobsites', value: '4', meta: '3 on schedule · 1 flagged', bar: 75 },
                          { label: 'Crew On Site Today', value: '123', meta: '94.6% attendance logged', bar: 95 },
                          { label: 'Open Field Tasks', value: '38', meta: '14 due this week', bar: 62 },
                          { label: 'Material Alerts', value: '2', meta: 'Low stock thresholds', bar: 24 },
                        ].map((kpi) => (
                          <TiltCard3D
                            key={kpi.label}
                            maxTilt={5}
                            className="p-4 rounded-xl bg-[#121218] border border-[#23232C] hover:border-[#F97316]/45 transition-colors"
                          >
                            <p className="text-xs text-[#A1A1AA]">{kpi.label}</p>
                            <p className="mt-2 text-2xl sm:text-3xl font-semibold text-white tabular-nums tracking-tight">
                              {kpi.value}
                            </p>
                            <div className="mt-3 w-full h-1 rounded-full bg-[#1F1F28] overflow-hidden">
                              <motion.div
                                initial={{ scaleX: 0 }}
                                animate={{ scaleX: 1 }}
                                transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
                                style={{ width: `${kpi.bar}%`, transformOrigin: 'left' }}
                                className="h-full rounded-full bg-gradient-to-r from-[#EA580C] to-[#FB923C]"
                              />
                            </div>
                            <p className="mt-1.5 text-[11px] text-[#71717A]">{kpi.meta}</p>
                          </TiltCard3D>
                        ))}
                      </div>

                      {/* Split Portfolio Table + Rising Activity Chart */}
                      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                        <div className="lg:col-span-7 p-5 rounded-xl bg-[#121218] border border-[#23232C]">
                          <div className="flex items-center justify-between mb-4">
                            <div>
                              <h3 className="text-sm font-semibold text-white">Active Site Portfolio</h3>
                              <p className="text-xs text-[#71717A] mt-0.5">Live completion across assigned construction sites</p>
                            </div>
                            <span className="text-xs font-mono text-[#FB923C] tabular-nums">4 sites</span>
                          </div>

                          <div className="overflow-x-auto">
                            <table className="w-full text-left text-xs">
                              <thead>
                                <tr className="border-b border-[#202028] text-[#71717A]">
                                  <th className="py-2 pr-3 font-medium">Project</th>
                                  <th className="py-2 pr-3 font-medium text-right">Crew</th>
                                  <th className="py-2 pr-3 font-medium text-right">Progress</th>
                                  <th className="py-2 font-medium text-right">Status</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-[#1C1C24]">
                                {SHOWCASE_SITES.map((s) => (
                                  <tr key={s.code} className="hover:bg-[#191922] transition-colors">
                                    <td className="py-3 pr-3">
                                      <div className="font-medium text-[#F4F4F5]">{s.name}</div>
                                      <div className="text-[11px] font-mono text-[#71717A]">{s.code}</div>
                                    </td>
                                    <td className="py-3 pr-3 text-right text-[#D4D4D8] tabular-nums font-mono">
                                      {s.crew}
                                    </td>
                                    <td className="py-3 pr-3 text-right">
                                      <div className="inline-flex items-center gap-2">
                                        <div className="w-20 h-1.5 rounded-full bg-[#23232C] overflow-hidden hidden sm:block">
                                          <motion.div
                                            initial={{ scaleX: 0 }}
                                            animate={{ scaleX: 1 }}
                                            transition={{ duration: 0.65, ease: [0.16, 1, 0.3, 1] }}
                                            className="h-full rounded-full bg-gradient-to-r from-[#EA580C] via-[#F97316] to-[#FDBA74]"
                                            style={{ width: `${s.progress}%`, transformOrigin: 'left' }}
                                          />
                                        </div>
                                        <span className="text-[#F4F4F5] tabular-nums font-mono w-9 text-right">
                                          {s.progress}%
                                        </span>
                                      </div>
                                    </td>
                                    <td
                                      className={`py-3 text-right font-medium ${
                                        s.status === 'Attention'
                                          ? 'text-[#FB923C]'
                                          : s.status === 'Finishing'
                                          ? 'text-[#4ADE80]'
                                          : 'text-[#A1A1AA]'
                                      }`}
                                    >
                                      {s.status}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>

                        <div className="lg:col-span-5 p-5 rounded-xl bg-[#121218] border border-[#23232C] flex flex-col justify-between">
                          <div className="flex items-center justify-between mb-4">
                            <div>
                              <h3 className="text-sm font-semibold text-white">Task Completion Velocity</h3>
                              <p className="text-xs text-[#71717A] mt-0.5">Verified field updates this week</p>
                            </div>
                            <span className="text-xs font-mono text-[#FB923C] tabular-nums">+12%</span>
                          </div>

                          <div className="h-44 flex items-end justify-between gap-2.5 pt-4 border-b border-[#202028] pb-2">
                            {SHOWCASE_BARS.map((bar, idx) => (
                              <div key={bar.label} className="flex-1 flex flex-col items-center h-full justify-end gap-2 group/bar">
                                <div className="w-full max-w-[28px] h-full bg-[#1C1C24] rounded-md flex items-end overflow-hidden border border-[#23232D]">
                                  <motion.div
                                    initial={{ scaleY: 0 }}
                                    animate={{ scaleY: 1 }}
                                    transition={{ duration: 0.48, delay: idx * 0.05, ease: [0.16, 1, 0.3, 1] }}
                                    style={{ height: `${bar.pct}%`, transformOrigin: 'bottom' }}
                                    className={`w-full rounded-t-md transition-all group-hover/bar:brightness-125 ${
                                      idx === 3
                                        ? 'bg-gradient-to-t from-[#EA580C] via-[#F97316] to-[#FDE68A] shadow-[0_0_16px_rgba(249,115,22,0.55)]'
                                        : 'bg-gradient-to-t from-[#9A3412] via-[#EA580C] to-[#FB923C]'
                                    }`}
                                  />
                                </div>
                                <span className="text-[10px] font-mono text-[#71717A] group-hover/bar:text-[#FB923C] transition-colors">
                                  {bar.label}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    </motion.div>
                  )}

                  {showcaseView === 'reports' && (
                    <motion.div
                      key="showcase-reports"
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                      className="grid grid-cols-1 lg:grid-cols-12 gap-5"
                    >
                      <div className="lg:col-span-7 p-5 rounded-xl bg-[#121218] border border-[#23232C] space-y-4">
                        <div className="flex items-center justify-between border-b border-[#202028] pb-3">
                          <div>
                            <h3 className="text-sm font-semibold text-white">Daily Field Report · Level 4 Slab Pour</h3>
                            <p className="text-xs text-[#71717A] mt-0.5">Harborview Commercial Tower · Logged 18:10</p>
                          </div>
                          <span className="text-xs font-medium text-[#4ADE80]">Submitted</span>
                        </div>
                        <p className="text-xs text-[#D4D4D8] leading-relaxed">
                          Completed north-quadrant rebar inspection and concrete pour covering 380 cubic yards. Pump crew stood down on schedule with zero safety incidents. Curing blankets staged for overnight temperature dip.
                        </p>
                        <div className="grid grid-cols-3 gap-3 pt-2 border-t border-[#202028] text-xs">
                          <div className="p-2.5 rounded-lg bg-[#181820] border border-[#23232C]">
                            <span className="text-[#71717A] block text-[11px]">Crew Logged</span>
                            <span className="text-white font-semibold tabular-nums mt-0.5 block">42 workers</span>
                          </div>
                          <div className="p-2.5 rounded-lg bg-[#181820] border border-[#23232C]">
                            <span className="text-[#71717A] block text-[11px]">Photo Evidence</span>
                            <span className="text-[#FB923C] font-semibold tabular-nums mt-0.5 block">6 verified</span>
                          </div>
                          <div className="p-2.5 rounded-lg bg-[#181820] border border-[#23232C]">
                            <span className="text-[#71717A] block text-[11px]">Weather</span>
                            <span className="text-white font-semibold mt-0.5 block">Clear · 19°C</span>
                          </div>
                        </div>

                        {/* Photo thumbnails strip */}
                        <div className="grid grid-cols-3 gap-2.5 pt-1">
                          {[heroSiteImg, logisticsYardImg, equipmentFleetImg].map((thumb, i) => (
                            <div key={i} className="relative aspect-[16/10] rounded-lg overflow-hidden border border-[#262630] bg-[#16161C]">
                              <img src={thumb} alt={`Site evidence ${i + 1}`} referrerPolicy="no-referrer" className="w-full h-full object-cover hover:scale-105 transition-transform duration-300" />
                            </div>
                          ))}
                        </div>
                      </div>

                      <div className="lg:col-span-5 relative rounded-xl overflow-hidden border border-[#262630] min-h-[260px] bg-[#131318]">
                        {!imageErrors.field ? (
                          <img
                            src={fieldReportImg}
                            alt="Site engineer reviewing structural plans on a tablet at dusk"
                            referrerPolicy="no-referrer"
                            onError={() => markImgError('field')}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center bg-[#16161C] text-[#A1A1AA]">
                            <Camera className="w-8 h-8" />
                          </div>
                        )}
                        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-transparent" />
                        <div className="absolute bottom-3.5 left-4 right-4 flex items-center justify-between text-xs text-white">
                          <span>Field verification archive</span>
                          <span className="text-[#FB923C] font-mono">Private vault</span>
                        </div>
                      </div>
                    </motion.div>
                  )}

                  {showcaseView === 'inventory' && (
                    <motion.div
                      key="showcase-inventory"
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                      className="p-5 rounded-xl bg-[#121218] border border-[#23232C] space-y-5"
                    >
                      <div className="flex items-center justify-between">
                        <div>
                          <h3 className="text-sm font-semibold text-white">Stock Movement Ledger</h3>
                          <p className="text-xs text-[#71717A] mt-0.5">Receipts, consumption, and inter-site transfers</p>
                        </div>
                        <span className="text-xs text-[#FB923C] font-medium">2 low-stock items</span>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead>
                            <tr className="border-b border-[#202028] text-[#71717A]">
                              <th className="py-2 pr-3 font-medium">Material</th>
                              <th className="py-2 pr-3 font-medium">Site</th>
                              <th className="py-2 pr-3 font-medium">Stock Level</th>
                              <th className="py-2 pr-3 font-medium">Movement</th>
                              <th className="py-2 pr-3 font-medium text-right">Quantity</th>
                              <th className="py-2 font-medium text-right">Balance</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#1C1C24]">
                            {[
                              { name: 'Portland Cement (50kg)', site: 'NORTH-01', pct: 84, move: 'Received', qty: '+400 bags', bal: '1,240 bags', tone: 'text-[#4ADE80]', bar: 'bg-[#4ADE80]' },
                              { name: 'Deformed Steel Rebar 16mm', site: 'WEST-04', pct: 62, move: 'Consumed', qty: '-3.5 tons', bal: '14.2 tons', tone: 'text-[#D4D4D8]', bar: 'bg-[#F97316]' },
                              { name: 'Formwork Plywood 18mm', site: 'IND-02 → EAST-07', pct: 48, move: 'Transfer', qty: '120 sheets', bal: '85 sheets', tone: 'text-[#FB923C]', bar: 'bg-[#FB923C]' },
                              { name: 'PVC Conduit 25mm', site: 'EAST-07', pct: 18, move: 'Low Stock', qty: 'Reorder due', bal: '18 lengths', tone: 'text-[#F87171]', bar: 'bg-[#F87171]' },
                            ].map((row) => (
                              <tr key={row.name} className="hover:bg-[#191922] transition-colors">
                                <td className="py-3 pr-3 font-medium text-[#F4F4F5]">{row.name}</td>
                                <td className="py-3 pr-3 font-mono text-[11px] text-[#71717A]">{row.site}</td>
                                <td className="py-3 pr-3">
                                  <div className="w-20 h-1.5 rounded-full bg-[#23232C] overflow-hidden">
                                    <div className={`h-full rounded-full ${row.bar}`} style={{ width: `${row.pct}%` }} />
                                  </div>
                                </td>
                                <td className={`py-3 pr-3 font-medium ${row.tone}`}>{row.move}</td>
                                <td className="py-3 pr-3 text-right font-mono tabular-nums text-[#D4D4D8]">{row.qty}</td>
                                <td className="py-3 text-right font-mono tabular-nums text-white font-medium">{row.bal}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </motion.div>
                  )}

                  {showcaseView === 'workforce' && (
                    <motion.div
                      key="showcase-workforce"
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                      className="space-y-5"
                    >
                      <div className="grid grid-cols-3 gap-3.5">
                        {[
                          { label: 'Active Roster', value: '130', meta: 'Across 4 jobsites' },
                          { label: 'Trade Crews', value: '6', meta: 'Steel, concrete, MEP' },
                          { label: 'Attendance Logged', value: '94.6%', meta: 'Roll call verified' },
                        ].map((stat) => (
                          <div key={stat.label} className="p-4 rounded-xl bg-[#121218] border border-[#23232C]">
                            <p className="text-xs text-[#A1A1AA]">{stat.label}</p>
                            <p className="mt-1.5 text-2xl font-semibold text-white tabular-nums">{stat.value}</p>
                            <p className="mt-1 text-[11px] text-[#71717A]">{stat.meta}</p>
                          </div>
                        ))}
                      </div>

                      <div className="p-5 rounded-xl bg-[#121218] border border-[#23232C] space-y-4">
                        <div className="flex items-center justify-between">
                          <div>
                            <h3 className="text-sm font-semibold text-white">Workforce Trade Directory</h3>
                            <p className="text-xs text-[#71717A] mt-0.5">Clean crew roster separated from daily roll-call attendance</p>
                          </div>
                          <span className="text-xs font-mono text-[#FB923C] tabular-nums">123 on site</span>
                        </div>
                        <div className="overflow-x-auto">
                          <table className="w-full text-left text-xs">
                            <thead>
                              <tr className="border-b border-[#202028] text-[#71717A]">
                                <th className="py-2 pr-3 font-medium">Trade Crew</th>
                                <th className="py-2 pr-3 font-medium">Lead</th>
                                <th className="py-2 pr-3 font-medium">Site</th>
                                <th className="py-2 pr-3 font-medium text-right">Headcount</th>
                                <th className="py-2 font-medium text-right">Shift</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#1C1C24]">
                              {[
                                { trade: 'Structural Steel & Rigging', lead: 'R. Patel', site: 'NORTH-01', count: '26 workers', shift: 'Day Shift' },
                                { trade: 'Concrete & Formwork', lead: 'M. Alvarez', site: 'WEST-04', count: '34 workers', shift: 'Day Shift' },
                                { trade: 'Electrical & Conduit (MEP)', lead: 'S. Nair', site: 'EAST-07', count: '21 workers', shift: 'Split Shift' },
                                { trade: 'Heavy Plant Operators', lead: 'D. Kowalski', site: 'IND-02', count: '14 operators', shift: 'Day Shift' },
                              ].map((row) => (
                                <tr key={row.trade} className="hover:bg-[#191922] transition-colors">
                                  <td className="py-3 pr-3 font-medium text-[#F4F4F5]">{row.trade}</td>
                                  <td className="py-3 pr-3 text-[#D4D4D8]">{row.lead}</td>
                                  <td className="py-3 pr-3 font-mono text-[11px] text-[#71717A]">{row.site}</td>
                                  <td className="py-3 pr-3 text-right font-mono tabular-nums text-white">{row.count}</td>
                                  <td className="py-3 text-right text-[#FB923C] font-medium">{row.shift}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </motion.div>
                  )}

                  {showcaseView === 'equipment' && (
                    <motion.div
                      key="showcase-equipment"
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                      className="p-5 rounded-xl bg-[#121218] border border-[#23232C] space-y-5"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#202028] pb-4">
                        <div>
                          <h3 className="text-sm font-semibold text-white">Equipment & Fleet Console</h3>
                          <p className="text-xs text-[#71717A] mt-0.5">
                            Live register, site-to-site movements, and timestamped maintenance history
                          </p>
                        </div>

                        <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#09090D] border border-[#23232C] self-start sm:self-auto">
                          {(
                            [
                              { key: 'register', label: 'Register' },
                              { key: 'movements', label: 'Movements' },
                              { key: 'maintenance', label: 'Maintenance' },
                            ] as Array<{ key: EquipmentSubView; label: string }>
                          ).map((sub) => {
                            const active = equipmentSubView === sub.key;
                            return (
                              <button
                                key={sub.key}
                                type="button"
                                data-solid-active={active ? 'true' : 'false'}
                                onClick={() => setEquipmentSubView(sub.key)}
                                className={`sp-no-hover sp-nav-pill sp-nav-pill-dark px-2.5 py-1 rounded text-[11px] font-medium cursor-pointer whitespace-nowrap ${
                                  active
                                    ? 'bg-[#1D1510] text-[#FB923C] border border-[#F97316]/45'
                                    : 'text-[#A1A1AA]'
                                }`}
                              >
                                {sub.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {equipmentSubView === 'register' && (
                        <div className="overflow-x-auto">
                          <table className="w-full text-left text-xs">
                            <thead>
                              <tr className="border-b border-[#202028] text-[#71717A]">
                                <th className="py-2 pr-3 font-medium">Asset</th>
                                <th className="py-2 pr-3 font-medium">Code</th>
                                <th className="py-2 pr-3 font-medium">Current Site</th>
                                <th className="py-2 pr-3 font-medium">Utilization</th>
                                <th className="py-2 font-medium text-right">Status</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#1C1C24]">
                              {[
                                { name: 'Liebherr Tower Crane', code: 'TC-01', site: 'NORTH-01', util: 92, status: 'Operating', tone: 'text-[#4ADE80]' },
                                { name: 'Caterpillar Excavator 320', code: 'EX-04', site: 'WEST-04', util: 76, status: 'Operating', tone: 'text-[#4ADE80]' },
                                { name: 'Articulating Boom Lift', code: 'BL-09', site: 'IND-02', util: 48, status: 'Scheduled Service', tone: 'text-[#FB923C]' },
                                { name: 'Concrete Boom Pump', code: 'CP-02', site: 'EAST-07', util: 64, status: 'Standby', tone: 'text-[#A1A1AA]' },
                              ].map((row) => (
                                <tr key={row.code} className="hover:bg-[#191922] transition-colors">
                                  <td className="py-3 pr-3 font-medium text-[#F4F4F5]">{row.name}</td>
                                  <td className="py-3 pr-3 font-mono text-[11px] text-[#FB923C]">{row.code}</td>
                                  <td className="py-3 pr-3 font-mono text-[11px] text-[#71717A]">{row.site}</td>
                                  <td className="py-3 pr-3">
                                    <div className="inline-flex items-center gap-2">
                                      <div className="w-20 h-1.5 rounded-full bg-[#23232C] overflow-hidden">
                                        <div
                                          className="h-full rounded-full bg-gradient-to-r from-[#EA580C] to-[#FB923C]"
                                          style={{ width: `${row.util}%` }}
                                        />
                                      </div>
                                      <span className="font-mono tabular-nums text-[#D4D4D8]">{row.util}%</span>
                                    </div>
                                  </td>
                                  <td className={`py-3 text-right font-medium ${row.tone}`}>{row.status}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}

                      {equipmentSubView === 'movements' && (
                        <div className="overflow-x-auto">
                          <table className="w-full text-left text-xs">
                            <thead>
                              <tr className="border-b border-[#202028] text-[#71717A]">
                                <th className="py-2 pr-3 font-medium">Asset</th>
                                <th className="py-2 pr-3 font-medium">Transfer Route</th>
                                <th className="py-2 pr-3 font-medium">Authorized By</th>
                                <th className="py-2 font-medium text-right">Date & Time</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#1C1C24]">
                              {[
                                { asset: 'Excavator EX-04', route: 'IND-02 → WEST-04', by: 'A. Mehta (PM)', dt: 'Dec 19 · 08:15' },
                                { asset: 'Boom Lift BL-09', route: 'WEST-04 → IND-02', by: 'K. Desai (PM)', dt: 'Dec 17 · 16:40' },
                                { asset: 'Concrete Pump CP-02', route: 'NORTH-01 → EAST-07', by: 'R. Shah (Boss)', dt: 'Dec 14 · 07:30' },
                                { asset: 'Plate Compactor PC-11', route: 'EAST-07 → WEST-04', by: 'A. Mehta (PM)', dt: 'Dec 11 · 11:05' },
                              ].map((row) => (
                                <tr key={`${row.asset}-${row.dt}`} className="hover:bg-[#191922] transition-colors">
                                  <td className="py-3 pr-3 font-medium text-[#F4F4F5]">{row.asset}</td>
                                  <td className="py-3 pr-3 font-mono text-[11px] text-[#FB923C]">{row.route}</td>
                                  <td className="py-3 pr-3 text-[#D4D4D8]">{row.by}</td>
                                  <td className="py-3 text-right font-mono tabular-nums text-[#71717A]">{row.dt}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}

                      {equipmentSubView === 'maintenance' && (
                        <div className="overflow-x-auto">
                          <table className="w-full text-left text-xs">
                            <thead>
                              <tr className="border-b border-[#202028] text-[#71717A]">
                                <th className="py-2 pr-3 font-medium">Asset</th>
                                <th className="py-2 pr-3 font-medium">Service Logged</th>
                                <th className="py-2 pr-3 font-medium">Date & Time</th>
                                <th className="py-2 font-medium text-right">Status</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#1C1C24]">
                              {[
                                { asset: 'Tower Crane TC-01', task: 'Wire rope & hoist brake inspection', dt: 'Dec 19 · 14:20', status: 'Completed', tone: 'text-[#4ADE80]' },
                                { asset: 'Excavator EX-04', task: '500-hr hydraulic filter service', dt: 'Dec 18 · 09:45', status: 'Completed', tone: 'text-[#4ADE80]' },
                                { asset: 'Boom Lift BL-09', task: 'Platform tilt sensor recalibration', dt: 'Dec 20 · 10:00', status: 'Scheduled', tone: 'text-[#FB923C]' },
                                { asset: 'Concrete Pump CP-02', task: 'Seal kit replacement (wear plate)', dt: 'Dec 15 · 17:10', status: 'Completed', tone: 'text-[#4ADE80]' },
                              ].map((row) => (
                                <tr key={`${row.asset}-${row.dt}`} className="hover:bg-[#191922] transition-colors">
                                  <td className="py-3 pr-3 font-medium text-[#F4F4F5]">{row.asset}</td>
                                  <td className="py-3 pr-3 text-[#D4D4D8]">{row.task}</td>
                                  <td className="py-3 pr-3 font-mono tabular-nums text-[#71717A]">{row.dt}</td>
                                  <td className={`py-3 text-right font-medium ${row.tone}`}>{row.status}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </motion.div>
                  )}

                  {showcaseView === 'approvals' && (
                    <motion.div
                      key="showcase-approvals"
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                      className="p-5 rounded-xl bg-[#121218] border border-[#23232C] space-y-4"
                    >
                      <div className="flex items-center justify-between border-b border-[#202028] pb-3">
                        <div>
                          <h3 className="text-sm font-semibold text-white">Approval Queue & Alerts</h3>
                          <p className="text-xs text-[#71717A] mt-0.5">Click Approve below to preview instant workflow sign-off</p>
                        </div>
                        <span className="text-xs font-mono text-[#FB923C] tabular-nums">
                          {3 - approvedIds.length} pending
                        </span>
                      </div>

                      <div className="space-y-2.5">
                        {[
                          {
                            id: 'req-rebar',
                            kind: 'Material Request',
                            title: 'Deformed Steel Rebar 16mm · 6.0 tons',
                            meta: 'NORTH-01 · Requested by Site Engineer · 24m ago',
                          },
                          {
                            id: 'req-transfer',
                            kind: 'Stock Transfer',
                            title: 'Formwork Plywood 18mm · 120 sheets',
                            meta: 'IND-02 → EAST-07 · Urgent framing schedule · 1h ago',
                          },
                          {
                            id: 'req-maint',
                            kind: 'Maintenance Window',
                            title: 'Boom Lift BL-09 · Sensor calibration hold',
                            meta: 'IND-02 · Scheduled Dec 20, 10:00 AM · 2h ago',
                          },
                        ].map((item) => {
                          const isApproved = approvedIds.includes(item.id);
                          return (
                            <div
                              key={item.id}
                              className="p-3.5 rounded-xl bg-[#16161E] border border-[#242430] hover:border-[#F97316]/35 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors"
                            >
                              <div className="space-y-1 min-w-0">
                                <span className="text-[10px] font-mono uppercase tracking-wider text-[#FB923C]">
                                  {item.kind}
                                </span>
                                <p className="text-xs sm:text-[13px] font-medium text-white truncate">{item.title}</p>
                                <p className="text-[11px] text-[#71717A]">{item.meta}</p>
                              </div>
                              <button
                                type="button"
                                onClick={() => toggleApprove(item.id)}
                                disabled={isApproved}
                                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                                  isApproved
                                    ? 'bg-[#14261B] text-[#4ADE80] border border-[#4ADE80]/30 cursor-default'
                                    : 'bg-[#F97316] hover:bg-[#EA580C] text-white'
                                }`}
                              >
                                {isApproved ? 'Approved' : 'Approve'}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* ================================================================
          2. FEATURES SECTION (#features) — Asymmetric Bento + Photography
          ================================================================ */}
      <ScrollSectionStage
        id="features"
        direction="left"
        className="py-20 sm:py-28 px-4 sm:px-6 border-t border-[#1C1C24] bg-[#09090B]"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 w-[780px] h-[280px] bg-[radial-gradient(ellipse_at_top,rgba(249,115,22,0.11)_0%,rgba(9,9,11,0)_72%)]"
        />
        <div className="relative z-10 max-w-6xl mx-auto space-y-14">
          <div className="max-w-2xl mx-auto text-center">
            <p className="text-xs font-semibold text-[#FB923C] tracking-[0.14em] uppercase mb-3">
              What&apos;s Inside
            </p>
            <h2
              className="text-3xl sm:text-4xl font-semibold tracking-[-0.025em] leading-[1.12] text-white"
              style={{ textWrap: 'balance' }}
            >
              Built for the actual work on site.
            </h2>
            <p className="mt-4 text-sm sm:text-base text-[#A1A1AA] leading-relaxed">
              Six tools your crew uses every shift, wired together with role permissions and a full activity log.
            </p>
          </div>

          {/* Unified 3×2 Precision Operational Modules Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {[
              {
                number: '01',
                icon: Boxes,
                title: 'Inventory Management',
                kicker: 'Materials & Logistics',
                description:
                  'Track catalog items, site stock balances, receiving logs, daily consumption, material requests, and inter-site transfers.',
                points: ['Site stock balances', 'Receiving & usage logs', 'Inter-site transfers'],
              },
              {
                number: '02',
                icon: FileText,
                title: 'Daily Site Reporting',
                kicker: 'Verified Field Evidence',
                description:
                  'Submit structured daily progress reports with weather notes, work summaries, and private photo evidence tied directly to each project.',
                points: ['Structured daily logs', 'Private photo evidence', 'Weather & shift notes'],
              },
              {
                number: '03',
                icon: Truck,
                title: 'Equipment Tracking',
                kicker: 'Fleet & Maintenance',
                description:
                  'Maintain a live equipment register, record transfers between jobsites, and track timestamped maintenance and breakdown history.',
                points: ['Live asset register', 'Movement ledger', 'Timestamped service logs'],
              },
              {
                number: '04',
                icon: CheckSquare,
                title: 'Project Management',
                kicker: 'Multi-Site Execution',
                description:
                  'Organize multiple construction sites, assign tasks to project managers and engineers, track status transitions, and monitor site-level completion.',
                points: ['Multi-site scoping', 'Task history & ownership', 'Completion analytics'],
              },
              {
                number: '05',
                icon: Users,
                title: 'Workforce Management',
                kicker: 'Roster & Roll Call',
                description:
                  'Keep clean craft worker rosters separate from daily roll-call attendance so leadership can review headcount, trade distribution, and anomalies clearly.',
                points: ['Worker roster directory', 'Daily roll-call attendance', 'Attendance anomaly alerts'],
              },
              {
                number: '06',
                icon: AlertTriangle,
                title: 'Issue Management',
                kicker: 'Controls & Approvals',
                description:
                  'Surface blocked tasks, material shortages, and equipment breakdowns early with structured approval workflows and persistent notifications.',
                points: ['Approval queues', 'Low-stock & breakdown alerts', 'Audit-logged actions'],
              },
            ].map((feat, i) => {
              const Icon = feat.icon;
              return (
                <motion.div
                  key={feat.title}
                  initial={{ opacity: 0, y: 24 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 'some' }}
                  transition={{ duration: 0.45, delay: (i % 3) * 0.07, ease: [0.16, 1, 0.3, 1] }}
                  className="flex"
                >
                  <TiltCard3D
                    maxTilt={6}
                    className="group relative overflow-hidden p-6 rounded-2xl bg-[#111115] border border-[#23232C] hover:border-[#F97316]/50 flex flex-col justify-between space-y-6 w-full transition-colors duration-250 shadow-[0_20px_50px_-28px_rgba(0,0,0,0.85)]"
                  >
                    {/* Top amber steel edge on hover */}
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 top-0 h-[1.5px] bg-gradient-to-r from-transparent via-[#F97316] to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300"
                    />
                    <div>
                      <div className="flex items-center justify-between mb-5">
                        <div className="w-10 h-10 rounded-lg bg-[#1A1412] border border-[#F97316]/30 flex items-center justify-center text-[#FB923C] shadow-[0_6px_18px_-8px_rgba(249,115,22,0.55)]">
                          <Icon className="w-4.5 h-4.5" />
                        </div>
                        <span className="text-lg font-mono font-semibold text-[#2E2E3A] group-hover:text-[#F97316]/60 transition-colors tabular-nums">
                          {feat.number}
                        </span>
                      </div>
                      <p className="text-[11px] font-semibold text-[#FB923C] tracking-wide uppercase">
                        {feat.kicker}
                      </p>
                      <h3 className="mt-1.5 text-base font-semibold text-white tracking-tight">
                        {feat.title}
                      </h3>
                      <p className="mt-2 text-xs sm:text-[13px] text-[#A1A1AA] leading-relaxed">
                        {feat.description}
                      </p>
                    </div>

                    <ul className="space-y-2 pt-4 border-t border-[#1E1E27] text-xs text-[#D4D4D8]">
                      {feat.points.map((pt) => (
                        <li key={pt} className="flex items-center gap-2">
                          <span className="w-4 h-4 rounded bg-[#F97316]/15 text-[#FB923C] flex items-center justify-center shrink-0">
                            <Check className="w-2.5 h-2.5 stroke-[2.5]" />
                          </span>
                          <span>{pt}</span>
                        </li>
                      ))}
                    </ul>
                  </TiltCard3D>
                </motion.div>
              );
            })}
          </div>
        </div>
      </ScrollSectionStage>

      {/* ================================================================
          3. ROLE-BASED SOLUTIONS (#solutions) — 3 Structured Role Cards
          ================================================================ */}
      <ScrollSectionStage
        id="solutions"
        direction="right"
        className="py-20 sm:py-28 px-4 sm:px-6 border-t border-[#1C1C24] bg-[#0B0B0F]"
      >
        {/* Subtle blueprint hairline backdrop */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_right,rgba(255,255,255,0.02)_1px,transparent_1px),linear-gradient(to_bottom,rgba(249,115,22,0.035)_1px,transparent_1px)] bg-[size:72px_72px] [mask-image:radial-gradient(ellipse_at_center,black_38%,transparent_86%)]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[620px] h-[420px] bg-[radial-gradient(ellipse_at_center,rgba(249,115,22,0.09)_0%,rgba(11,11,15,0)_70%)]"
        />

        <div className="relative z-10 max-w-6xl mx-auto">
          <div className="max-w-2xl mx-auto text-center mb-14">
            <p className="text-xs font-semibold text-[#FB923C] tracking-[0.14em] uppercase mb-3">
              By Role
            </p>
            <h2
              className="text-3xl sm:text-4xl font-semibold tracking-[-0.025em] leading-[1.12] text-white"
              style={{ textWrap: 'balance' }}
            >
              Every team sees what matters to their job.
            </h2>
            <p className="mt-4 text-sm sm:text-base text-[#A1A1AA] leading-relaxed">
              Owners get the full picture. PMs run schedules and stock. Site engineers log the shift without digging through clutter.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-stretch">
            {/* Business Owners (Boss) */}
            <motion.div
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 'some' }}
              transition={{ duration: 0.45, delay: 0, ease: [0.16, 1, 0.3, 1] }}
              className="flex"
            >
              <TiltCard3D maxTilt={6} className="group relative overflow-hidden p-7 rounded-2xl bg-[#111115] border border-[#23232C] hover:border-[#F97316]/40 flex flex-col justify-between w-full transition-colors duration-250">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 top-0 h-[1.5px] bg-gradient-to-r from-transparent via-[#F97316] to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300"
                />
                <div>
                  <div className="w-10 h-10 rounded-lg bg-[#1A1A22] border border-[#2A2A35] group-hover:border-[#F97316]/35 flex items-center justify-center text-[#F4F4F5] group-hover:text-[#FB923C] transition-colors mb-5">
                    <Building2 className="w-5 h-5" />
                  </div>
                  <p className="text-xs text-[#A1A1AA] font-medium uppercase tracking-wider">Executive Oversight</p>
                  <h3 className="text-xl font-semibold text-white mt-1.5">For Business Owners</h3>
                  <p className="text-xs sm:text-[13px] text-[#A1A1AA] mt-2.5 leading-relaxed">
                    Complete visibility across every active jobsite, team member, inventory balance, and field report from one workspace.
                  </p>

                  <ul className="mt-6 pt-6 border-t border-[#1E1E27] space-y-3 text-xs text-[#D4D4D8]">
                    {[
                      'Portfolio-wide analytics and site comparisons',
                      'Full read access to daily reports and photo vault',
                      'Team invitations and role governance',
                      'Stock, transfer, and equipment movement oversight',
                      'Organization security and storage quota visibility',
                    ].map((item) => (
                      <li key={item} className="flex items-start gap-2.5">
                        <span className="mt-0.5 w-4 h-4 rounded bg-[#1F1F27] text-[#F97316] flex items-center justify-center shrink-0">
                          <Check className="w-2.5 h-2.5 stroke-[2.5]" />
                        </span>
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={onRequestAccess}
                  className="mt-8 w-full py-2.5 px-4 rounded-lg bg-[#18181F] hover:bg-[#22222C] border border-[#2B2B36] hover:border-[#F97316]/55 text-white hover:text-[#FB923C] text-xs font-semibold transition-colors cursor-pointer"
                >
                  Request Company Access
                </button>
              </TiltCard3D>
            </motion.div>

            {/* Project Managers (Featured center card) */}
            <motion.div
              initial={{ opacity: 0, y: 28 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 'some' }}
              transition={{ duration: 0.5, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
              className="flex"
            >
              <TiltCard3D maxTilt={7} className="relative p-7 rounded-2xl bg-[#141215] border border-[#F97316]/50 shadow-[0_26px_75px_-22px_rgba(249,115,22,0.34)] flex flex-col justify-between overflow-hidden w-full">
                {/* Razor-thin amber steel edge bar */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-[#FB923C] to-transparent"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-[380px] h-[220px] bg-[radial-gradient(ellipse_at_center,rgba(249,115,22,0.24)_0%,rgba(20,18,21,0)_72%)]"
                />
                <div className="relative z-10">
                  <div className="w-10 h-10 rounded-lg bg-[#F97316] flex items-center justify-center text-white mb-5 shadow-[0_8px_24px_-4px_rgba(249,115,22,0.65)]">
                    <ClipboardList className="w-5 h-5" />
                  </div>
                  <p className="text-xs text-[#FB923C] font-semibold uppercase tracking-wider">Operational Coordination</p>
                  <h3 className="text-xl font-semibold text-white mt-1.5">For Project Managers</h3>
                  <p className="text-xs sm:text-[13px] text-[#D4D4D8] mt-2.5 leading-relaxed">
                    Keep assigned projects moving with structured task management, material request approvals, and equipment coordination.
                  </p>

                  <ul className="mt-6 pt-6 border-t border-[#2E241E] space-y-3 text-xs text-[#F4F4F5]">
                    {[
                      'Assigned site task creation and status tracking',
                      'Review and approve site material requests',
                      'Authorize inter-site stock transfers',
                      'Coordinate equipment deployment and maintenance',
                      'Monitor daily site reports and crew attendance',
                    ].map((item) => (
                      <li key={item} className="flex items-start gap-2.5">
                        <span className="mt-0.5 w-4 h-4 rounded bg-[#F97316] text-white flex items-center justify-center shrink-0">
                          <Check className="w-2.5 h-2.5 stroke-[3]" />
                        </span>
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={onSignIn}
                  className="relative z-10 mt-8 w-full py-2.5 px-4 rounded-lg bg-[#F97316] hover:bg-[#EA580C] text-white text-xs font-semibold transition-all duration-150 active:scale-[0.98] shadow-[0_8px_24px_-8px_rgba(249,115,22,0.65)] cursor-pointer"
                >
                  Sign In to Workspace
                </button>
              </TiltCard3D>
            </motion.div>

            {/* Site Engineers */}
            <motion.div
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 'some' }}
              transition={{ duration: 0.45, delay: 0.16, ease: [0.16, 1, 0.3, 1] }}
              className="flex"
            >
              <TiltCard3D maxTilt={6} className="group relative overflow-hidden p-7 rounded-2xl bg-[#111115] border border-[#23232C] hover:border-[#F97316]/40 flex flex-col justify-between w-full transition-colors duration-250">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 top-0 h-[1.5px] bg-gradient-to-r from-transparent via-[#F97316] to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300"
                />
                <div>
                  <div className="w-10 h-10 rounded-lg bg-[#1A1A22] border border-[#2A2A35] group-hover:border-[#F97316]/35 flex items-center justify-center text-[#F4F4F5] group-hover:text-[#FB923C] transition-colors mb-5">
                    <HardHat className="w-5 h-5" />
                  </div>
                  <p className="text-xs text-[#A1A1AA] font-medium uppercase tracking-wider">Field Execution</p>
                  <h3 className="text-xl font-semibold text-white mt-1.5">For Site Engineers</h3>
                  <p className="text-xs sm:text-[13px] text-[#A1A1AA] mt-2.5 leading-relaxed">
                    Fast daily updates without the clutter. Log work, deliveries, and attendance in minutes.
                  </p>

                  <ul className="mt-6 pt-6 border-t border-[#1E1E27] space-y-3 text-xs text-[#D4D4D8]">
                    {[
                      'Quick daily roll-call attendance logging',
                      'Record material deliveries and usage on site',
                      'Submit daily field reports with photo uploads',
                      'Update assigned task progress directly',
                      'Flag equipment issues and maintenance needs',
                    ].map((item) => (
                      <li key={item} className="flex items-start gap-2.5">
                        <span className="mt-0.5 w-4 h-4 rounded bg-[#1F1F27] text-[#F97316] flex items-center justify-center shrink-0">
                          <Check className="w-2.5 h-2.5 stroke-[2.5]" />
                        </span>
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={onSignIn}
                  className="mt-8 w-full py-2.5 px-4 rounded-lg bg-[#18181F] hover:bg-[#22222C] border border-[#2B2B36] hover:border-[#F97316]/55 text-white hover:text-[#FB923C] text-xs font-semibold transition-colors cursor-pointer"
                >
                  Open Field Portal
                </button>
              </TiltCard3D>
            </motion.div>
          </div>

          {/* Dedicated Super Admin callout strip */}
          <div className="mt-8 p-5 rounded-xl bg-[#111115] border border-[#23232C] border-l-2 border-l-[#F97316]/75 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start sm:items-center gap-3.5">
              <div className="w-9 h-9 rounded-lg bg-[#1A1412] border border-[#F97316]/25 flex items-center justify-center text-[#FB923C] shrink-0">
                <ShieldCheck className="w-4.5 h-4.5" />
              </div>
              <div>
                <h4 className="text-sm font-semibold text-white">Isolated Platform Administration</h4>
                <p className="text-xs text-[#A1A1AA] mt-0.5">
                  Super Admin operators manage company onboarding requests, tenant status, and platform audit logs from a dedicated console.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onOpenSuperAdmin}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium text-[#D4D4D8] hover:text-[#FB923C] bg-[#18181F] hover:bg-[#22222C] border border-[#2B2B36] hover:border-[#F97316]/45 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>Admin Console</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </ScrollSectionStage>

      {/* ================================================================
          4. UNIFIED OPERATIONS SECTION (#about)
          ================================================================ */}
      <ScrollSectionStage
        id="about"
        direction="up-left"
        className="py-20 sm:py-28 px-4 sm:px-6 border-t border-[#1C1C24] bg-[#09090B]"
      >
        {/* Subtle architectural blueprint grid */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_right,rgba(249,115,22,0.045)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.025)_1px,transparent_1px)] bg-[size:64px_64px] [mask-image:radial-gradient(ellipse_at_center,black_45%,transparent_88%)]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-32 right-0 w-[540px] h-[360px] bg-[radial-gradient(ellipse_at_center,rgba(249,115,22,0.1)_0%,rgba(11,11,15,0)_70%)]"
        />

        <div className="relative z-10 max-w-6xl mx-auto">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-between space-y-8">
              <div>
                <p className="text-xs font-semibold text-[#FB923C] tracking-[0.14em] uppercase mb-3">
                  Why Teams Switch
                </p>
                <h2
                  className="text-3xl sm:text-4xl font-semibold tracking-[-0.025em] leading-[1.12] text-white"
                  style={{ textWrap: 'balance' }}
                >
                  Stop chasing site updates across five different apps.
                </h2>
                <p className="mt-4 text-sm sm:text-base text-[#A1A1AA] leading-relaxed max-w-xl">
                  Most builds still run on group chats, messy spreadsheets, and late-night phone calls. SITEPOINT puts every report, delivery, attendance log, and machine record in one clean spot.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                {/* Before Card */}
                <div className="rounded-xl bg-[#0F0F14] border border-dashed border-[#2C2C38] p-5 space-y-3.5">
                  <div className="flex items-center justify-between border-b border-[#1E1E27] pb-2.5">
                    <h3 className="text-xs font-semibold text-[#71717A] tracking-wide uppercase">
                      Before SITEPOINT
                    </h3>
                    <span className="font-mono text-[10px] text-[#52525B]">Fragmented</span>
                  </div>
                  <ul className="space-y-2.5 text-xs text-[#9CA3AF]">
                    {SCATTERED_ITEMS.map((item) => (
                      <li key={item} className="flex items-start gap-2.5 leading-snug">
                        <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-[#3F3F46] shrink-0" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* With SITEPOINT Card */}
                <TiltCard3D
                  maxTilt={5}
                  className="relative rounded-xl bg-[#131215] border border-[#F97316]/35 p-5 space-y-3.5 overflow-hidden shadow-[0_18px_45px_-22px_rgba(249,115,22,0.28)]"
                >
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 top-0 h-[1.5px] bg-gradient-to-r from-transparent via-[#F97316] to-transparent"
                  />
                  <div className="flex items-center justify-between border-b border-[#2B221D] pb-2.5">
                    <h3 className="text-xs font-semibold text-[#FB923C] tracking-wide uppercase">
                      With SITEPOINT
                    </h3>
                    <span className="font-mono text-[10px] text-[#FB923C]/90">Unified</span>
                  </div>
                  <ul className="space-y-2.5 text-xs text-[#F4F4F5]">
                    {UNIFIED_ITEMS.map((item) => (
                      <li key={item} className="flex items-start gap-2.5 leading-snug">
                        <span className="mt-0.5 w-4 h-4 rounded bg-[#F97316] text-white flex items-center justify-center shrink-0 shadow-[0_2px_10px_rgba(249,115,22,0.4)]">
                          <Check className="w-2.5 h-2.5 stroke-[3]" />
                        </span>
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </TiltCard3D>
              </div>
            </div>

            <div className="lg:col-span-6 flex">
              <TiltCard3D
                maxTilt={5}
                className="group relative rounded-2xl overflow-hidden border border-[#282834] hover:border-[#F97316]/45 min-h-[360px] lg:h-full w-full bg-[#111115] shadow-[0_30px_80px_-28px_rgba(0,0,0,0.85)] transition-colors duration-300"
              >
                {/* Amber architectural steel edge */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 top-0 h-[1.5px] z-20 bg-gradient-to-r from-transparent via-[#F97316]/80 to-transparent"
                />
                {/* L-bracket architectural registration corners */}
                <span aria-hidden="true" className="pointer-events-none absolute top-4 left-4 w-5 h-5 border-t-2 border-l-2 border-[#F97316]/75 z-20" />
                <span aria-hidden="true" className="pointer-events-none absolute top-4 right-4 w-5 h-5 border-t-2 border-r-2 border-[#F97316]/75 z-20" />
                <span aria-hidden="true" className="pointer-events-none absolute bottom-4 left-4 w-5 h-5 border-b-2 border-l-2 border-[#F97316]/55 z-20" />
                <span aria-hidden="true" className="pointer-events-none absolute bottom-4 right-4 w-5 h-5 border-b-2 border-r-2 border-[#F97316]/55 z-20" />

                {!imageErrors.hero ? (
                  <img
                    src={heroSiteImg}
                    alt="Modern high-rise construction site at twilight illuminated by warm amber site lights"
                    referrerPolicy="no-referrer"
                    onError={() => markImgError('hero')}
                    className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-[1.04]"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center bg-[#14141A] text-[#A1A1AA]">
                    <Building2 className="w-10 h-10" />
                  </div>
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-[#09090B]/95 via-[#09090B]/28 to-black/20" />
                <div className="absolute bottom-7 left-7 right-7 z-10 flex flex-wrap items-end justify-between gap-4">
                  <div className="max-w-sm">
                    <p className="text-xs text-[#FB923C] font-semibold tracking-wide uppercase">
                      Live Jobsite View
                    </p>
                    <p className="text-lg sm:text-xl font-semibold text-white mt-1.5 leading-snug">
                      Check every active site without calling for a status update.
                    </p>
                  </div>
                  <div className="px-3 py-1.5 rounded-lg bg-black/55 border border-white/10 text-xs font-mono text-[#E4E4E7] inline-flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-[#F97316]" />
                    Multi-site ready
                  </div>
                </div>
              </TiltCard3D>
            </div>
          </div>
        </div>
      </ScrollSectionStage>

      {/* ================================================================
          5. FINAL CALL TO ACTION (#get-started) — Split Dark Banner w/ Preview
          ================================================================ */}
      <ScrollSectionStage
        id="get-started"
        direction="scale"
        className="py-20 sm:py-28 px-4 sm:px-6 border-t border-[#1C1C24] bg-[#0B0B0F]"
      >
        <div className="max-w-6xl mx-auto">
          <div className="relative rounded-3xl border border-[#282834] bg-[#0F0F14] overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-center shadow-[0_32px_90px_-32px_rgba(0,0,0,0.9)]">
            {/* Amber steel top edge */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-[1.5px] z-20 bg-gradient-to-r from-transparent via-[#F97316] to-transparent"
            />
            {/* Architectural blueprint grid overlay */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_right,rgba(249,115,22,0.04)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.02)_1px,transparent_1px)] bg-[size:48px_48px] [mask-image:radial-gradient(ellipse_at_right,black_30%,transparent_85%)]"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-24 -bottom-24 w-[520px] h-[360px] bg-[radial-gradient(ellipse_at_center,rgba(249,115,22,0.24)_0%,rgba(15,15,20,0)_72%)]"
            />

            <div className="relative z-10 lg:col-span-6 p-8 sm:p-12 lg:p-14 space-y-5">
              <p className="text-xs font-semibold text-[#FB923C] tracking-[0.14em] uppercase">
                Ready to Start?
              </p>
              <h2
                className="text-3xl sm:text-4xl font-semibold tracking-[-0.025em] leading-[1.1] text-white"
                style={{ textWrap: 'balance' }}
              >
                Put every jobsite on the same page.
              </h2>
              <p className="text-sm text-[#A1A1AA] leading-relaxed max-w-md">
                Send an access request to set up your company workspace. Once approved, we&apos;ll send your private setup link directly.
              </p>

              <div className="pt-2 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={onRequestAccess}
                  className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-[#F97316] hover:bg-[#EA580C] text-white text-sm font-semibold transition-all duration-150 active:scale-[0.98] shadow-[0_8px_24px_-8px_rgba(249,115,22,0.7)] cursor-pointer whitespace-nowrap"
                >
                  <span>Request Company Access</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={onSignIn}
                  className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-[#17171D] hover:bg-[#22222B] border border-[#2A2A34] hover:border-[#F97316]/45 text-[#F4F4F5] hover:text-[#FB923C] text-sm font-medium transition-colors cursor-pointer whitespace-nowrap"
                >
                  <span>Sign In</span>
                </button>
              </div>
            </div>

            {/* Right 3D tilted operations preview with rising bar skyline */}
            <div className="relative z-10 lg:col-span-6 px-8 pb-8 lg:py-10 lg:pr-0 lg:pl-6">
              <TiltCard3D
                maxTilt={4}
                className="rounded-xl lg:rounded-r-none border border-[#2A2A36] lg:border-r-0 bg-[#121218] p-5 shadow-2xl space-y-4 overflow-hidden"
              >
                <div className="flex items-center justify-between border-b border-[#20202A] pb-3">
                  <div className="flex items-center gap-2">
                    <BarChart3 className="w-4 h-4 text-[#FB923C]" />
                    <span className="text-xs font-semibold text-white">Company Operations Snapshot</span>
                  </div>
                  <span className="text-[11px] font-mono text-[#71717A]">30-day window</span>
                </div>

                <div className="grid grid-cols-3 gap-3 text-xs">
                  <div className="p-3 rounded-lg bg-[#17171F] border border-[#242430]">
                    <span className="text-[#71717A] block">Sites Active</span>
                    <span className="text-lg font-semibold text-white tabular-nums mt-1 block">4</span>
                  </div>
                  <div className="p-3 rounded-lg bg-[#17171F] border border-[#242430]">
                    <span className="text-[#71717A] block">Reports Filed</span>
                    <span className="text-lg font-semibold text-white tabular-nums mt-1 block">112</span>
                  </div>
                  <div className="p-3 rounded-lg bg-[#17171F] border border-[#242430]">
                    <span className="text-[#71717A] block">Avg Attendance</span>
                    <span className="text-lg font-semibold text-[#4ADE80] tabular-nums mt-1 block">94.6%</span>
                  </div>
                </div>

                {/* Animated rising-structure progress bars */}
                <div className="p-3 rounded-lg bg-[#15151C] border border-[#20202B]">
                  <div className="flex items-center justify-between mb-2.5 text-[10px] font-mono text-[#71717A]">
                    <span>FLOOR COMPLETION TREND</span>
                    <span className="text-[#FB923C]">+18.4% MoM</span>
                  </div>
                  <div className="flex items-end gap-1.5 h-14">
                    {[32, 44, 51, 58, 66, 78, 88].map((h, idx) => (
                      <motion.div
                        key={h}
                        initial={{ scaleY: 0 }}
                        whileInView={{ scaleY: 1 }}
                        viewport={{ once: true, amount: 'some' }}
                        transition={{ duration: 0.45, delay: 0.1 + idx * 0.05, ease: [0.16, 1, 0.3, 1] }}
                        style={{ height: `${h}%`, transformOrigin: 'bottom' }}
                        className="flex-1 rounded-t-sm bg-gradient-to-t from-[#C2410C]/80 via-[#F97316] to-[#FDBA74]"
                      />
                    ))}
                  </div>
                </div>

                <div className="space-y-2 pt-0.5">
                  {[
                    { icon: Layers, label: 'Harborview Tower · Rebar delivery verified', meta: '12m ago' },
                    { icon: Wrench, label: 'Excavator EX-04 · Scheduled service logged', meta: '1h ago' },
                    { icon: CheckSquare, label: 'Westside Annex · Level 2 framing completed', meta: '3h ago' },
                  ].map((item) => {
                    const Icon = item.icon;
                    return (
                      <div
                        key={item.label}
                        className="flex items-center justify-between gap-3 py-2 px-3 rounded-lg bg-[#16161D] hover:bg-[#1B1B24] border border-[#20202A] hover:border-[#F97316]/30 text-xs transition-colors"
                      >
                        <span className="flex items-center gap-2.5 text-[#D4D4D8] truncate">
                          <Icon className="w-3.5 h-3.5 text-[#FB923C] shrink-0" />
                          <span className="truncate">{item.label}</span>
                        </span>
                        <span className="text-[11px] font-mono text-[#71717A] shrink-0">{item.meta}</span>
                      </div>
                    );
                  })}
                </div>
              </TiltCard3D>
            </div>
          </div>
        </div>
      </ScrollSectionStage>

      {/* ================================================================
          6. DEDICATED CONTACT SECTION (#contact)
          ================================================================ */}
      <ScrollSectionStage
        id="contact"
        direction="right-up"
        className="py-20 sm:py-28 px-4 sm:px-6 border-t border-[#1C1C24] bg-[#09090B]"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_right,rgba(249,115,22,0.04)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.02)_1px,transparent_1px)] bg-[size:64px_64px] [mask-image:radial-gradient(ellipse_at_center,black_40%,transparent_88%)]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 left-1/4 w-[560px] h-[320px] bg-[radial-gradient(ellipse_at_center,rgba(249,115,22,0.12)_0%,rgba(11,11,15,0)_72%)]"
        />

        <div className="relative z-10 max-w-6xl mx-auto">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
            {/* Left: Heading & Direct Contact Cards */}
            <div className="lg:col-span-5 flex flex-col justify-between space-y-6">
              <div>
                <p className="text-xs font-semibold text-[#FB923C] tracking-[0.14em] uppercase mb-3">
                  Talk to Us
                </p>
                <h2
                  className="text-3xl sm:text-4xl font-semibold tracking-[-0.025em] leading-[1.12] text-white"
                  style={{ textWrap: 'balance' }}
                >
                  Questions, demos, or onboarding? Drop us a message.
                </h2>
                <p className="mt-4 text-sm text-[#A1A1AA] leading-relaxed">
                  Setting up multiple sites or moving off spreadsheets? Send a note straight from here or call us directly.
                </p>
              </div>

              <div className="space-y-3.5">
                {/* Email Card */}
                <TiltCard3D
                  maxTilt={4}
                  className="group relative overflow-hidden p-4 rounded-2xl bg-[#111116] border border-[#24242F] hover:border-[#F97316]/50 transition-colors"
                >
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 top-0 h-[1.5px] bg-gradient-to-r from-transparent via-[#F97316] to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300"
                  />
                  <div className="flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={focusContactComposer}
                      className="sp-no-hover flex items-center gap-3.5 min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <div className="w-10 h-10 rounded-xl bg-[#1A1412] border border-[#F97316]/30 flex items-center justify-center text-[#FB923C] shrink-0">
                        <Mail className="w-4.5 h-4.5" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-[11px] font-mono uppercase tracking-wider text-[#71717A]">
                          Email (Direct)
                        </p>
                        <p className="text-sm font-semibold text-white group-hover:text-[#FB923C] transition-colors truncate">
                          akshbhayani23@gmail.com
                        </p>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCopy('email', 'akshbhayani23@gmail.com')}
                      aria-label="Copy email address"
                      className="px-2.5 py-1.5 rounded-lg bg-[#181820] hover:bg-[#22222D] border border-[#2B2B38] text-[11px] font-medium text-[#D4D4D8] hover:text-[#FB923C] inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
                    >
                      {copiedField === 'email' ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-[#4ADE80]" />
                          <span className="text-[#4ADE80]">Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline">Copy</span>
                        </>
                      )}
                    </button>
                  </div>
                </TiltCard3D>

                {/* Phone Card */}
                <TiltCard3D
                  maxTilt={4}
                  className="group relative overflow-hidden p-4 rounded-2xl bg-[#111116] border border-[#24242F] hover:border-[#F97316]/50 transition-colors"
                >
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 top-0 h-[1.5px] bg-gradient-to-r from-transparent via-[#F97316] to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300"
                  />
                  <div className="flex items-center justify-between gap-3">
                    <a
                      href="tel:9428801035"
                      className="flex items-center gap-3.5 min-w-0 flex-1"
                    >
                      <div className="w-10 h-10 rounded-xl bg-[#1A1412] border border-[#F97316]/30 flex items-center justify-center text-[#FB923C] shrink-0">
                        <Phone className="w-4.5 h-4.5" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-[11px] font-mono uppercase tracking-wider text-[#71717A]">
                          Phone
                        </p>
                        <p className="text-sm font-semibold text-white group-hover:text-[#FB923C] transition-colors font-mono tabular-nums">
                          9428801035
                        </p>
                      </div>
                    </a>
                    <button
                      type="button"
                      onClick={() => handleCopy('phone', '9428801035')}
                      aria-label="Copy phone number"
                      className="px-2.5 py-1.5 rounded-lg bg-[#181820] hover:bg-[#22222D] border border-[#2B2B38] text-[11px] font-medium text-[#D4D4D8] hover:text-[#FB923C] inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
                    >
                      {copiedField === 'phone' ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-[#4ADE80]" />
                          <span className="text-[#4ADE80]">Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline">Copy</span>
                        </>
                      )}
                    </button>
                  </div>
                </TiltCard3D>
              </div>
            </div>

            {/* Right: Direct Email Inquiry Composer */}
            <div className="lg:col-span-7 flex">
              <TiltCard3D
                maxTilt={3}
                className="relative overflow-hidden w-full rounded-2xl bg-[#111116] border border-[#262632] p-6 sm:p-8 shadow-[0_28px_70px_-28px_rgba(0,0,0,0.9)] flex flex-col justify-between"
              >
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 top-0 h-[1.5px] bg-gradient-to-r from-transparent via-[#F97316] to-transparent"
                />

                <form onSubmit={handleSendInquiry} className="space-y-4" noValidate>
                  <div className="flex items-center justify-between border-b border-[#20202A] pb-3.5">
                    <div>
                      <h3 className="text-base font-semibold text-white">Send a Message</h3>
                      <p className="text-xs text-[#71717A] mt-0.5">
                        Sent straight to our inbox from here. No mail app popup.
                      </p>
                    </div>
                  </div>

                  {/* Hidden honeypot field against bots */}
                  <input
                    type="text"
                    name="website"
                    tabIndex={-1}
                    autoComplete="off"
                    value={inquiryWebsite}
                    onChange={(e) => setInquiryWebsite(e.target.value)}
                    className="hidden"
                    aria-hidden="true"
                  />

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label htmlFor="contact-name" className="block text-xs font-medium text-[#D4D4D8]">
                        Your Name
                      </label>
                      <input
                        id="contact-name"
                        type="text"
                        required
                        value={inquiryName}
                        onChange={(e) => setInquiryName(e.target.value)}
                        placeholder="Full name"
                        disabled={inquiryStatus === 'sending'}
                        className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0B10] border border-[#262633] focus:border-[#F97316] focus:outline-none text-sm text-white placeholder:text-[#52525B] transition-colors disabled:opacity-60"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label htmlFor="contact-email" className="block text-xs font-medium text-[#D4D4D8]">
                        Your Email
                      </label>
                      <input
                        id="contact-email"
                        type="email"
                        required
                        value={inquiryEmail}
                        onChange={(e) => setInquiryEmail(e.target.value)}
                        placeholder="you@company.com"
                        disabled={inquiryStatus === 'sending'}
                        className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0B10] border border-[#262633] focus:border-[#F97316] focus:outline-none text-sm text-white placeholder:text-[#52525B] transition-colors disabled:opacity-60"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="contact-company" className="block text-xs font-medium text-[#D4D4D8]">
                      Company / Site <span className="text-[#52525B] font-normal">(optional)</span>
                    </label>
                    <input
                      id="contact-company"
                      type="text"
                      value={inquiryCompany}
                      onChange={(e) => setInquiryCompany(e.target.value)}
                      placeholder="Organization or project name"
                      disabled={inquiryStatus === 'sending'}
                      className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0B10] border border-[#262633] focus:border-[#F97316] focus:outline-none text-sm text-white placeholder:text-[#52525B] transition-colors disabled:opacity-60"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="contact-message" className="block text-xs font-medium text-[#D4D4D8]">
                      Message
                    </label>
                    <textarea
                      id="contact-message"
                      rows={4}
                      required
                      value={inquiryMessage}
                      onChange={(e) => setInquiryMessage(e.target.value)}
                      placeholder="Tell us about your sites, crew size, or what you want to see..."
                      disabled={inquiryStatus === 'sending'}
                      className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0B10] border border-[#262633] focus:border-[#F97316] focus:outline-none text-sm text-white placeholder:text-[#52525B] resize-none transition-colors disabled:opacity-60"
                    />
                  </div>

                  {inquiryStatus === 'sent' && inquiryFeedback && (
                    <div
                      role="status"
                      className="flex items-start gap-2.5 rounded-xl bg-[#0F1F16] border border-[#22C55E]/35 px-3.5 py-2.5 text-xs text-[#86EFAC]"
                    >
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-[#4ADE80]" />
                      <span>{inquiryFeedback}</span>
                    </div>
                  )}

                  {inquiryStatus === 'error' && inquiryFeedback && (
                    <div
                      role="alert"
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#1F1214] border border-[#F97316]/40 px-3.5 py-2.5 text-xs text-[#FDBA74]"
                    >
                      <span className="flex items-start gap-2 flex-1 min-w-[180px]">
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#FB923C]" />
                        <span>{inquiryFeedback}</span>
                      </span>
                      {inquiryMessage.trim().length > 0 && (
                        <button
                          type="button"
                          onClick={handleCopyDraft}
                          className="px-2.5 py-1 rounded-md bg-[#2A1B16] hover:bg-[#38231B] border border-[#F97316]/40 text-[11px] font-medium text-[#FED7AA] inline-flex items-center gap-1 cursor-pointer shrink-0"
                        >
                          {copiedDraft ? (
                            <>
                              <Check className="w-3 h-3 text-[#4ADE80]" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" />
                              <span>Copy message</span>
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  )}

                  <div className="pt-2 flex flex-wrap items-center gap-3">
                    <button
                      type="submit"
                      disabled={inquiryStatus === 'sending'}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#F97316] hover:bg-[#EA580C] disabled:opacity-65 disabled:cursor-not-allowed text-white text-sm font-semibold transition-all duration-150 active:scale-[0.98] shadow-[0_8px_24px_-8px_rgba(249,115,22,0.7)] cursor-pointer whitespace-nowrap"
                    >
                      {inquiryStatus === 'sending' ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Sending...</span>
                        </>
                      ) : (
                        <>
                          <Send className="w-4 h-4" />
                          <span>Send Message</span>
                        </>
                      )}
                    </button>
                    <a
                      href="tel:9428801035"
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#181820] hover:bg-[#22222D] border border-[#2B2B38] hover:border-[#F97316]/50 text-[#F4F4F5] hover:text-[#FB923C] text-sm font-medium transition-colors whitespace-nowrap"
                    >
                      <Phone className="w-4 h-4" />
                      <span>Call 9428801035</span>
                    </a>
                  </div>
                </form>
              </TiltCard3D>
            </div>
          </div>
        </div>
      </ScrollSectionStage>

      {/* ================================================================
          7. UPGRADED ARCHITECTURAL FOOTER
          ================================================================ */}
      <footer className="relative overflow-hidden border-t border-[#1D1D26] bg-[#08080B] pt-16 pb-10 px-4 sm:px-6 text-xs">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-[1.5px] bg-gradient-to-r from-transparent via-[#F97316]/75 to-transparent"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-[720px] h-[220px] bg-[radial-gradient(ellipse_at_top,rgba(249,115,22,0.08)_0%,rgba(8,8,11,0)_72%)]"
        />

        <div className="relative z-10 max-w-6xl mx-auto">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-10 pb-12 border-b border-[#1D1D26]">
            {/* Brand Column */}
            <div className="md:col-span-4 space-y-4">
              <div className="flex items-center gap-2.5">
                <img
                  src="/assets/logos/sitepoint-circular.png?v=2"
                  alt="SITEPOINT"
                  className="w-8 h-8 rounded-full object-contain shrink-0 shadow-[0_0_16px_rgba(249,115,22,0.22)]"
                  referrerPolicy="no-referrer"
                />
                <SitepointWordmark3D size="md" />
              </div>
              <p className="text-xs text-[#9CA3AF] max-w-xs leading-relaxed">
                Construction operations management built for multi-site visibility, verified daily reporting, material accountability, and field execution.
              </p>
              <div className="pt-1 flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={onRequestAccess}
                  className="px-3.5 py-2 rounded-lg bg-[#F97316] hover:bg-[#EA580C] text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                >
                  Request Access
                </button>
                <button
                  type="button"
                  onClick={onSignIn}
                  className="px-3.5 py-2 rounded-lg bg-[#14141B] hover:bg-[#1E1E28] border border-[#272734] hover:border-[#F97316]/45 text-[#E4E4E7] hover:text-[#FB923C] text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
                >
                  Login
                </button>
              </div>
            </div>

            {/* Platform Links */}
            <div className="md:col-span-2 space-y-3.5">
              <h4 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#F4F4F5]">
                Platform
              </h4>
              <ul className="space-y-2.5 text-[#A1A1AA]">
                {[
                  { href: '#workspace', label: 'Workspace' },
                  { href: '#features', label: 'Features' },
                  { href: '#solutions', label: 'Solutions' },
                  { href: '#about', label: 'About' },
                  { href: '#contact', label: 'Contact' },
                ].map((link) => (
                  <li key={link.href}>
                    <a
                      href={link.href}
                      className="group/fl inline-flex items-center gap-1.5 hover:text-[#FB923C] transition-colors"
                    >
                      <span className="w-1 h-1 rounded-full bg-[#3F3F46] group-hover/fl:bg-[#F97316] transition-colors" />
                      <span>{link.label}</span>
                    </a>
                  </li>
                ))}
                <li>
                  <a
                    href="/judge"
                    onClick={(e) => {
                      e.preventDefault();
                      window.history.pushState({}, '', '/judge');
                      window.dispatchEvent(new PopStateEvent('popstate'));
                    }}
                    className="group/fl inline-flex items-center gap-1.5 text-[#FB923C] hover:text-[#FDBA74] transition-colors font-medium"
                  >
                    <span className="w-1 h-1 rounded-full bg-[#F97316]" />
                    <span>Judge Preview</span>
                  </a>
                </li>
                <li>
                  <a
                    href="/pitch"
                    onClick={(e) => {
                      e.preventDefault();
                      window.history.pushState({}, '', '/pitch');
                      window.dispatchEvent(new PopStateEvent('popstate'));
                    }}
                    className="group/fl inline-flex items-center gap-1.5 text-[#A1A1AA] hover:text-[#FB923C] transition-colors"
                  >
                    <span className="w-1 h-1 rounded-full bg-[#3F3F46] group-hover/fl:bg-[#F97316]" />
                    <span>Pitch Deck</span>
                  </a>
                </li>
              </ul>
            </div>

            {/* Access Column */}
            <div className="md:col-span-3 space-y-3.5">
              <h4 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#F4F4F5]">
                Access
              </h4>
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={onSignIn}
                  className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl bg-[#101016] hover:bg-[#16161F] border border-[#20202C] hover:border-[#F97316]/40 text-[#D4D4D8] hover:text-[#FB923C] transition-colors cursor-pointer text-left"
                >
                  <LogIn className="w-3.5 h-3.5 text-[#FB923C] shrink-0" />
                  <span className="font-medium">Sign In</span>
                </button>
                <button
                  type="button"
                  onClick={onRequestAccess}
                  className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl bg-[#101016] hover:bg-[#16161F] border border-[#20202C] hover:border-[#F97316]/40 text-[#D4D4D8] hover:text-[#FB923C] transition-colors cursor-pointer text-left"
                >
                  <Building2 className="w-3.5 h-3.5 text-[#FB923C] shrink-0" />
                  <span className="font-medium">Request Company Access</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenSuperAdmin}
                  className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl bg-[#101016] hover:bg-[#16161F] border border-[#20202C] hover:border-[#F97316]/40 text-[#D4D4D8] hover:text-[#FB923C] transition-colors cursor-pointer text-left"
                >
                  <ShieldCheck className="w-3.5 h-3.5 text-[#FB923C] shrink-0" />
                  <span className="font-medium">Platform Administration</span>
                </button>
              </div>
            </div>

            {/* Direct Contact Column */}
            <div className="md:col-span-3 space-y-3.5">
              <h4 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#F4F4F5]">
                Direct Contact
              </h4>
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={focusContactComposer}
                  className="sp-no-hover w-full text-left group flex items-center gap-2.5 px-3 py-2.5 rounded-xl bg-[#101016] hover:bg-[#16161F] border border-[#20202C] hover:border-[#F97316]/40 transition-colors cursor-pointer"
                >
                  <span className="w-7 h-7 rounded-lg bg-[#1A1412] border border-[#F97316]/25 flex items-center justify-center text-[#FB923C] shrink-0">
                    <Mail className="w-3.5 h-3.5" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[10px] font-mono uppercase text-[#71717A]">Email</span>
                    <span className="block text-[#E4E4E7] group-hover:text-[#FB923C] truncate transition-colors">
                      akshbhayani23@gmail.com
                    </span>
                  </span>
                </button>
                <a
                  href="tel:9428801035"
                  className="group flex items-center gap-2.5 px-3 py-2.5 rounded-xl bg-[#101016] hover:bg-[#16161F] border border-[#20202C] hover:border-[#F97316]/40 transition-colors"
                >
                  <span className="w-7 h-7 rounded-lg bg-[#1A1412] border border-[#F97316]/25 flex items-center justify-center text-[#FB923C] shrink-0">
                    <Phone className="w-3.5 h-3.5" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[10px] font-mono uppercase text-[#71717A]">Phone</span>
                    <span className="block font-mono tabular-nums text-[#E4E4E7] group-hover:text-[#FB923C] transition-colors">
                      9428801035
                    </span>
                  </span>
                </a>
              </div>
            </div>
          </div>

          <div className="pt-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-[11px] text-[#71717A]">
            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-x-3 gap-y-1">
              <span>© {new Date().getFullYear()} SITEPOINT. All rights reserved.</span>
              <span className="hidden sm:inline text-[#2A2A36]">·</span>
              <span>Multi-site construction operations platform</span>
            </div>
            <button
              type="button"
              onClick={scrollToTop}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#101016] hover:bg-[#181822] border border-[#22222E] hover:border-[#F97316]/40 text-[#A1A1AA] hover:text-[#FB923C] transition-colors cursor-pointer whitespace-nowrap"
            >
              <ArrowUp className="w-3.5 h-3.5" />
              <span>Back to top</span>
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};
