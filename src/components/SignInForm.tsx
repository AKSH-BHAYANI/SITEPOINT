import React, { useState } from 'react';
import { Lock, Mail, ArrowRight, AlertCircle, Loader2, CheckCircle2, Eye, EyeOff, ShieldCheck } from 'lucide-react';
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
    <div className="bg-white border border-[#EAECEF] rounded-xl shadow-[0_1px_3px_rgba(16,24,40,0.04)] max-w-4xl mx-auto w-full overflow-hidden grid grid-cols-1 md:grid-cols-12 text-[#111827]">
      {/* Left: Clean Sign In Form */}
      <div className="md:col-span-7 p-6 sm:p-8 lg:p-10">
        <div className="mb-6">
          <div className="flex items-center space-x-2.5 mb-4">
            <img
              src="/assets/logos/sitepoint-horizontal.png"
              alt="SITEPOINT"
              className="h-7 w-auto max-w-[160px] object-contain"
            />
          </div>
          <h2 className="text-lg font-semibold text-[#111827] tracking-tight">Sign in to your workspace</h2>
          <p className="text-xs text-[#6B7280] mt-1">
            For Company Bosses, Project Managers, and Site Engineers.
          </p>
        </div>

        {notice && !error && (
          <div className="mb-5 p-3 rounded-lg bg-[#EEF2FF] border border-[#C7D2FE] text-[#3730A3] text-xs flex items-start space-x-2">
            <CheckCircle2 className="w-4 h-4 text-[#4F46E5] shrink-0 mt-0.5" />
            <span>{notice}</span>
          </div>
        )}

        {error && (
          <div className="mb-5 p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-[#DC2626] text-xs flex items-start space-x-2">
            <AlertCircle className="w-4 h-4 text-[#DC2626] shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#374151] mb-1.5">
              Login Identifier
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#9CA3AF]">
                <Mail className="w-4 h-4" />
              </div>
              <input
                type="text"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="e.g. aksh-boss or alex-pm"
                autoComplete="username"
                className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-[#E5E7EB] bg-white text-[#111827] placeholder:text-[#9CA3AF] focus:outline-none focus:ring-1 focus:ring-[#4F46E5] focus:border-[#4F46E5] transition-colors font-mono"
                required
              />
            </div>
            <span className="block text-[11px] text-[#6B7280] mt-1">
              Business email, short identifier (e.g. aksh-boss), or legacy handle.
            </span>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#374151] mb-1.5">
              Password
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#9CA3AF]">
                <Lock className="w-4 h-4" />
              </div>
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
                autoComplete="current-password"
                className="w-full pl-9 pr-10 py-2 text-xs rounded-lg border border-[#E5E7EB] bg-white text-[#111827] placeholder:text-[#9CA3AF] focus:outline-none focus:ring-1 focus:ring-[#4F46E5] focus:border-[#4F46E5] transition-colors"
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute inset-y-0 right-0 pr-3 flex items-center text-[#6B7280] hover:text-[#111827] cursor-pointer"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full mt-2 inline-flex items-center justify-center space-x-2 px-4 py-2.5 rounded-lg bg-[#4F46E5] hover:bg-[#4338CA] text-white font-medium text-xs transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
          >
            {loading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin text-white" />
                <span>Verifying Session...</span>
              </>
            ) : (
              <>
                <span>Sign In</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </form>

        <div className="mt-6 pt-5 border-t border-[#F1F3F5] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
          <button
            type="button"
            onClick={onSwitchToRegister}
            className="font-medium text-[#4F46E5] hover:text-[#4338CA] hover:underline cursor-pointer text-left"
          >
            Request Company Access
          </button>

          {onOpenSuperAdminLogin && (
            <button
              type="button"
              onClick={onOpenSuperAdminLogin}
              className="inline-flex items-center space-x-1.5 text-xs font-medium text-[#6B7280] hover:text-[#111827] transition-colors cursor-pointer"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Platform Admin (/super-admin)</span>
            </button>
          )}
        </div>
      </div>

      {/* Right: Subtle Enterprise Operations Summary */}
      <div className="hidden md:flex md:col-span-5 bg-[#F9FAFB] border-l border-[#EAECEF] p-8 flex-col justify-between">
        <div>
          <div className="w-10 h-10 rounded-lg bg-[#EEF2FF] border border-[#E0E7FF] flex items-center justify-center mb-5">
            <img
              src="/assets/logos/sitepoint-circular.png"
              alt="SITEPOINT"
              className="w-6 h-6 object-contain"
            />
          </div>
          <h3 className="text-sm font-semibold text-[#111827] mb-2">
            Construction ERP &amp; Field Control
          </h3>
          <p className="text-xs text-[#6B7280] leading-relaxed">
            Unified workspace for multi-site task tracking, verified material logistics, daily field reports, and workforce attendance.
          </p>
        </div>

        <div className="space-y-3 pt-6 border-t border-[#EAECEF]">
          <div className="flex items-start space-x-2.5 text-xs">
            <span className="w-1.5 h-1.5 rounded-full bg-[#4F46E5] mt-1.5 shrink-0" />
            <span className="text-[#4B5563]">Role-scoped access for Boss, Project Managers, and Site Engineers.</span>
          </div>
          <div className="flex items-start space-x-2.5 text-xs">
            <span className="w-1.5 h-1.5 rounded-full bg-[#10B981] mt-1.5 shrink-0" />
            <span className="text-[#4B5563]">Private R2 photo evidence and immutable audit trails.</span>
          </div>
        </div>
      </div>
    </div>
  );
};
