import React, { useState, useEffect } from 'react';
import {
  Building2,
  Mail,
  User,
  Phone,
  Lock,
  ArrowRight,
  AlertCircle,
  Clock,
  Ban,
  CheckCircle2,
  Loader2,
} from 'lucide-react';
import { RegisterBossResponse, ValidateOnboardingResponse } from '../types/auth.ts';

interface AcceptCompanyOnboardingViewProps {
  token: string;
  onSuccess: (registrationData: RegisterBossResponse, plaintextPassword: string) => Promise<void>;
  onCancel: () => void;
  onSwitchToSignIn: () => void;
}

export const AcceptCompanyOnboardingView: React.FC<AcceptCompanyOnboardingViewProps> = ({
  token,
  onSuccess,
  onCancel,
  onSwitchToSignIn,
}) => {
  const [validating, setValidating] = useState(true);
  const [validationResult, setValidationResult] = useState<ValidateOnboardingResponse | null>(null);

  const [fullName, setFullName] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let isMounted = true;
    async function validateToken() {
      try {
        const res = await fetch(`/api/onboarding/validate?token=${encodeURIComponent(token)}`);
        const data: ValidateOnboardingResponse = await res.json();
        if (isMounted) {
          setValidationResult(data);
          if (data.valid && data.onboarding) {
            setFullName(data.onboarding.bossFullName || '');
            setPhoneNumber(data.onboarding.phoneNumber || '');
          }
          setValidating(false);
        }
      } catch {
        if (isMounted) {
          setValidationResult({
            valid: false,
            error: 'Unable to reach onboarding verification service.',
            reason: 'NOT_FOUND',
          });
          setValidating(false);
        }
      }
    }
    validateToken();
    return () => {
      isMounted = false;
    };
  }, [token]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!validationResult?.valid || !validationResult.onboarding) {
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

    setSubmitting(true);
    try {
      const res = await fetch('/api/onboarding/accept', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token,
          businessEmail: validationResult.onboarding.businessEmail,
          fullName: fullName.trim(),
          phoneNumber: phoneNumber.trim() || undefined,
          password,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Failed to complete company onboarding.');
        return;
      }

      await onSuccess(data as RegisterBossResponse, password);
    } catch {
      setError('Network error completing company onboarding.');
    } finally {
      setSubmitting(false);
    }
  };

  if (validating) {
    return (
      <div className="bg-white border border-[#E2E8F0] rounded-lg p-8 max-w-md mx-auto text-center shadow-xs">
        <img
          src="/assets/logos/sitepoint-circular.png"
          alt="SITEPOINT"
          className="w-16 h-16 object-contain rounded-full mx-auto mb-4"
        />
        <div className="flex items-center justify-center space-x-2 text-[#0F172A] text-sm font-bold">
          <Loader2 className="w-4 h-4 animate-spin text-[#475569]" />
          <span>Verifying Onboarding Link...</span>
        </div>
        <p className="text-xs text-[#475569] mt-1.5">
          Confirming approval status, expiration window, and email binding.
        </p>
      </div>
    );
  }

  if (!validationResult?.valid || !validationResult.onboarding) {
    const reason = validationResult?.reason;
    const isExpired = reason === 'EXPIRED';
    const isRevoked = reason === 'REVOKED';
    const isUsed = reason === 'ALREADY_USED';

    return (
      <div className="bg-white border border-[#E2E8F0] rounded-lg p-8 max-w-md mx-auto shadow-xs text-center space-y-4 text-[#0F172A]">
        <div
          className={`w-12 h-12 rounded-lg flex items-center justify-center mx-auto border ${
            isExpired
              ? 'bg-[#FDF6EC] border-[#F3D9B1] text-[#A46B1E]'
              : isRevoked
              ? 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C]'
              : isUsed
              ? 'bg-[#EFF6FF] border-[#1D4ED8] text-[#475569]'
              : 'bg-[#F8FAFC] border-[#E2E8F0] text-[#475569]'
          }`}
        >
          {isExpired ? (
            <Clock className="w-6 h-6" />
          ) : isRevoked ? (
            <Ban className="w-6 h-6" />
          ) : isUsed ? (
            <CheckCircle2 className="w-6 h-6" />
          ) : (
            <AlertCircle className="w-6 h-6" />
          )}
        </div>

        <div>
          <h2 className="text-base font-extrabold text-[#0F172A]">
            {isExpired
              ? 'Onboarding Link Expired'
              : isRevoked
              ? 'Onboarding Link Revoked'
              : isUsed
              ? 'Onboarding Link Already Used'
              : 'Invalid Onboarding Link'}
          </h2>
          <p className="text-xs text-[#475569] mt-2 leading-relaxed">
            {validationResult?.error || 'This onboarding link is invalid or cannot be verified.'}
          </p>
        </div>

        <div className="pt-2 flex flex-col sm:flex-row gap-2 justify-center">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 rounded-lg bg-[#F8FAFC] hover:bg-[#EFF6FF] border border-[#E2E8F0] text-[#0F172A] text-xs font-semibold transition-colors cursor-pointer"
          >
            Back to Overview
          </button>
          <button
            type="button"
            onClick={onSwitchToSignIn}
            className="px-4 py-2 rounded-lg bg-[#0F172A] hover:bg-[#1E293B] text-white text-xs font-bold transition-colors cursor-pointer"
          >
            Sign In
          </button>
        </div>
      </div>
    );
  }

  const { onboarding } = validationResult;
  const expiresLabel = new Date(onboarding.expiresAt).toLocaleString();

  return (
    <div className="bg-white border border-[#E2E8F0] rounded-lg p-6 sm:p-8 max-w-lg mx-auto shadow-xs w-full space-y-6 text-[#0F172A]">
      <div>
        <span className="inline-block px-2.5 py-0.5 rounded-md bg-[#EFF6FF] border border-[#BFDBFE] text-[#475569] text-[11px] font-semibold mb-2">
          Approved Organization Setup
        </span>
        <h2 className="text-lg font-extrabold text-[#0F172A] tracking-tight">
          Complete Boss Account Setup
        </h2>
        <p className="text-xs text-[#475569] mt-1 leading-relaxed">
          Your company access request was approved. Set your password below to provision your organization and Boss account.
        </p>
      </div>

      {/* Read-Only Approved Metadata Card */}
      <div className="p-4 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] space-y-2.5 text-xs">
        <div className="flex items-center justify-between pb-2 border-b border-[#E2E8F0]">
          <div className="flex items-center space-x-2">
            <Building2 className="w-4 h-4 text-[#475569]" />
            <span className="font-bold text-[#0F172A]">{onboarding.companyName}</span>
          </div>
          <span className="font-mono text-[11px] text-[#475569] bg-white px-2 py-0.5 rounded-md border border-[#E2E8F0]">
            {onboarding.companySlug}
          </span>
        </div>

        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center space-x-1.5 text-[#475569]">
            <Mail className="w-3.5 h-3.5" />
            <span>Approved Business Email</span>
          </div>
          <span className="font-mono font-semibold text-[#0F172A] break-all">
            {onboarding.businessEmail}
          </span>
        </div>

        <div className="flex items-center justify-between gap-2 text-[11px] text-[#475569]">
          <span>Link Expires</span>
          <span>{expiresLabel}</span>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-xs flex items-start space-x-2">
          <AlertCircle className="w-4 h-4 text-[#DC2626] shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">
            Boss Full Name
          </label>
          <div className="relative">
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#475569]">
              <User className="w-4 h-4" />
            </div>
            <input
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="e.g. Jordan Reyes"
              className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-[#0F172A] focus:outline-none focus:ring-1 focus:ring-[#1D4ED8] focus:border-[#475569]"
              required
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">
            Phone Number (Optional)
          </label>
          <div className="relative">
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#475569]">
              <Phone className="w-4 h-4" />
            </div>
            <input
              type="tel"
              value={phoneNumber}
              onChange={(e) => setPhoneNumber(e.target.value)}
              placeholder="+1 (555) 234-5678"
              className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-[#0F172A] focus:outline-none focus:ring-1 focus:ring-[#1D4ED8] focus:border-[#475569]"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">
              Create Password
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#475569]">
                <Lock className="w-4 h-4" />
              </div>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Min. 8 characters"
                minLength={8}
                className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-[#0F172A] focus:outline-none focus:ring-1 focus:ring-[#1D4ED8] focus:border-[#475569]"
                required
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">
              Confirm Password
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#475569]">
                <Lock className="w-4 h-4" />
              </div>
              <input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Repeat password"
                minLength={8}
                className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-[#0F172A] focus:outline-none focus:ring-1 focus:ring-[#1D4ED8] focus:border-[#475569]"
                required
              />
            </div>
          </div>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="w-full mt-2 inline-flex items-center justify-center space-x-2 px-4 py-2.5 rounded-lg bg-[#0F172A] hover:bg-[#1E293B] text-white font-bold text-xs shadow-xs transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
        >
          {submitting ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Provisioning Company & Boss Account...</span>
            </>
          ) : (
            <>
              <span>Complete Onboarding & Create Company</span>
              <ArrowRight className="w-4 h-4" />
            </>
          )}
        </button>
      </form>
    </div>
  );
};
