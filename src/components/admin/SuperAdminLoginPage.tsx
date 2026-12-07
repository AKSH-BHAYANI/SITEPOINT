import React, { useState } from 'react';
import {
  ShieldCheck,
  User,
  Lock,
  Eye,
  EyeOff,
  AlertCircle,
  Loader2,
  ArrowLeft,
  ArrowRight,
} from 'lucide-react';
import { AuthSessionState } from '../../types/auth.ts';

interface SuperAdminLoginPageProps {
  onLoginSuccess: (session: AuthSessionState) => void;
  onBackToSitepoint: () => void;
  notice?: string | null;
}

export const SuperAdminLoginPage: React.FC<SuperAdminLoginPageProps> = ({
  onLoginSuccess,
  onBackToSitepoint,
  notice,
}) => {
  const [loginId, setLoginId] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedLoginId = loginId.trim();
    if (!trimmedLoginId || !password) {
      setError('Please enter both your Super Admin Login ID and password.');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/super-admin/login', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          loginId: trimmedLoginId,
          password,
        }),
      });

      const contentType = (res.headers.get('content-type') || '').trim();
      const isJson = contentType.toLowerCase().includes('application/json');
      let jsonParseFailed = false;
      const data: any = isJson
        ? await res.json().catch(() => {
            jsonParseFailed = true;
            return {};
          })
        : {};

      if (!res.ok || !isJson || jsonParseFailed || !data?.authenticated || !data?.isSuperAdmin) {
        if (res.status === 429) {
          setError(data?.error || 'Too many sign-in attempts. Please wait before trying again.');
        } else if (res.status === 401) {
          setError(data?.error || 'Invalid credentials.');
        } else if (res.status === 503) {
          setError(
            data?.error ||
              'Super Admin authentication is not configured or unavailable on the server (HTTP 503).'
          );
        } else if (res.status === 403) {
          setError(data?.error || 'Sign-in request was blocked by server security policy (HTTP 403).');
        } else if (res.redirected) {
          setError(
            `Authentication request was unexpectedly redirected (HTTP ${res.status}). Check Cloudflare redirect rules or access policies for /api/super-admin/login.`
          );
        } else if (!isJson) {
          const mediaType = contentType ? contentType.split(';')[0].trim() : 'non-JSON';
          setError(
            `Authentication endpoint returned ${mediaType} (HTTP ${res.status}) instead of JSON. This indicates /api/super-admin/login did not reach the backend Pages Function and fell back to the static app shell. Verify functions/ is deployed and /api/* is routed to Functions.`
          );
        } else if (jsonParseFailed) {
          setError(
            `Authentication service returned invalid JSON (HTTP ${res.status}). Check your server deployment logs.`
          );
        } else if (res.ok) {
          setError(
            data?.error ||
              'Authentication service returned an unexpected HTTP 200 payload without a valid Super Admin session.'
          );
        } else {
          setError(
            data?.error ||
              `Authentication service error (HTTP ${res.status}). Check your server deployment logs.`
          );
        }
        return;
      }

      // Clear password from React state immediately after authentication
      setPassword('');

      onLoginSuccess({
        authenticated: true,
        isSuperAdmin: true,
        authMethod: 'super_admin_cookie',
        sessionExpiresAt: typeof data.expiresAt === 'string' ? data.expiresAt : undefined,
        companyAccessBlocked: false,
        user: data.user,
        membership: null,
      });
    } catch {
      setError('Unable to reach the authentication service. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col font-sans text-[#0F172A]">
      <header className="bg-white border-b border-[#E2E8F0] h-16 px-4 sm:px-6 flex items-center justify-between">
        <div className="flex items-center space-x-2.5">
          <img
            src="/assets/logos/sitepoint-circular.png"
            alt="SITEPOINT"
            className="w-8 h-8 object-contain rounded-full shrink-0"
          />
          <img
            src="/assets/logos/sitepoint-horizontal.png"
            alt="SITEPOINT"
            className="h-6 w-auto max-w-[130px] object-contain shrink-0"
          />
          <span className="text-[#E2E8F0]">|</span>
          <span className="inline-flex items-center space-x-1.5 text-xs font-bold text-[#0F172A]">
            <ShieldCheck className="w-4 h-4 text-[#475569]" />
            <span>Platform Administration</span>
          </span>
        </div>

        <button
          type="button"
          onClick={onBackToSitepoint}
          className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-[#F8FAFC] hover:bg-[#EFF6FF] border border-[#E2E8F0] text-[#0F172A] text-xs font-semibold transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to SITEPOINT</span>
        </button>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-10">
        <div className="w-full max-w-md bg-white border border-[#E2E8F0] rounded-lg p-6 sm:p-8 shadow-xs space-y-6">
          <div className="text-center space-y-2">
            <div className="w-12 h-12 rounded-lg bg-[#EFF6FF] border border-[#BFDBFE] flex items-center justify-center mx-auto text-[#0F172A]">
              <ShieldCheck className="w-6 h-6 text-[#475569]" />
            </div>
            <h1 className="text-lg font-extrabold text-[#0F172A] tracking-tight">
              Super Admin Sign In
            </h1>
            <p className="text-xs text-[#475569] leading-relaxed">
              Restricted platform governance console. Authenticate with your dedicated Super Admin Login ID and password.
            </p>
          </div>

          {notice && !error && (
            <div className="p-3 rounded-lg bg-[#EFF6FF] border border-[#BFDBFE] text-[#0F172A] text-xs leading-relaxed">
              {notice}
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-xs flex items-start space-x-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4" autoComplete="on">
            <div>
              <label
                htmlFor="super-admin-login-id"
                className="block text-xs font-semibold text-[#0F172A] mb-1.5"
              >
                Super Admin Login ID
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#475569]">
                  <User className="w-4 h-4" />
                </div>
                <input
                  id="super-admin-login-id"
                  name="username"
                  type="text"
                  autoComplete="username"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  value={loginId}
                  onChange={(e) => setLoginId(e.target.value)}
                  disabled={loading}
                  required
                  placeholder="Enter your Super Admin Login ID"
                  className="w-full pl-9 pr-3 py-2.5 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] text-xs text-[#0F172A] placeholder-[#475569]/70 focus:outline-none focus:bg-white focus:border-[#475569] transition-colors"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="super-admin-password"
                className="block text-xs font-semibold text-[#0F172A] mb-1.5"
              >
                Password
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#475569]">
                  <Lock className="w-4 h-4" />
                </div>
                <input
                  id="super-admin-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={loading}
                  required
                  placeholder="Enter your password"
                  className="w-full pl-9 pr-10 py-2.5 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] text-xs text-[#0F172A] placeholder-[#475569]/70 focus:outline-none focus:bg-white focus:border-[#475569] transition-colors"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute inset-y-0 right-0 pr-3 flex items-center text-[#475569] hover:text-[#0F172A] cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full inline-flex items-center justify-center space-x-2 px-4 py-2.5 rounded-lg bg-[#0F172A] hover:bg-[#1E293B] text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-60"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Verifying Credentials...</span>
                </>
              ) : (
                <>
                  <span>Sign In to Super Admin Console</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>

          <div className="pt-4 border-t border-[#E2E8F0] text-[11px] text-[#475569] space-y-1">
            <p className="font-semibold text-[#0F172A]">Security Isolation</p>
            <p className="leading-relaxed">
              This portal is strictly isolated from company Boss, Project Manager, and Site Engineer accounts. Sessions use signed HttpOnly cookies and expire automatically.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
};
