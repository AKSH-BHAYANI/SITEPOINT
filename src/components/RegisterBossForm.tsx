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
    <div className="bg-white border border-[#D5E5E5] rounded-2xl p-6 sm:p-8 shadow-xs max-w-xl mx-auto w-full text-[#2C3636]">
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
        <h2 className="text-sm font-bold text-[#2C3636] tracking-tight">
          Register Construction Enterprise
        </h2>
        <p className="text-xs text-[#5D6B6B] mt-1 max-w-sm">
          Set up a new isolated multi-tenant organization and provision the founding Company Boss credentials.
        </p>
      </div>

      {error && (
        <div className="mb-5 p-3 rounded-xl bg-[#FCF1F1] border border-[#F7CBCA] text-[#C84B31] text-xs flex items-start space-x-2">
          <AlertCircle className="w-4 h-4 text-[#E07A5F] shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Company Details */}
        <div className="p-4 rounded-xl bg-[#F1F7F7] border border-[#D5E5E5] space-y-3">
          <h3 className="text-xs font-bold text-[#2C3636] flex items-center space-x-1.5">
            <Building2 className="w-3.5 h-3.5 text-[#5D6B6B]" />
            <span>Company Organization</span>
          </h3>

          <div>
            <label className="block text-xs font-semibold text-[#2C3636] mb-1">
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
              className="w-full px-3 py-2 text-xs rounded-xl border border-[#D5E5E5] focus:outline-none focus:ring-1 focus:ring-[#B0D7D8] focus:border-[#B0D7D8] bg-white text-[#2C3636]"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#2C3636] mb-1">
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
              className="w-full px-3 py-2 text-xs rounded-xl border border-[#D5E5E5] focus:outline-none focus:ring-1 focus:ring-[#B0D7D8] focus:border-[#B0D7D8] bg-white text-[#2C3636] font-mono"
              required
            />
            <span className="block text-[11px] text-[#5D6B6B] mt-1">
              Used in multi-tenant scoping and company login identifiers.
            </span>
          </div>
        </div>

        {/* Boss Profile Details */}
        <div className="p-4 rounded-xl bg-[#F1F7F7] border border-[#D5E5E5] space-y-3">
          <h3 className="text-xs font-bold text-[#2C3636] flex items-center space-x-1.5">
            <User className="w-3.5 h-3.5 text-[#5D6B6B]" />
            <span>Boss Profile & Login Identity</span>
          </h3>

          <div>
            <label className="block text-xs font-semibold text-[#2C3636] mb-1">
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
              className="w-full px-3 py-2 text-xs rounded-xl border border-[#D5E5E5] focus:outline-none focus:ring-1 focus:ring-[#B0D7D8] focus:border-[#B0D7D8] bg-white text-[#2C3636]"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#2C3636] mb-1">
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
              className="w-full px-3 py-2 text-xs rounded-xl border border-[#D5E5E5] focus:outline-none focus:ring-1 focus:ring-[#B0D7D8] focus:border-[#B0D7D8] bg-white text-[#2C3636] font-mono"
              required
            />
          </div>

          {/* Short Login Identifier Preview */}
          <div className="p-3 rounded-xl bg-[#E8F4F4] border border-[#B0D7D8]/60 text-[#2C3636] text-xs">
            <div className="flex items-center space-x-1 font-semibold text-[11px] text-[#5D6B6B] mb-0.5">
              <Info className="w-3.5 h-3.5 text-[#5D6B6B]" />
              <span>Assigned Short Login Identifier</span>
            </div>
            <p className="font-mono text-sm font-bold text-[#2C3636] break-all select-all">
              {shortIdentifierPreview}
            </p>
            <p className="text-[10px] text-[#5D6B6B] mt-0.5">
              Clean, readable handle for direct sign-in across all devices.
            </p>
          </div>
        </div>

        {/* Password Credentials */}
        <div className="p-4 rounded-xl bg-[#F1F7F7] border border-[#D5E5E5] space-y-3">
          <h3 className="text-xs font-bold text-[#2C3636] flex items-center space-x-1.5">
            <Lock className="w-3.5 h-3.5 text-[#5D6B6B]" />
            <span>Master Password</span>
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#2C3636] mb-1">
                Password
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Min. 8 characters"
                className="w-full px-3 py-2 text-xs rounded-xl border border-[#D5E5E5] focus:outline-none focus:ring-1 focus:ring-[#B0D7D8] focus:border-[#B0D7D8] bg-white text-[#2C3636]"
                minLength={8}
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#2C3636] mb-1">
                Confirm Password
              </label>
              <input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Repeat password"
                className="w-full px-3 py-2 text-xs rounded-xl border border-[#D5E5E5] focus:outline-none focus:ring-1 focus:ring-[#B0D7D8] focus:border-[#B0D7D8] bg-white text-[#2C3636]"
                minLength={8}
                required
              />
            </div>
          </div>
          <span className="block text-[11px] text-[#5D6B6B]">
            Passwords must be at least 8 characters. Stored securely via Supabase Auth Bcrypt hashing.
          </span>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full inline-flex items-center justify-center space-x-2 px-4 py-2.5 rounded-xl bg-[#5D6B6B] hover:bg-[#4D5A5A] active:bg-[#3D4747] text-white font-bold text-xs shadow-xs transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
        >
          {loading ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin text-[#B0D7D8]" />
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

      <div className="mt-6 pt-5 border-t border-[#D5E5E5] text-center">
        <p className="text-xs text-[#5D6B6B]">
          Already registered?{' '}
          <button
            type="button"
            onClick={onSwitchToSignIn}
            className="font-semibold text-[#2C3636] hover:text-[#5D6B6B] hover:underline inline-block cursor-pointer"
          >
            Sign in with existing credentials
          </button>
        </p>
      </div>
    </div>
  );
};
