import React, { useState } from 'react';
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
    <div className="bg-[#1B1918] rounded-2xl shadow-[0_20px_50px_rgba(17,24,39,0.12)] max-w-4xl mx-auto w-full overflow-hidden grid grid-cols-1 md:grid-cols-12 border border-[#2C2826]">
      {/* Left: Dark Showcase Panel (Payoneer-inspired split visual) */}
      <div className="hidden md:flex md:col-span-6 relative bg-[#1B1918] text-white p-8 pb-0 flex-col justify-between overflow-hidden select-none">
        {/* Subtle concentric ring backdrop */}
        <div
          className="absolute left-1/2 top-[34%] -translate-x-1/2 -translate-y-1/2 w-56 h-56 rounded-full border border-white/[0.06] pointer-events-none"
          aria-hidden="true"
        />
        <div
          className="absolute left-1/2 top-[34%] -translate-x-1/2 -translate-y-1/2 w-80 h-80 rounded-full border border-white/[0.04] pointer-events-none"
          aria-hidden="true"
        />

        {/* Top subtle tagline */}
        <p className="relative z-10 text-[11px] text-[#A8A29E] text-center tracking-wide">
          Construction operations made simple — field &amp; office in sync.
        </p>

        {/* Center two-line headline */}
        <div className="relative z-10 text-center my-6">
          <h2 className="text-3xl lg:text-[34px] font-semibold tracking-tight leading-[1.12] text-white">
            Run every
            <br />
            jobsite
          </h2>
        </div>

        {/* Bottom angled mobile/field preview card */}
        <div className="relative z-10 mx-auto w-[230px] translate-y-2 -rotate-6 rounded-t-[28px] border-[5px] border-[#2E2A27] bg-[#111827] shadow-2xl overflow-hidden">
          {/* Dynamic Island */}
          <div className="mx-auto mt-2 w-16 h-3.5 rounded-full bg-black" />

          {/* Mini White Field Card inside phone */}
          <div className="m-2.5 rounded-xl bg-white p-3 text-[#111827]">
            <div className="flex items-center justify-between text-[9px] text-[#6B7280] mb-1">
              <span>Active Portfolio</span>
              <Building2 className="w-3 h-3 text-[#4F46E5]" />
            </div>
            <div className="text-lg font-semibold tabular-nums text-[#111827] leading-tight">
              94.2%
            </div>
            {/* Mini bar chart */}
            <div className="mt-2.5 flex items-end justify-between gap-1.5 h-12 pt-1 border-b border-[#F1F3F5]">
              {[42, 68, 55, 84, 72, 94].map((h, i) => (
                <div key={i} className="flex-1 bg-[#F3F4F6] rounded-t h-full flex items-end overflow-hidden">
                  <div
                    className={`w-full rounded-t ${i === 5 ? 'bg-[#4F46E5]' : 'bg-[#6366F1]/80'}`}
                    style={{ height: `${h}%` }}
                  />
                </div>
              ))}
            </div>
            <div className="flex items-center justify-between text-[8px] text-[#9CA3AF] mt-1">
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
            <div className="flex items-center justify-between text-[#D1D5DB]">
              <span className="flex items-center gap-1.5">
                <CheckSquare className="w-3 h-3 text-[#10B981]" />
                <span>Site Tasks</span>
              </span>
              <span className="font-semibold tabular-nums text-white">Live</span>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <div className="rounded-lg bg-white/[0.06] border border-white/[0.08] p-2">
                <span className="block text-[8px] text-[#9CA3AF]">Attendance</span>
                <span className="block text-xs font-semibold text-white tabular-nums mt-0.5">Synced</span>
              </div>
              <div className="rounded-lg bg-white/[0.06] border border-white/[0.08] p-2">
                <span className="block text-[8px] text-[#9CA3AF]">Materials</span>
                <span className="block text-xs font-semibold text-white tabular-nums mt-0.5">Verified</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Right: Crisp White Sign In Panel */}
      <div className="md:col-span-6 bg-white md:rounded-l-2xl p-6 sm:p-8 lg:p-10 flex flex-col justify-between text-[#111827] min-h-[500px]">
        {/* Top Bar: Brand + Request Access */}
        <div className="flex items-center justify-between gap-2">
          <img
            src="/assets/logos/sitepoint-horizontal.png"
            alt="SITEPOINT"
            className="h-6 w-auto max-w-[135px] object-contain"
          />
          <button
            type="button"
            onClick={onSwitchToRegister}
            className="inline-flex items-center space-x-1 text-xs font-medium text-[#4B5563] hover:text-[#111827] transition-colors cursor-pointer"
          >
            <span>Request Access</span>
          </button>
        </div>

        {/* Center Form */}
        <div className="my-auto py-6 max-w-xs w-full mx-auto">
          <h1 className="text-2xl font-semibold text-[#111827] tracking-tight mb-6">
            Sign In
          </h1>

          {notice && !error && (
            <div className="mb-4 p-3 rounded-xl bg-[#EEF2FF] border border-[#C7D2FE] text-[#3730A3] text-xs flex items-start space-x-2">
              <CheckCircle2 className="w-4 h-4 text-[#4F46E5] shrink-0 mt-0.5" />
              <span>{notice}</span>
            </div>
          )}

          {error && (
            <div className="mb-4 p-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[#DC2626] text-xs flex items-start space-x-2">
              <AlertCircle className="w-4 h-4 text-[#DC2626] shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div>
              <div className="relative">
                <input
                  type="text"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="Email or Login Identifier"
                  aria-label="Email or Login Identifier"
                  autoComplete="username"
                  className="w-full px-4 py-2.5 text-xs rounded-full border border-[#E5E7EB] bg-white text-[#111827] placeholder:text-[#9CA3AF] focus:outline-none focus:ring-2 focus:ring-[#4F46E5]/15 focus:border-[#4F46E5] transition-colors"
                  required
                />
              </div>
              <span className="block text-[10px] text-[#9CA3AF] mt-1 px-2">
                Business email or handle (e.g. aksh-boss, alex-pm)
              </span>
            </div>

            <div>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Password"
                  aria-label="Password"
                  autoComplete="current-password"
                  className="w-full pl-4 pr-10 py-2.5 text-xs rounded-full border border-[#E5E7EB] bg-white text-[#111827] placeholder:text-[#9CA3AF] focus:outline-none focus:ring-2 focus:ring-[#4F46E5]/15 focus:border-[#4F46E5] transition-colors"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-[#9CA3AF] hover:text-[#111827] cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between px-1 pt-0.5">
              {onOpenSuperAdminLogin ? (
                <button
                  type="button"
                  onClick={onOpenSuperAdminLogin}
                  className="text-[11px] font-medium text-[#4F46E5] hover:text-[#4338CA] hover:underline cursor-pointer"
                >
                  Platform Admin?
                </button>
              ) : (
                <span />
              )}
              <span className="text-[11px] text-[#9CA3AF]">Boss · PM · Site Engineer</span>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full mt-2 inline-flex items-center justify-center space-x-2 px-5 py-2.5 rounded-full bg-gradient-to-r from-[#4F46E5] to-[#6366F1] hover:from-[#4338CA] hover:to-[#4F46E5] text-white font-medium text-xs shadow-sm transition-all disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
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
        <div className="flex items-center justify-between text-[11px] text-[#9CA3AF] pt-4 border-t border-[#F3F4F6]">
          <span>© {new Date().getFullYear()} SITEPOINT</span>
          <button
            type="button"
            onClick={onSwitchToRegister}
            className="hover:text-[#111827] transition-colors cursor-pointer"
          >
            Request Company Access
          </button>
        </div>
      </div>
    </div>
  );
};
