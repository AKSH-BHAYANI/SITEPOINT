import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Lock,
  Mail,
  ArrowLeft,
  ArrowRight,
  AlertCircle,
  Loader2,
  CheckCircle2,
  Eye,
  EyeOff,
  ShieldCheck,
  LogIn,
  Building2,
  ClipboardList,
  HardHat,
  CheckSquare,
  Boxes,
  FileText,
} from 'lucide-react';
import { SitepointWordmark3D } from './SitepointWordmark3D.tsx';
import { TiltCard3D } from './TiltCard3D.tsx';
import { getSupabaseClient, isSupabaseConfigured, ensureSupabaseConfigured } from '../lib/supabase.ts';

interface SignInFormProps {
  onSuccess: (accessToken: string) => Promise<void>;
  onSwitchToRegister: () => void;
  onOpenSuperAdminLogin?: () => void;
  onBackToHome?: () => void;
  onOpenDemo?: () => void;
  notice?: string | null;
}

type RolePreviewKey = 'boss' | 'pm' | 'se';

const ROLE_PREVIEWS: Record<
  RolePreviewKey,
  {
    label: string;
    short: string;
    icon: React.ComponentType<{ className?: string }>;
    title: string;
    subtitle: string;
    metricLabel: string;
    metricValue: string;
    metricMeta: string;
    bars: number[];
    items: Array<{ icon: React.ComponentType<{ className?: string }>; label: string; value: string }>;
  }
> = {
  boss: {
    label: 'Boss',
    short: 'Boss',
    icon: Building2,
    title: 'Executive Portfolio',
    subtitle: 'All active jobsites in one view',
    metricLabel: 'Portfolio Completion',
    metricValue: '78.4%',
    metricMeta: '4 active sites · 123 crew',
    bars: [42, 58, 63, 74, 79, 92],
    items: [
      { icon: CheckSquare, label: 'Site Reports', value: 'Synced' },
      { icon: Boxes, label: 'Stock Ledger', value: 'Verified' },
    ],
  },
  pm: {
    label: 'Project Manager',
    short: 'PM',
    icon: ClipboardList,
    title: 'Operations Command',
    subtitle: 'Tasks, approvals, and transfers',
    metricLabel: 'Pending Approvals',
    metricValue: '3 open',
    metricMeta: '2 stock · 1 maintenance',
    bars: [68, 52, 84, 61, 77, 88],
    items: [
      { icon: FileText, label: 'Daily Logs', value: '4 filed' },
      { icon: Boxes, label: 'Transfers', value: 'Active' },
    ],
  },
  se: {
    label: 'Site Engineer',
    short: 'Engineer',
    icon: HardHat,
    title: 'Field Execution',
    subtitle: 'Fast daily site logs & roll call',
    metricLabel: 'Crew Attendance',
    metricValue: '94.6%',
    metricMeta: '42 / 44 logged today',
    bars: [74, 86, 80, 91, 88, 95],
    items: [
      { icon: CheckSquare, label: 'Site Tasks', value: '6 due' },
      { icon: FileText, label: 'Photo Log', value: 'Uploaded' },
    ],
  },
};

export const SignInForm: React.FC<SignInFormProps> = ({
  onSuccess,
  onSwitchToRegister,
  onOpenSuperAdminLogin,
  onBackToHome,
  onOpenDemo,
  notice,
}) => {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rolePreview, setRolePreview] = useState<RolePreviewKey>('boss');

  const activePreview = ROLE_PREVIEWS[rolePreview];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanIdentifier = identifier.trim().toLowerCase();
    if (!cleanIdentifier) {
      setError('Please provide your login identifier.');
      return;
    }

    if (!password) {
      setError('Please enter your password.');
      return;
    }

    await ensureSupabaseConfigured();
    if (!isSupabaseConfigured) {
      setError('Supabase connection is not configured yet. Please configure VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in your environment.');
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) {
      setError('Unable to initialize Supabase client.');
      return;
    }

    setLoading(true);
    try {
      // Short handles without '@' and internal handles authenticate via password-verified /api/auth/sign-in
      // so account existence and real emails are never exposed to unauthenticated callers.
      if (!cleanIdentifier.includes('@')) {
        const signInRes = await fetch('/api/auth/sign-in', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ identifier: cleanIdentifier, password }),
        });

        const signInBody = await signInRes.json().catch(() => ({}));
        if (!signInRes.ok || !signInBody?.session?.access_token || !signInBody?.session?.refresh_token) {
          setError(signInBody?.error || 'Invalid login credentials.');
          return;
        }

        const { data: sessionData, error: setSessionErr } = await supabase.auth.setSession({
          access_token: signInBody.session.access_token,
          refresh_token: signInBody.session.refresh_token,
        });

        if (setSessionErr || !sessionData.session) {
          setError(setSessionErr?.message || 'Unable to establish authenticated session.');
          return;
        }

        await onSuccess(sessionData.session.access_token);
        return;
      }

      // Direct email or full company-scoped identifier sign-in
      const { data, error: signInError } = await supabase.auth.signInWithPassword({
        email: cleanIdentifier,
        password,
      });

      if (signInError || !data.session) {
        // Fallback for legacy `.sitepoint.internal` handles whose Auth email differs from login_identifier
        if (cleanIdentifier.endsWith('.sitepoint.internal')) {
          const signInRes = await fetch('/api/auth/sign-in', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ identifier: cleanIdentifier, password }),
          });

          const signInBody = await signInRes.json().catch(() => ({}));
          if (signInRes.ok && signInBody?.session?.access_token && signInBody?.session?.refresh_token) {
            const { data: sessionData, error: setSessionErr } = await supabase.auth.setSession({
              access_token: signInBody.session.access_token,
              refresh_token: signInBody.session.refresh_token,
            });
            if (!setSessionErr && sessionData.session) {
              await onSuccess(sessionData.session.access_token);
              return;
            }
          }
        }

        setError(signInError?.message || 'Authentication failed. Please check your credentials.');
        return;
      }

      await onSuccess(data.session.access_token);
    } catch (err: any) {
      setError(err?.message || 'An unexpected error occurred during sign in.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative z-10 w-full max-w-5xl mx-auto px-4 sm:px-6 py-8 sm:py-12 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
      {/* ================================================================
          LEFT: 3D Architectural Command Center Showcase
          ================================================================ */}
      <motion.div
        initial={{ opacity: 0, x: -22, rotateY: 6 }}
        animate={{ opacity: 1, x: 0, rotateY: 0 }}
        transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
        style={{ transformPerspective: 1400 }}
        className="hidden lg:flex lg:col-span-6 flex-col justify-between space-y-7 select-none"
      >
        <div className="space-y-4">
          <p className="text-xs font-semibold text-[#FB923C] tracking-[0.14em] uppercase">
            Multi-Site Construction ERP
          </p>
          <h2
            className="text-4xl xl:text-[42px] font-semibold tracking-[-0.03em] leading-[1.06] text-white drop-shadow-[0_12px_36px_rgba(0,0,0,0.85)]"
            style={{ textWrap: 'balance' }}
          >
            Enter your site
            <br />
            command center.
          </h2>
          <p className="text-sm text-[#D4D4D8] max-w-md leading-relaxed">
            Real-time visibility across every active project, crew roll call, stock ledger, and equipment log—scoped strictly by role.
          </p>
        </div>

        {/* Interactive Role Switcher */}
        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#0B0B10]/92 border border-[#242430] self-start">
          {(['boss', 'pm', 'se'] as RolePreviewKey[]).map((key) => {
            const role = ROLE_PREVIEWS[key];
            const Icon = role.icon;
            const active = rolePreview === key;
            return (
              <button
                key={key}
                type="button"
                data-active={active ? 'true' : 'false'}
                onClick={() => setRolePreview(key)}
                className={`sp-no-hover sp-nav-pill sp-nav-pill-dark relative px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap group ${
                  active ? 'text-white' : 'text-[#A1A1AA]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="login-role-preview-pill"
                    transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                    className="sp-active-pill absolute inset-0 rounded-lg bg-gradient-to-b from-[#251A14] to-[#1A1310] border border-[#F97316]/55 transition-[border-color,box-shadow,filter] duration-150"
                    aria-hidden="true"
                  />
                )}
                <Icon className="relative z-10 w-3.5 h-3.5 text-[#FB923C]" />
                <span className="relative z-10">{role.short}</span>
              </button>
            );
          })}
        </div>

        {/* 3D Floating Role Preview Card */}
        <motion.div
          animate={{ y: [0, -5, 0] }}
          transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut' }}
        >
          <TiltCard3D
            maxTilt={7}
            className="relative rounded-2xl bg-[#0E0E14]/94 border border-[#282834] p-5 shadow-[0_32px_80px_-24px_rgba(0,0,0,0.92)] overflow-hidden"
          >
            {/* Amber steel top edge bar */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-[1.5px] bg-gradient-to-r from-transparent via-[#F97316] to-transparent"
            />
            {/* Architectural L-bracket corner ticks */}
            <span aria-hidden="true" className="pointer-events-none absolute top-2.5 left-2.5 w-3.5 h-3.5 border-t border-l border-[#F97316]/60" />
            <span aria-hidden="true" className="pointer-events-none absolute top-2.5 right-2.5 w-3.5 h-3.5 border-t border-r border-[#F97316]/60" />
            <span aria-hidden="true" className="pointer-events-none absolute bottom-2.5 left-2.5 w-3.5 h-3.5 border-b border-l border-[#F97316]/40" />
            <span aria-hidden="true" className="pointer-events-none absolute bottom-2.5 right-2.5 w-3.5 h-3.5 border-b border-r border-[#F97316]/40" />

            <AnimatePresence mode="wait">
              <motion.div
                key={rolePreview}
                initial={{ opacity: 0, y: 8, rotateX: 4 }}
                animate={{ opacity: 1, y: 0, rotateX: 0 }}
                exit={{ opacity: 0, y: -6, rotateX: -3 }}
                transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
                className="space-y-4"
              >
                <div className="flex items-start justify-between gap-3 border-b border-[#1E1E28] pb-3.5">
                  <div>
                    <p className="text-[10px] font-mono uppercase tracking-[0.14em] text-[#FB923C]">
                      {activePreview.label} View
                    </p>
                    <h3 className="text-base font-semibold text-white mt-0.5">
                      {activePreview.title}
                    </h3>
                    <p className="text-[11px] text-[#71717A]">{activePreview.subtitle}</p>
                  </div>
                  <div className="text-right">
                    <span className="text-[10px] font-mono uppercase text-[#71717A] block">
                      {activePreview.metricLabel}
                    </span>
                    <span className="text-xl font-semibold text-white tabular-nums tracking-tight">
                      {activePreview.metricValue}
                    </span>
                  </div>
                </div>

                {/* Animated ascending mini progress bars */}
                <div className="space-y-1.5">
                  <div className="flex items-end gap-2 h-16 px-1">
                    {activePreview.bars.map((h, idx) => (
                      <div
                        key={idx}
                        className="flex-1 h-full bg-[#181820] rounded-t-sm flex items-end overflow-hidden border border-[#22222D]"
                      >
                        <motion.div
                          initial={{ scaleY: 0 }}
                          animate={{ scaleY: 1 }}
                          transition={{
                            duration: 0.42,
                            delay: idx * 0.045,
                            ease: [0.16, 1, 0.3, 1],
                          }}
                          style={{ height: `${h}%`, transformOrigin: 'bottom' }}
                          className={`w-full rounded-t-sm ${
                            idx === activePreview.bars.length - 1
                              ? 'bg-gradient-to-t from-[#EA580C] via-[#F97316] to-[#FDE68A]'
                              : 'bg-gradient-to-t from-[#9A3412] via-[#EA580C] to-[#FB923C]'
                          }`}
                        />
                      </div>
                    ))}
                  </div>
                  <div className="flex items-center justify-between text-[10px] font-mono text-[#71717A] px-1">
                    <span>{activePreview.metricMeta}</span>
                    <span className="text-[#FB923C]">Live workspace</span>
                  </div>
                </div>

                {/* Compact status module tiles */}
                <div className="grid grid-cols-2 gap-2.5 pt-1">
                  {activePreview.items.map((item) => {
                    const ItemIcon = item.icon;
                    return (
                      <div
                        key={item.label}
                        className="p-2.5 rounded-xl bg-[#14141C] border border-[#22222E] flex items-center justify-between gap-2"
                      >
                        <span className="flex items-center gap-2 text-xs text-[#D4D4D8] truncate">
                          <ItemIcon className="w-3.5 h-3.5 text-[#FB923C] shrink-0" />
                          <span className="truncate">{item.label}</span>
                        </span>
                        <span className="text-[11px] font-mono text-white shrink-0">
                          {item.value}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </motion.div>
            </AnimatePresence>
          </TiltCard3D>
        </motion.div>
      </motion.div>

      {/* ================================================================
          RIGHT: 3D Obsidian Sign-In Console Card
          ================================================================ */}
      <motion.div
        initial={{ opacity: 0, y: 24, rotateY: -6 }}
        animate={{ opacity: 1, y: 0, rotateY: 0 }}
        transition={{ duration: 0.58, delay: 0.06, ease: [0.16, 1, 0.3, 1] }}
        style={{ transformPerspective: 1400 }}
        className="lg:col-span-6 w-full max-w-md mx-auto lg:ml-auto lg:mr-0"
      >
        <div className="relative rounded-2xl bg-[#0E0E14]/94 border border-[#2A2A36] shadow-[0_40px_100px_-24px_rgba(0,0,0,0.95)] overflow-hidden">
          {/* Amber architectural steel top bar */}
          <div
            aria-hidden="true"
            className="h-[2px] w-full bg-gradient-to-r from-transparent via-[#F97316] to-transparent"
          />
          {/* Subtle top warm radial sheen */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-[380px] h-[180px] bg-[radial-gradient(ellipse_at_center,rgba(249,115,22,0.16)_0%,rgba(14,14,20,0)_72%)]"
          />
          {/* Corner L-brackets */}
          <span aria-hidden="true" className="pointer-events-none absolute top-3 left-3 w-3.5 h-3.5 border-t border-l border-[#F97316]/65" />
          <span aria-hidden="true" className="pointer-events-none absolute top-3 right-3 w-3.5 h-3.5 border-t border-r border-[#F97316]/65" />

          <div className="relative z-10 p-6 sm:p-8 flex flex-col justify-between min-h-[520px]">
            {/* Top Bar: Brand + Back/Request */}
            <div className="flex items-center justify-between gap-3 pb-5 border-b border-[#1E1E28]">
              <div className="flex items-center gap-2.5 min-w-0">
                <img
                  src="/assets/logos/sitepoint-circular.png?v=2"
                  alt="SITEPOINT"
                  className="w-7 h-7 object-contain rounded-full shrink-0 shadow-[0_0_16px_rgba(249,115,22,0.28)]"
                />
                <SitepointWordmark3D size="sm" />
              </div>

              {onBackToHome ? (
                <button
                  type="button"
                  onClick={onBackToHome}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#A1A1AA] hover:text-[#FB923C] transition-colors cursor-pointer whitespace-nowrap"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Home</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onSwitchToRegister}
                  className="text-xs font-medium text-[#A1A1AA] hover:text-[#FB923C] transition-colors cursor-pointer whitespace-nowrap"
                >
                  Request Access
                </button>
              )}
            </div>

            {/* Center Form */}
            <div className="my-auto py-7 space-y-5">
              <div>
                <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#FB923C] mb-1.5">
                  Workspace Login
                </p>
                <h1 className="text-2xl sm:text-[26px] font-semibold text-white tracking-tight">
                  Sign in to SITEPOINT
                </h1>
                <p className="text-xs text-[#A1A1AA] mt-1">
                  Access your company workspace and active jobsites.
                </p>
              </div>

              <AnimatePresence mode="wait">
                {notice && !error && (
                  <motion.div
                    key="signin-notice"
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.2 }}
                    className="p-3 rounded-xl bg-[#1A1412] border border-[#F97316]/35 text-[#FDBA74] text-xs flex items-start gap-2.5"
                  >
                    <CheckCircle2 className="w-4 h-4 text-[#F97316] shrink-0 mt-0.5" />
                    <span>{notice}</span>
                  </motion.div>
                )}

                {error && (
                  <motion.div
                    key="signin-error"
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

              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label
                    htmlFor="signin-identifier"
                    className="block text-[11px] font-medium text-[#D4D4D8] mb-1.5"
                  >
                    Email or Login Identifier
                  </label>
                  <div className="relative group/input">
                    <Mail className="w-4 h-4 text-[#52525B] group-focus-within/input:text-[#FB923C] absolute left-3.5 top-1/2 -translate-y-1/2 transition-colors pointer-events-none" />
                    <input
                      id="signin-identifier"
                      type="text"
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      placeholder="name@company.com or handle"
                      aria-label="Email or Login Identifier"
                      autoComplete="username"
                      className="w-full pl-10 pr-3.5 py-2.5 text-sm sm:text-xs rounded-xl border border-[#272734] bg-[#08080C] text-white placeholder:text-[#52525B] focus:outline-none focus:ring-2 focus:ring-[#F97316]/25 focus:border-[#F97316] transition-all"
                      required
                    />
                  </div>
                  <span className="block text-[10px] text-[#71717A] mt-1.5">
                    Business email or assigned handle (e.g. aksh-boss, alex-pm)
                  </span>
                </div>

                <div>
                  <label
                    htmlFor="signin-password"
                    className="block text-[11px] font-medium text-[#D4D4D8] mb-1.5"
                  >
                    Password
                  </label>
                  <div className="relative group/input">
                    <Lock className="w-4 h-4 text-[#52525B] group-focus-within/input:text-[#FB923C] absolute left-3.5 top-1/2 -translate-y-1/2 transition-colors pointer-events-none" />
                    <input
                      id="signin-password"
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      aria-label="Password"
                      autoComplete="current-password"
                      className="w-full pl-10 pr-10 py-2.5 text-sm sm:text-xs rounded-xl border border-[#272734] bg-[#08080C] text-white placeholder:text-[#52525B] focus:outline-none focus:ring-2 focus:ring-[#F97316]/25 focus:border-[#F97316] transition-all"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute inset-y-0 right-0 pr-3 flex items-center text-[#71717A] hover:text-[#FB923C] transition-colors cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-0.5 text-[11px]">
                  {onOpenSuperAdminLogin ? (
                    <button
                      type="button"
                      onClick={onOpenSuperAdminLogin}
                      className="inline-flex items-center gap-1 font-medium text-[#FB923C] hover:text-[#FDBA74] transition-colors cursor-pointer"
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>Platform Admin?</span>
                    </button>
                  ) : (
                    <span />
                  )}
                  <span className="text-[#71717A]">Boss · PM · Site Engineer</span>
                </div>

                <motion.button
                  type="submit"
                  disabled={loading}
                  whileTap={{ scale: 0.985 }}
                  className="group relative overflow-hidden w-full mt-1 inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#F97316] hover:bg-[#EA580C] text-white font-semibold text-sm sm:text-xs shadow-[0_12px_30px_-8px_rgba(249,115,22,0.68)] transition-all disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                >
                  {/* Crisp diagonal light sweep on hover */}
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-0 -left-full w-1/2 bg-gradient-to-r from-transparent via-white/25 to-transparent skew-x-[-20deg] group-hover:translate-x-[360%] transition-transform duration-700 ease-out"
                  />
                  {loading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin text-white" />
                      <span>Verifying Session...</span>
                    </>
                  ) : (
                    <>
                      <LogIn className="w-4 h-4" />
                      <span>Sign In</span>
                      <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
                    </>
                  )}
                </motion.button>
              </form>

              {onOpenDemo && (
                <div className="pt-1 space-y-2.5">
                  <div className="flex items-center gap-3 text-[10px] font-mono uppercase tracking-wider text-[#52525B]">
                    <span className="h-px flex-1 bg-[#20202A]" />
                    <span>Or try instantly</span>
                    <span className="h-px flex-1 bg-[#20202A]" />
                  </div>
                  <button
                    type="button"
                    onClick={onOpenDemo}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#16120F] hover:bg-[#1E1612] border border-[#F97316]/45 hover:border-[#F97316] text-[#FDBA74] hover:text-white text-xs font-semibold transition-colors cursor-pointer"
                  >
                    <Building2 className="w-3.5 h-3.5 text-[#F97316]" />
                    <span>Explore Live Demo (No Login)</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                  <p className="text-center text-[10px] text-[#71717A]">
                    Opens sample workspace instantly — no password needed
                  </p>
                </div>
              )}
            </div>

            {/* Bottom Footer Row */}
            <div className="flex items-center justify-between text-[11px] text-[#71717A] pt-4 border-t border-[#1E1E28]">
              <span>© {new Date().getFullYear()} SITEPOINT</span>
              <button
                type="button"
                onClick={onSwitchToRegister}
                className="text-[#D4D4D8] hover:text-[#FB923C] font-medium transition-colors cursor-pointer"
              >
                Request Company Access
              </button>
            </div>
          </div>
        </div>
      </motion.div>
    </div>
  );
};
