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

  // Live preview of short login identifier
  const shortIdentifierPreview = useMemo(() => {
    const p = effectivePrefix || 'boss';
    return `${p}-boss`.toLowerCase();
  }, [effectivePrefix]);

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

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || result.message || 'Registration failed');
      }

      onSuccess(result, password);
    } catch (err: any) {
      setError(err?.message || 'An error occurred during registration.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bg-white border border-[#EAECEF] rounded-lg p-6 sm:p-8 shadow-xs max-w-xl mx-auto w-full text-[#111827]">
      <div className="flex flex-col items-center text-center mb-6">
        <div className="relative mb-3 group">
          <img
            src="/assets/logos/sitepoint-circular.png"
            alt="SITEPOINT Logo"
            className="w-16 h-16 sm:w-20 sm:h-20 object-contain rounded-full shadow-md border-2 border-white transition-transform duration-200 group-hover:scale-105"
          />
        </div>
        <div className="mb-2">
          <img
            src="/assets/logos/sitepoint-horizontal.png"
            alt="SITEPOINT"
            className="h-8 w-auto max-w-[170px] object-contain mx-auto"
          />
        </div>
        <h2 className="text-sm font-bold text-[#111827] tracking-tight">
          Register Construction Enterprise
        </h2>
        <p className="text-xs text-[#6B7280] mt-1 max-w-sm">
          Set up a new isolated multi-tenant organization and provision the founding Company Boss credentials.
        </p>
      </div>

      {error && (
        <div className="mb-5 p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-xs flex items-start space-x-2">
          <AlertCircle className="w-4 h-4 text-[#DC2626] shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Company Details */}
        <div className="p-4 rounded-lg bg-[#F6F7F9] border border-[#EAECEF] space-y-3">
          <h3 className="text-xs font-bold text-[#111827] flex items-center space-x-1.5">
            <Building2 className="w-3.5 h-3.5 text-[#6B7280]" />
            <span>Company Organization</span>
          </h3>

          <div>
            <label className="block text-xs font-semibold text-[#111827] mb-1">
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
              className="w-full px-3 py-2 text-xs rounded-lg border border-[#EAECEF] focus:outline-none focus:ring-1 focus:ring-[#4F46E5] focus:border-[#4F46E5] bg-white text-[#111827]"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#111827] mb-1">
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
              className="w-full px-3 py-2 text-xs rounded-lg border border-[#EAECEF] focus:outline-none focus:ring-1 focus:ring-[#4F46E5] focus:border-[#4F46E5] bg-white text-[#111827] font-mono"
              required
            />
            <span className="block text-[11px] text-[#6B7280] mt-1">
              Used in multi-tenant scoping and company login identifiers.
            </span>
          </div>
        </div>

        {/* Boss Profile Details */}
        <div className="p-4 rounded-lg bg-[#F6F7F9] border border-[#EAECEF] space-y-3">
          <h3 className="text-xs font-bold text-[#111827] flex items-center space-x-1.5">
            <User className="w-3.5 h-3.5 text-[#6B7280]" />
            <span>Boss Profile & Login Identity</span>
          </h3>

          <div>
            <label className="block text-xs font-semibold text-[#111827] mb-1">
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
              className="w-full px-3 py-2 text-xs rounded-lg border border-[#EAECEF] focus:outline-none focus:ring-1 focus:ring-[#4F46E5] focus:border-[#4F46E5] bg-white text-[#111827]"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#111827] mb-1">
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
              className="w-full px-3 py-2 text-xs rounded-lg border border-[#EAECEF] focus:outline-none focus:ring-1 focus:ring-[#4F46E5] focus:border-[#4F46E5] bg-white text-[#111827] font-mono"
              required
            />
          </div>

          {/* Short Login Identifier Preview */}
          <div className="p-3 rounded-lg bg-[#EEF2FF] border border-[#C7D2FE]/60 text-[#111827] text-xs">
            <div className="flex items-center space-x-1 font-semibold text-[11px] text-[#6B7280] mb-0.5">
              <Info className="w-3.5 h-3.5 text-[#6B7280]" />
              <span>Assigned Short Login Identifier</span>
            </div>
            <p className="font-mono text-sm font-bold text-[#111827] break-all select-all">
              {shortIdentifierPreview}
            </p>
            <p className="text-[10px] text-[#6B7280] mt-0.5">
              Clean, readable handle for direct sign-in across all devices.
            </p>
          </div>
        </div>

        {/* Password Credentials */}
        <div className="p-4 rounded-lg bg-[#F6F7F9] border border-[#EAECEF] space-y-3">
          <h3 className="text-xs font-bold text-[#111827] flex items-center space-x-1.5">
            <Lock className="w-3.5 h-3.5 text-[#6B7280]" />
            <span>Master Password</span>
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#111827] mb-1">
                Password
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Min. 8 characters"
                className="w-full px-3 py-2 text-xs rounded-lg border border-[#EAECEF] focus:outline-none focus:ring-1 focus:ring-[#4F46E5] focus:border-[#4F46E5] bg-white text-[#111827]"
                minLength={8}
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#111827] mb-1">
                Confirm Password
              </label>
              <input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Repeat password"
                className="w-full px-3 py-2 text-xs rounded-lg border border-[#EAECEF] focus:outline-none focus:ring-1 focus:ring-[#4F46E5] focus:border-[#4F46E5] bg-white text-[#111827]"
                minLength={8}
                required
              />
            </div>
          </div>
          <span className="block text-[11px] text-[#6B7280]">
            Passwords must be at least 8 characters. Stored securely via Supabase Auth Bcrypt hashing.
          </span>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full inline-flex items-center justify-center space-x-2 px-4 py-2.5 rounded-lg bg-[#111827] hover:bg-[#4338CA] active:bg-[#4338CA] text-white font-bold text-xs shadow-xs transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
        >
          {loading ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin text-[#4F46E5]" />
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

      <div className="mt-6 pt-5 border-t border-[#EAECEF] text-center">
        <p className="text-xs text-[#6B7280]">
          Already registered?{' '}
          <button
            type="button"
            onClick={onSwitchToSignIn}
            className="font-semibold text-[#111827] hover:text-[#6B7280] hover:underline inline-block cursor-pointer"
          >
            Sign in with existing credentials
          </button>
        </p>
      </div>
    </div>
  );
};
