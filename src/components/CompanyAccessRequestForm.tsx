import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Building2,
  User,
  Mail,
  Phone,
  FileText,
  ArrowLeft,
  ArrowRight,
  AlertCircle,
  CheckCircle2,
  Clock,
  Loader2,
  ShieldCheck,
  KeyRound,
  Send,
} from 'lucide-react';
import { SitepointWordmark3D } from './SitepointWordmark3D.tsx';
import { TiltCard3D } from './TiltCard3D.tsx';

interface CompanyAccessRequestFormProps {
  onSwitchToSignIn: () => void;
  onBackToOverview: () => void;
}

function toSlug(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '');
}

const ONBOARDING_STEPS = [
  {
    num: '01',
    icon: Send,
    title: 'Submit Request',
    desc: 'Share your company profile, workspace slug, and primary contact.',
  },
  {
    num: '02',
    icon: ShieldCheck,
    title: 'Admin Review',
    desc: 'A platform operator verifies your organization for tenant isolation.',
  },
  {
    num: '03',
    icon: KeyRound,
    title: '72-Hour Launch Link',
    desc: 'Receive a single-use Boss onboarding link bound to your email.',
  },
];

export const CompanyAccessRequestForm: React.FC<CompanyAccessRequestFormProps> = ({
  onSwitchToSignIn,
  onBackToOverview,
}) => {
  const [companyName, setCompanyName] = useState('');
  const [requestedSlug, setRequestedSlug] = useState('');
  const [slugManuallyEdited, setSlugManuallyEdited] = useState(false);
  const [bossFullName, setBossFullName] = useState('');
  const [businessEmail, setBusinessEmail] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [notes, setNotes] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  const previewSlug = toSlug(requestedSlug || companyName) || 'your-company';

  const handleCompanyNameChange = (value: string) => {
    setCompanyName(value);
    if (!slugManuallyEdited) {
      setRequestedSlug(toSlug(value));
    }
  };

  const handleSlugChange = (value: string) => {
    setSlugManuallyEdited(true);
    setRequestedSlug(value.toLowerCase().replace(/[^a-z0-9-]/g, ''));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (companyName.trim().length < 2) {
      setError('Company name must be at least 2 characters.');
      return;
    }

    const cleanSlug = toSlug(requestedSlug || companyName);
    if (cleanSlug.length < 2) {
      setError('Requested company slug must be at least 2 alphanumeric characters.');
      return;
    }

    if (bossFullName.trim().length < 2) {
      setError('Boss / contact full name must be at least 2 characters.');
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(businessEmail.trim())) {
      setError('Please enter a valid business email address.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/onboarding/requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          companyName: companyName.trim(),
          requestedSlug: cleanSlug,
          bossFullName: bossFullName.trim(),
          businessEmail: businessEmail.trim().toLowerCase(),
          phoneNumber: phoneNumber.trim() || undefined,
          notes: notes.trim() || undefined,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Unable to submit company access request.');
        return;
      }

      setSubmitted(true);
    } catch {
      setError('Network error submitting request. Please check your connection and try again.');
    } finally {
      setSubmitting(false);
    }
  };

  if (submitted) {
    return (
      <div className="relative z-10 w-full max-w-xl mx-auto px-4 sm:px-6 py-10">
        <motion.div
          initial={{ opacity: 0, y: 20, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
        >
          <TiltCard3D
            maxTilt={4}
            className="relative overflow-hidden rounded-2xl bg-[#0E0E14]/95 border border-[#2A2A36] p-6 sm:p-9 shadow-[0_40px_100px_-24px_rgba(0,0,0,0.95)] text-[#F4F4F5] space-y-6"
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-[#F97316] to-transparent"
            />
            <span aria-hidden="true" className="pointer-events-none absolute top-3 left-3 w-3.5 h-3.5 border-t border-l border-[#F97316]/65" />
            <span aria-hidden="true" className="pointer-events-none absolute top-3 right-3 w-3.5 h-3.5 border-t border-r border-[#F97316]/65" />

            <div className="flex flex-col items-center text-center">
              <div className="w-12 h-12 rounded-xl bg-[#14261B] border border-[#4ADE80]/35 flex items-center justify-center text-[#4ADE80] mb-4 shadow-[0_0_24px_rgba(74,222,128,0.18)]">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#FB923C] mb-1">
                Request Received
              </p>
              <h2 className="text-xl sm:text-2xl font-semibold text-white tracking-tight">
                Access Request Submitted
              </h2>
              <p className="text-xs sm:text-[13px] text-[#A1A1AA] mt-2 leading-relaxed max-w-md">
                Your organization access request is now queued for manual review by a SITEPOINT platform administrator.
              </p>
            </div>

            <div className="p-4 rounded-xl bg-[#08080C] border border-[#22222E] space-y-2.5 text-xs">
              <div className="flex items-center justify-between pb-2.5 border-b border-[#1D1D27]">
                <span className="text-[#71717A] font-medium">Status</span>
                <span className="inline-flex items-center gap-1.5 font-semibold text-[#FB923C]">
                  <Clock className="w-3.5 h-3.5" />
                  <span>Pending Review</span>
                </span>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span className="text-[#71717A]">Organization</span>
                <span className="font-semibold text-white text-right">{companyName}</span>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span className="text-[#71717A]">Requested Slug</span>
                <span className="font-mono text-[#FB923C]">{toSlug(requestedSlug || companyName)}</span>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span className="text-[#71717A]">Contact Email</span>
                <span className="font-mono text-[#E4E4E7] break-all text-right">
                  {businessEmail.trim().toLowerCase()}
                </span>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-[#1A1412] border border-[#F97316]/30 text-xs text-[#FDBA74] leading-relaxed">
              No company workspace or login account has been provisioned yet. Once approved, a single-use onboarding link valid for 72 hours will be generated for your business email address.
            </div>

            <div className="flex flex-col sm:flex-row gap-3 pt-1">
              <button
                type="button"
                onClick={onBackToOverview}
                className="flex-1 px-4 py-2.5 rounded-xl bg-[#16161F] hover:bg-[#1F1F2B] border border-[#2A2A38] hover:border-[#F97316]/45 text-white hover:text-[#FB923C] font-semibold text-xs transition-colors cursor-pointer"
              >
                Back to Overview
              </button>
              <button
                type="button"
                onClick={onSwitchToSignIn}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#F97316] hover:bg-[#EA580C] text-white font-semibold text-xs shadow-[0_10px_24px_-8px_rgba(249,115,22,0.65)] transition-all cursor-pointer"
              >
                <span>Sign In Instead</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </TiltCard3D>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="relative z-10 w-full max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-12 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
      {/* ================================================================
          LEFT: 3D Architectural Onboarding Process Showcase
          ================================================================ */}
      <motion.div
        initial={{ opacity: 0, x: -22, rotateY: 5 }}
        animate={{ opacity: 1, x: 0, rotateY: 0 }}
        transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
        style={{ transformPerspective: 1400 }}
        className="hidden lg:flex lg:col-span-5 flex-col justify-between space-y-7 select-none"
      >
        <div className="space-y-4">
          <p className="text-xs font-semibold text-[#FB923C] tracking-[0.14em] uppercase">
            Organization Provisioning
          </p>
          <h2
            className="text-4xl font-semibold tracking-[-0.03em] leading-[1.06] text-white drop-shadow-[0_12px_36px_rgba(0,0,0,0.85)]"
            style={{ textWrap: 'balance' }}
          >
            Launch your company
            <br />
            workspace.
          </h2>
          <p className="text-sm text-[#D4D4D8] max-w-md leading-relaxed">
            Every construction company gets a dedicated, role-isolated SITEPOINT environment for sites, reports, workforce, inventory, and equipment.
          </p>
        </div>

        {/* 3D Floating Onboarding Roadmap Card */}
        <motion.div
          animate={{ y: [0, -5, 0] }}
          transition={{ duration: 6.5, repeat: Infinity, ease: 'easeInOut' }}
        >
          <TiltCard3D
            maxTilt={6}
            className="relative rounded-2xl bg-[#0E0E14]/94 border border-[#282834] p-5 shadow-[0_32px_80px_-24px_rgba(0,0,0,0.92)] overflow-hidden space-y-4"
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-[1.5px] bg-gradient-to-r from-transparent via-[#F97316] to-transparent"
            />
            <span aria-hidden="true" className="pointer-events-none absolute top-2.5 left-2.5 w-3.5 h-3.5 border-t border-l border-[#F97316]/60" />
            <span aria-hidden="true" className="pointer-events-none absolute top-2.5 right-2.5 w-3.5 h-3.5 border-t border-r border-[#F97316]/60" />

            <div className="flex items-center justify-between border-b border-[#1E1E28] pb-3">
              <span className="text-[10px] font-mono uppercase tracking-[0.14em] text-[#FB923C]">
                Onboarding Steps
              </span>
              <span className="text-[10px] font-mono text-[#71717A]">Manual approval</span>
            </div>

            <div className="space-y-3">
              {ONBOARDING_STEPS.map((step, idx) => {
                const Icon = step.icon;
                return (
                  <motion.div
                    key={step.num}
                    initial={{ opacity: 0, x: -10 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ duration: 0.4, delay: 0.1 + idx * 0.08, ease: [0.16, 1, 0.3, 1] }}
                    className="flex items-start gap-3 p-2.5 rounded-xl bg-[#13131B] border border-[#20202C]"
                  >
                    <div className="w-8 h-8 rounded-lg bg-[#1A1412] border border-[#F97316]/30 flex items-center justify-center text-[#FB923C] shrink-0">
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[10px] text-[#FB923C]">{step.num}</span>
                        <p className="text-xs font-semibold text-white">{step.title}</p>
                      </div>
                      <p className="text-[11px] text-[#9CA3AF] mt-0.5 leading-snug">{step.desc}</p>
                    </div>
                  </motion.div>
                );
              })}
            </div>

            {/* Live Reactive Workspace Slug Preview */}
            <div className="p-3 rounded-xl bg-[#08080C] border border-[#22222E] flex items-center justify-between gap-2 text-[11px]">
              <span className="text-[#71717A] shrink-0">Workspace ID</span>
              <span className="font-mono text-[#FB923C] truncate">
                sitepoint/{previewSlug}
              </span>
            </div>
          </TiltCard3D>
        </motion.div>

        {/* Quiet Direct Support Line */}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-[#A1A1AA]">
          <a
            href="mailto:akshbhayani23@gmail.com"
            className="inline-flex items-center gap-1.5 hover:text-[#FB923C] transition-colors"
          >
            <Mail className="w-3.5 h-3.5 text-[#FB923C]" />
            <span>akshbhayani23@gmail.com</span>
          </a>
          <a
            href="tel:9428801035"
            className="inline-flex items-center gap-1.5 font-mono tabular-nums hover:text-[#FB923C] transition-colors"
          >
            <Phone className="w-3.5 h-3.5 text-[#FB923C]" />
            <span>9428801035</span>
          </a>
        </div>
      </motion.div>

      {/* ================================================================
          RIGHT: 3D Obsidian Request Access Form Console
          ================================================================ */}
      <motion.div
        initial={{ opacity: 0, y: 24, rotateY: -5 }}
        animate={{ opacity: 1, y: 0, rotateY: 0 }}
        transition={{ duration: 0.58, delay: 0.06, ease: [0.16, 1, 0.3, 1] }}
        style={{ transformPerspective: 1400 }}
        className="lg:col-span-7 w-full max-w-xl mx-auto lg:ml-auto lg:mr-0"
      >
        <div className="relative rounded-2xl bg-[#0E0E14]/94 border border-[#2A2A36] shadow-[0_40px_100px_-24px_rgba(0,0,0,0.95)] overflow-hidden">
          <div
            aria-hidden="true"
            className="h-[2px] w-full bg-gradient-to-r from-transparent via-[#F97316] to-transparent"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-[420px] h-[180px] bg-[radial-gradient(ellipse_at_center,rgba(249,115,22,0.16)_0%,rgba(14,14,20,0)_72%)]"
          />
          <span aria-hidden="true" className="pointer-events-none absolute top-3 left-3 w-3.5 h-3.5 border-t border-l border-[#F97316]/65" />
          <span aria-hidden="true" className="pointer-events-none absolute top-3 right-3 w-3.5 h-3.5 border-t border-r border-[#F97316]/65" />

          <div className="relative z-10 p-6 sm:p-8 space-y-6">
            {/* Top Bar */}
            <div className="flex items-center justify-between gap-3 pb-4 border-b border-[#1E1E28]">
              <div className="flex items-center gap-2.5 min-w-0">
                <img
                  src="/assets/logos/sitepoint-circular.png?v=2"
                  alt="SITEPOINT Logo"
                  className="w-7 h-7 object-contain rounded-full shrink-0 shadow-[0_0_16px_rgba(249,115,22,0.28)]"
                />
                <SitepointWordmark3D size="sm" />
              </div>

              <button
                type="button"
                onClick={onBackToOverview}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#A1A1AA] hover:text-[#FB923C] transition-colors cursor-pointer whitespace-nowrap"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Home</span>
              </button>
            </div>

            {/* Heading */}
            <div>
              <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#FB923C] mb-1">
                New Organization
              </p>
              <h1 className="text-2xl font-semibold text-white tracking-tight">
                Request Company Access
              </h1>
              <p className="text-xs text-[#A1A1AA] mt-1 leading-relaxed">
                New organizations require SITEPOINT administrator approval before provisioning a Boss account and workspace.
              </p>
            </div>

            {/* Error Alert */}
            <AnimatePresence mode="wait">
              {error && (
                <motion.div
                  key="request-error"
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.2 }}
                  className="p-3 rounded-xl bg-[#1E1012] border border-[#991B1B]/65 text-[#FCA5A5] text-xs flex items-start gap-2.5"
                >
                  <AlertCircle className="w-4 h-4 text-[#F87171] shrink-0 mt-0.5" />
                  <span>{error}</span>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Form */}
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label
                    htmlFor="req-company-name"
                    className="block text-[11px] font-medium text-[#D4D4D8] mb-1.5"
                  >
                    Company Name
                  </label>
                  <div className="relative group/input">
                    <Building2 className="w-4 h-4 text-[#52525B] group-focus-within/input:text-[#FB923C] absolute left-3.5 top-1/2 -translate-y-1/2 transition-colors pointer-events-none" />
                    <input
                      id="req-company-name"
                      type="text"
                      value={companyName}
                      onChange={(e) => handleCompanyNameChange(e.target.value)}
                      placeholder="e.g. Apex Civil Works"
                      maxLength={120}
                      className="w-full pl-10 pr-3.5 py-2.5 text-sm sm:text-xs rounded-xl border border-[#272734] bg-[#08080C] text-white placeholder:text-[#52525B] focus:outline-none focus:ring-2 focus:ring-[#F97316]/25 focus:border-[#F97316] transition-all"
                      required
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="req-company-slug"
                    className="block text-[11px] font-medium text-[#D4D4D8] mb-1.5"
                  >
                    Requested Company Slug
                  </label>
                  <input
                    id="req-company-slug"
                    type="text"
                    value={requestedSlug}
                    onChange={(e) => handleSlugChange(e.target.value)}
                    placeholder="e.g. apex-civil"
                    maxLength={64}
                    className="w-full px-3.5 py-2.5 text-sm sm:text-xs rounded-xl border border-[#272734] bg-[#08080C] text-[#FB923C] font-mono placeholder:text-[#52525B] placeholder:font-sans focus:outline-none focus:ring-2 focus:ring-[#F97316]/25 focus:border-[#F97316] transition-all"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label
                    htmlFor="req-boss-name"
                    className="block text-[11px] font-medium text-[#D4D4D8] mb-1.5"
                  >
                    Boss / Contact Full Name
                  </label>
                  <div className="relative group/input">
                    <User className="w-4 h-4 text-[#52525B] group-focus-within/input:text-[#FB923C] absolute left-3.5 top-1/2 -translate-y-1/2 transition-colors pointer-events-none" />
                    <input
                      id="req-boss-name"
                      type="text"
                      value={bossFullName}
                      onChange={(e) => setBossFullName(e.target.value)}
                      placeholder="e.g. Jordan Reyes"
                      maxLength={120}
                      className="w-full pl-10 pr-3.5 py-2.5 text-sm sm:text-xs rounded-xl border border-[#272734] bg-[#08080C] text-white placeholder:text-[#52525B] focus:outline-none focus:ring-2 focus:ring-[#F97316]/25 focus:border-[#F97316] transition-all"
                      required
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="req-phone"
                    className="block text-[11px] font-medium text-[#D4D4D8] mb-1.5"
                  >
                    Phone Number (Optional)
                  </label>
                  <div className="relative group/input">
                    <Phone className="w-4 h-4 text-[#52525B] group-focus-within/input:text-[#FB923C] absolute left-3.5 top-1/2 -translate-y-1/2 transition-colors pointer-events-none" />
                    <input
                      id="req-phone"
                      type="tel"
                      value={phoneNumber}
                      onChange={(e) => setPhoneNumber(e.target.value)}
                      placeholder="+91 98765 43210"
                      maxLength={40}
                      className="w-full pl-10 pr-3.5 py-2.5 text-sm sm:text-xs rounded-xl border border-[#272734] bg-[#08080C] text-white placeholder:text-[#52525B] focus:outline-none focus:ring-2 focus:ring-[#F97316]/25 focus:border-[#F97316] transition-all"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label
                  htmlFor="req-email"
                  className="block text-[11px] font-medium text-[#D4D4D8] mb-1.5"
                >
                  Business Email Address
                </label>
                <div className="relative group/input">
                  <Mail className="w-4 h-4 text-[#52525B] group-focus-within/input:text-[#FB923C] absolute left-3.5 top-1/2 -translate-y-1/2 transition-colors pointer-events-none" />
                  <input
                    id="req-email"
                    type="email"
                    value={businessEmail}
                    onChange={(e) => setBusinessEmail(e.target.value)}
                    placeholder="jordan@apexcivil.com"
                    maxLength={254}
                    className="w-full pl-10 pr-3.5 py-2.5 text-sm sm:text-xs rounded-xl border border-[#272734] bg-[#08080C] text-white placeholder:text-[#52525B] focus:outline-none focus:ring-2 focus:ring-[#F97316]/25 focus:border-[#F97316] transition-all"
                    required
                  />
                </div>
                <span className="block text-[10px] text-[#71717A] mt-1.5">
                  Your approved onboarding link will be strictly bound to this email address.
                </span>
              </div>

              <div>
                <label
                  htmlFor="req-notes"
                  className="block text-[11px] font-medium text-[#D4D4D8] mb-1.5"
                >
                  Additional Notes (Optional)
                </label>
                <div className="relative group/input">
                  <FileText className="w-4 h-4 text-[#52525B] group-focus-within/input:text-[#FB923C] absolute left-3.5 top-3 transition-colors pointer-events-none" />
                  <textarea
                    id="req-notes"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Project portfolio size, active sites, or onboarding timeline..."
                    rows={3}
                    maxLength={2000}
                    className="w-full pl-10 pr-3.5 py-2.5 text-sm sm:text-xs rounded-xl border border-[#272734] bg-[#08080C] text-white placeholder:text-[#52525B] focus:outline-none focus:ring-2 focus:ring-[#F97316]/25 focus:border-[#F97316] resize-none transition-all"
                  />
                </div>
              </div>

              <motion.button
                type="submit"
                disabled={submitting}
                whileTap={{ scale: 0.985 }}
                className="group relative overflow-hidden w-full mt-1 inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#F97316] hover:bg-[#EA580C] text-white font-semibold text-sm sm:text-xs shadow-[0_12px_30px_-8px_rgba(249,115,22,0.68)] transition-all disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 -left-full w-1/2 bg-gradient-to-r from-transparent via-white/25 to-transparent skew-x-[-20deg] group-hover:translate-x-[360%] transition-transform duration-700 ease-out"
                />
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Submitting Request...</span>
                  </>
                ) : (
                  <>
                    <span>Submit Access Request</span>
                    <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
                  </>
                )}
              </motion.button>
            </form>

            {/* Footer */}
            <div className="pt-4 border-t border-[#1E1E28] flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px] text-[#71717A]">
              <span>© {new Date().getFullYear()} SITEPOINT</span>
              <p>
                Already have an active account?{' '}
                <button
                  type="button"
                  onClick={onSwitchToSignIn}
                  className="font-semibold text-[#FB923C] hover:text-[#FDBA74] transition-colors cursor-pointer"
                >
                  Sign In
                </button>
              </p>
            </div>
          </div>
        </div>
      </motion.div>
    </div>
  );
};
