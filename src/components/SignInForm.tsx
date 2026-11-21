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
    <div className="bg-white border border-[#D5E5E5] rounded-2xl p-6 sm:p-8 shadow-xs max-w-md mx-auto w-full text-[#2C3636]">
      <div className="flex flex-col items-center text-center mb-6">
        <div className="relative mb-3 group">
          <img
            src="/assets/logos/sitepoint-circular.png"
            alt="SITEPOINT Logo"
            className="w-20 h-20 sm:w-22 sm:h-22 object-contain rounded-full shadow-md border-2 border-white transition-transform duration-200 group-hover:scale-105"
          />
        </div>
        <div className="mb-2">
          <img
            src="/assets/logos/sitepoint-horizontal.png"
            alt="SITEPOINT"
            className="h-8 w-auto max-w-[180px] object-contain mx-auto"
          />
        </div>
        <h2 className="text-sm font-bold text-[#2C3636] tracking-tight">Company Workspace Sign In</h2>
        <p className="text-xs text-[#5D6B6B] mt-1 max-w-xs">
          For Company Bosses, Project Managers, and Site Engineers.
        </p>
      </div>

      {notice && !error && (
        <div className="mb-5 p-3 rounded-xl bg-[#E8F4F4] border border-[#B0D7D8] text-[#5D6B6B] text-xs flex items-start space-x-2">
          <CheckCircle2 className="w-4 h-4 text-[#5D6B6B] shrink-0 mt-0.5" />
          <span>{notice}</span>
        </div>
      )}

      {error && (
        <div className="mb-5 p-3 rounded-xl bg-[#FCF1F1] border border-[#F7CBCA] text-[#C84B31] text-xs flex items-start space-x-2">
          <AlertCircle className="w-4 h-4 text-[#E07A5F] shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-xs font-semibold text-[#2C3636] mb-1.5">
            Login Identifier
          </label>
          <div className="relative">
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#5D6B6B]">
              <Mail className="w-4 h-4" />
            </div>
            <input
              type="text"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder="e.g. aksh-boss or alex-pm"
              autoComplete="username"
              className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-[#D5E5E5] bg-[#F1F7F7] text-[#2C3636] placeholder:text-[#5D6B6B]/60 focus:outline-none focus:ring-1 focus:ring-[#B0D7D8] focus:border-[#B0D7D8] transition-colors font-mono"
              required
            />
          </div>
          <span className="block text-[11px] text-[#5D6B6B] mt-1">
            Business email, short identifier (e.g. aksh-boss), or legacy handle.
          </span>
        </div>

        <div>
          <label className="block text-xs font-semibold text-[#2C3636] mb-1.5">
            Password
          </label>
          <div className="relative">
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#5D6B6B]">
              <Lock className="w-4 h-4" />
            </div>
            <input
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••••••"
              autoComplete="current-password"
              className="w-full pl-9 pr-10 py-2 text-xs rounded-xl border border-[#D5E5E5] bg-[#F1F7F7] text-[#2C3636] placeholder:text-[#5D6B6B]/60 focus:outline-none focus:ring-1 focus:ring-[#B0D7D8] focus:border-[#B0D7D8] transition-colors"
              required
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="absolute inset-y-0 right-0 pr-3 flex items-center text-[#5D6B6B] hover:text-[#2C3636] cursor-pointer"
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full mt-2 inline-flex items-center justify-center space-x-2 px-4 py-2.5 rounded-xl bg-[#5D6B6B] hover:bg-[#4D5A5A] active:bg-[#3D4747] text-white font-bold text-xs shadow-xs transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
        >
          {loading ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin text-[#B0D7D8]" />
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

      <div className="mt-6 pt-5 border-t border-[#D5E5E5] text-center space-y-3">
        <p className="text-xs text-[#5D6B6B]">
          Need to onboard a new construction company?{' '}
          <button
            type="button"
            onClick={onSwitchToRegister}
            className="font-semibold text-[#2C3636] hover:text-[#5D6B6B] hover:underline inline-block cursor-pointer"
          >
            Request Company Access
          </button>
        </p>

        {onOpenSuperAdminLogin && (
          <div className="pt-2 border-t border-[#F1F7F7]">
            <button
              type="button"
              onClick={onOpenSuperAdminLogin}
              className="inline-flex items-center space-x-1.5 text-xs font-semibold text-[#5D6B6B] hover:text-[#2C3636] transition-colors cursor-pointer"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Platform Super Admin? Sign in at /super-admin</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
