import React, { useState } from 'react';
import { SitepointWordmark3D } from './SitepointWordmark3D.tsx';
import { Lock, Mail, ArrowRight, AlertCircle, Loader2, CheckCircle2, Eye, EyeOff, ShieldCheck, LogIn, Building2, CheckSquare } from 'lucide-react';
import { getSupabaseClient, isSupabaseConfigured, ensureSupabaseConfigured } from '../lib/supabase.ts';

interface SignInFormProps {
  onSuccess: (accessToken: string) => Promise<void>;
  onSwitchToRegister: () => void;
  onOpenSuperAdminLogin?: () => void;
  notice?: string | null;
}

export const SignInForm: React.FC<SignInFormProps> = ({
  onSuccess,
  onSwitchToRegister,
  onOpenSuperAdminLogin,
  notice,
}) => {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
    <div className="bg-[#0F0F14] rounded-2xl shadow-[0_28px_80px_-24px_rgba(0,0,0,0.85)] max-w-4xl mx-auto w-full overflow-hidden grid grid-cols-1 md:grid-cols-12 border border-[#232329]">
      {/* Left: Obsidian Showcase Panel */}
      <div className="hidden md:flex md:col-span-6 relative bg-[#0B0B0F] text-white p-8 pb-0 flex-col justify-between overflow-hidden select-none border-r border-[#1F1F25]">
        {/* Subtle warm amber radial glow behind preview */}
        <div
          className="pointer-events-none absolute left-1/2 bottom-0 -translate-x-1/2 w-[380px] h-[220px] rounded-full opacity-35 blur-3xl"
          style={{
            background: 'radial-gradient(circle, rgba(249,115,22,0.55) 0%, rgba(234,88,12,0.12) 52%, transparent 75%)',
          }}
          aria-hidden="true"
        />
        {/* Subtle concentric ring backdrop */}
        <div
          className="absolute left-1/2 top-[34%] -translate-x-1/2 -translate-y-1/2 w-56 h-56 rounded-full border border-white/[0.05] pointer-events-none"
          aria-hidden="true"
        />
        <div
          className="absolute left-1/2 top-[34%] -translate-x-1/2 -translate-y-1/2 w-80 h-80 rounded-full border border-white/[0.03] pointer-events-none"
          aria-hidden="true"
        />

        {/* Top subtle tagline */}
        <p className="relative z-10 text-[11px] text-[#A1A1AA] text-center tracking-wide">
          Field &amp; office operations unified in real time.
        </p>

        {/* Center two-line headline */}
        <div className="relative z-10 text-center my-6">
          <h2 className="text-3xl lg:text-[34px] font-semibold tracking-tight leading-[1.12] text-[#F4F4F5] [text-wrap:balance]">
            Control every
            <br />
            construction site
          </h2>
        </div>

        {/* Bottom angled mobile/field preview card */}
        <div className="relative z-10 mx-auto w-[232px] translate-y-2 -rotate-4 rounded-t-[28px] border-[4px] border-[#27272E] bg-[#111116] shadow-2xl overflow-hidden">
          {/* Dynamic Island */}
          <div className="mx-auto mt-2 w-16 h-3 rounded-full bg-black" />

          {/* Mini Obsidian Field Card inside phone */}
          <div className="m-2.5 rounded-xl bg-[#18181F] border border-[#2A2A32] p-3 text-[#F4F4F5]">
            <div className="flex items-center justify-between text-[9px] text-[#A1A1AA] mb-1">
              <span>Active Portfolio</span>
              <Building2 className="w-3 h-3 text-[#F97316]" />
            </div>
            <div className="text-lg font-semibold tabular-nums text-white leading-tight">
              94.2%
            </div>
            {/* Mini amber bar chart */}
            <div className="mt-2.5 flex items-end justify-between gap-1.5 h-12 pt-1 border-b border-white/[0.08]">
              {[42, 68, 55, 84, 72, 94].map((h, i) => (
                <div key={i} className="flex-1 bg-white/[0.06] rounded-t h-full flex items-end overflow-hidden">
                  <div
                    className={`w-full rounded-t ${
                      i === 5
                        ? 'bg-gradient-to-t from-[#EA580C] to-[#FB923C]'
                        : 'bg-[#F97316]/75'
                    }`}
                    style={{ height: `${h}%` }}
                  />
                </div>
              ))}
            </div>
            <div className="flex items-center justify-between text-[8px] text-[#71717A] mt-1">
              <span>Mon</span>
              <span>Tue</span>
              <span>Wed</span>
              <span>Thu</span>
              <span>Fri</span>
              <span>Sat</span>
            </div>
          </div>

          {/* Mini Dark Footer Modules inside phone */}
          <div className="px-3 pb-4 pt-1 space-y-2 text-[10px]">
            <div className="flex items-center justify-between text-[#D4D4D8]">
              <span className="flex items-center gap-1.5">
                <CheckSquare className="w-3 h-3 text-[#10B981]" />
                <span>Site Tasks</span>
              </span>
              <span className="font-semibold tabular-nums text-[#F4F4F5]">Active</span>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <div className="rounded-lg bg-white/[0.04] border border-white/[0.07] p-2">
                <span className="block text-[8px] text-[#A1A1AA]">Attendance</span>
                <span className="block text-xs font-semibold text-white tabular-nums mt-0.5">Synced</span>
              </div>
              <div className="rounded-lg bg-white/[0.04] border border-white/[0.07] p-2">
                <span className="block text-[8px] text-[#A1A1AA]">Materials</span>
                <span className="block text-xs font-semibold text-white tabular-nums mt-0.5">Verified</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Right: Obsidian Form Panel */}
      <div className="md:col-span-6 bg-[#111115] p-6 sm:p-8 lg:p-10 flex flex-col justify-between text-[#F4F4F5] min-h-[520px]">
        {/* Top Bar: Brand + Request Access */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <img
              src="/assets/logos/sitepoint-circular.png"
              alt="SITEPOINT"
              className="w-7 h-7 object-contain rounded-full shrink-0"
            />
            <SitepointWordmark3D size="sm" />
          </div>
          <button
            type="button"
            onClick={onSwitchToRegister}
            className="inline-flex items-center text-xs font-medium text-[#A1A1AA] hover:text-white transition-colors cursor-pointer whitespace-nowrap"
          >
            Request Access
          </button>
        </div>

        {/* Center Form */}
        <div className="my-auto py-8 max-w-xs w-full mx-auto">
          <h1 className="text-2xl font-semibold text-white tracking-tight mb-1.5">
            Sign in
          </h1>
          <p className="text-xs text-[#A1A1AA] mb-6">
            Access your company workspace and active jobsites.
          </p>

          {notice && !error && (
            <div className="mb-4 p-3 rounded-lg bg-[#1A1412] border border-[#F97316]/30 text-[#FDBA74] text-xs flex items-start space-x-2">
              <CheckCircle2 className="w-4 h-4 text-[#F97316] shrink-0 mt-0.5" />
              <span>{notice}</span>
            </div>
          )}

          {error && (
            <div className="mb-4 p-3 rounded-lg bg-[#1C1113] border border-[#7F1D1D]/60 text-[#FCA5A5] text-xs flex items-start space-x-2">
              <AlertCircle className="w-4 h-4 text-[#F87171] shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div>
              <label className="block text-[11px] font-medium text-[#A1A1AA] mb-1.5">
                Email or Login Identifier
              </label>
              <input
                type="text"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="name@company.com or handle"
                aria-label="Email or Login Identifier"
                autoComplete="username"
                className="w-full px-3.5 py-2.5 text-xs rounded-lg border border-[#27272E] bg-[#0B0B0F] text-white placeholder:text-[#52525B] focus:outline-none focus:ring-2 focus:ring-[#F97316]/25 focus:border-[#F97316] transition-colors"
                required
              />
              <span className="block text-[10px] text-[#71717A] mt-1.5">
                Business email or assigned handle (e.g. aksh-boss, alex-pm)
              </span>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-[#A1A1AA] mb-1.5">
                Password
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  aria-label="Password"
                  autoComplete="current-password"
                  className="w-full pl-3.5 pr-10 py-2.5 text-xs rounded-lg border border-[#27272E] bg-[#0B0B0F] text-white placeholder:text-[#52525B] focus:outline-none focus:ring-2 focus:ring-[#F97316]/25 focus:border-[#F97316] transition-colors"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute inset-y-0 right-0 pr-3 flex items-center text-[#71717A] hover:text-white cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between pt-0.5">
              {onOpenSuperAdminLogin ? (
                <button
                  type="button"
                  onClick={onOpenSuperAdminLogin}
                  className="text-[11px] font-medium text-[#FB923C] hover:text-[#FDBA74] transition-colors cursor-pointer"
                >
                  Platform Admin?
                </button>
              ) : (
                <span />
              )}
              <span className="text-[11px] text-[#71717A]">Boss · PM · Site Engineer</span>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full mt-2 inline-flex items-center justify-center space-x-2 px-5 py-2.5 rounded-lg bg-[#F97316] hover:bg-[#EA580C] text-white font-semibold text-xs shadow-[0_8px_24px_-8px_rgba(249,115,22,0.55)] transition-all active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-white" />
                  <span>Verifying Session...</span>
                </>
              ) : (
                <>
                  <LogIn className="w-3.5 h-3.5" />
                  <span>Sign In</span>
                </>
              )}
            </button>
          </form>
        </div>

        {/* Bottom Footer Row */}
        <div className="flex items-center justify-between text-[11px] text-[#71717A] pt-4 border-t border-[#1F1F25]">
          <span>© {new Date().getFullYear()} SITEPOINT</span>
          <button
            type="button"
            onClick={onSwitchToRegister}
            className="hover:text-white transition-colors cursor-pointer"
          >
            Request Company Access
          </button>
        </div>
      </div>
    </div>
  );
};
