import React, { useState, useMemo } from 'react';
import { Building2, User, Lock, KeyRound, AlertCircle, Loader2, Info } from 'lucide-react';
import { RegisterBossRequest, RegisterBossResponse } from '../types/auth.ts';

interface RegisterBossFormProps {
  onSuccess: (data: RegisterBossResponse, plaintextPassword: string) => void;
  onSwitchToSignIn: () => void;
}

function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function prefixify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9._-]+/g, '')
    .replace(/^[-_.]+|[-_.]+$/g, '');
}

export const RegisterBossForm: React.FC<RegisterBossFormProps> = ({
  onSuccess,
  onSwitchToSignIn,
}) => {
  const [companyName, setCompanyName] = useState('');
  const [companySlug, setCompanySlug] = useState('');
  const [isSlugManuallyEdited, setIsSlugManuallyEdited] = useState(false);

  const [fullName, setFullName] = useState('');
  const [identifierPrefix, setIdentifierPrefix] = useState('');
  const [isPrefixManuallyEdited, setIsPrefixManuallyEdited] = useState(false);

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Derived slug and prefix
  const effectiveSlug = useMemo(() => {
    return isSlugManuallyEdited ? slugify(companySlug) : slugify(companyName);
  }, [companyName, companySlug, isSlugManuallyEdited]);

  const effectivePrefix = useMemo(() => {
    return isPrefixManuallyEdited ? prefixify(identifierPrefix) : prefixify(fullName);
  }, [fullName, identifierPrefix, isPrefixManuallyEdited]);

  // Live preview of synthetic login identifier
  const syntheticIdentifierPreview = useMemo(() => {
    const p = effectivePrefix || 'boss';
    const s = effectiveSlug || 'company';
    return `${p}-boss@${s}.sitepoint.internal`.toLowerCase();
  }, [effectivePrefix, effectiveSlug]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (companyName.trim().length < 2) {
      setError('Company name must be at least 2 characters.');
      return;
    }

    if (fullName.trim().length < 2) {
      setError('Boss full name must be at least 2 characters.');
      return;
    }

    if (password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }

    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    const payload: RegisterBossRequest = {
      companyName: companyName.trim(),
      companySlug: effectiveSlug,
      fullName: fullName.trim(),
      identifierPrefix: effectivePrefix,
      password,
    };

    setLoading(true);
    try {
      const response = await fetch('/api/auth/register-boss', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Failed to complete Boss registration.');
      }

      onSuccess(data as RegisterBossResponse, password);
    } catch (err: any) {
      setError(err?.message || 'Network error during registration.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 shadow-xs max-w-lg mx-auto w-full">
      <div className="mb-6">
        <div className="inline-flex items-center space-x-1.5 px-2.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-amber-800 text-[11px] font-semibold mb-2">
          <span>Phase 2C — Boss & Organization Provisioning</span>
        </div>
        <h2 className="text-xl font-extrabold text-slate-900 tracking-tight">Register Construction Company</h2>
        <p className="text-xs text-slate-500 mt-1">
          Sets up your company workspace and assigns the initial Boss role with a cryptographically verified master recovery key.
        </p>
      </div>

      {error && (
        <div className="mb-5 p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs flex items-start space-x-2">
          <AlertCircle className="w-4 h-4 text-red-500 flex-shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Company Details */}
        <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-3">
          <h3 className="text-xs font-bold text-slate-800 flex items-center space-x-1.5">
            <Building2 className="w-3.5 h-3.5 text-slate-600" />
            <span>Company Organization</span>
          </h3>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Company Legal / Operating Name
            </label>
            <input
              type="text"
              value={companyName}
              onChange={(e) => {
                setCompanyName(e.target.value);
                if (!isSlugManuallyEdited) {
                  setCompanySlug(slugify(e.target.value));
                }
              }}
              placeholder="e.g. Apex Civil Contractors Ltd"
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 bg-white"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Organization Slug (Identifier Domain)
            </label>
            <input
              type="text"
              value={isSlugManuallyEdited ? companySlug : effectiveSlug}
              onChange={(e) => {
                setIsSlugManuallyEdited(true);
                setCompanySlug(slugify(e.target.value));
              }}
              placeholder="e.g. apex-civil"
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 bg-white font-mono"
              required
            />
            <span className="block text-[11px] text-slate-400 mt-1">
              Used in multi-tenant scoping and company login identifiers.
            </span>
          </div>
        </div>

        {/* Boss Profile Details */}
        <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-3">
          <h3 className="text-xs font-bold text-slate-800 flex items-center space-x-1.5">
            <User className="w-3.5 h-3.5 text-slate-600" />
            <span>Boss Profile & Login Identity</span>
          </h3>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Boss Full Name
            </label>
            <input
              type="text"
              value={fullName}
              onChange={(e) => {
                setFullName(e.target.value);
                if (!isPrefixManuallyEdited) {
                  setIdentifierPrefix(prefixify(e.target.value));
                }
              }}
              placeholder="e.g. John Doe"
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 bg-white"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Identifier Handle / Prefix
            </label>
            <input
              type="text"
              value={isPrefixManuallyEdited ? identifierPrefix : effectivePrefix}
              onChange={(e) => {
                setIsPrefixManuallyEdited(true);
                setIdentifierPrefix(prefixify(e.target.value));
              }}
              placeholder="e.g. john.doe"
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 bg-white font-mono"
              required
            />
          </div>

          {/* Synthetic Login Identifier Preview */}
          <div className="p-2.5 rounded-md bg-amber-50/80 border border-amber-200/80 text-amber-900 text-xs">
            <div className="flex items-center space-x-1 font-semibold text-[11px] text-amber-800 mb-0.5">
              <Info className="w-3.5 h-3.5" />
              <span>Generated Synthetic Login Identifier</span>
            </div>
            <p className="font-mono text-xs font-medium text-slate-900 break-all select-all">
              {syntheticIdentifierPreview}
            </p>
            <p className="text-[10px] text-amber-700 mt-0.5">
              Normalized identifier conforming to GoTrue syntax while maintaining company isolation.
            </p>
          </div>
        </div>

        {/* Password Credentials */}
        <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-3">
          <h3 className="text-xs font-bold text-slate-800 flex items-center space-x-1.5">
            <Lock className="w-3.5 h-3.5 text-slate-600" />
            <span>Master Password</span>
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Password
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Min. 8 characters"
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 bg-white"
                minLength={8}
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Confirm Password
              </label>
              <input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Repeat password"
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 bg-white"
                minLength={8}
                required
              />
            </div>
          </div>
          <span className="block text-[11px] text-slate-400">
            Passwords must be at least 8 characters. Stored securely via Supabase Auth Bcrypt hashing.
          </span>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full inline-flex items-center justify-center space-x-2 px-4 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 active:bg-amber-600 text-slate-950 font-bold text-xs shadow-xs transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {loading ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Provisioning Company & Boss Account...</span>
            </>
          ) : (
            <>
              <KeyRound className="w-4 h-4" />
              <span>Create Company & Boss Account</span>
            </>
          )}
        </button>
      </form>

      <div className="mt-6 pt-5 border-t border-slate-100 text-center">
        <p className="text-xs text-slate-500">
          Already registered?{' '}
          <button
            type="button"
            onClick={onSwitchToSignIn}
            className="font-semibold text-amber-600 hover:text-amber-700 hover:underline inline-block"
          >
            Sign in with existing credentials
          </button>
        </p>
      </div>
    </div>
  );
};
