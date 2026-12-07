import React, { useState } from 'react';
import {
  Building2,
  User,
  Mail,
  Phone,
  FileText,
  ArrowRight,
  AlertCircle,
  CheckCircle2,
  Clock,
  Loader2,
} from 'lucide-react';

interface CompanyAccessRequestFormProps {
  onSwitchToSignIn: () => void;
  onBackToOverview: () => void;
}

function toSlug(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '');
}

export const CompanyAccessRequestForm: React.FC<CompanyAccessRequestFormProps> = ({
  onSwitchToSignIn,
  onBackToOverview,
}) => {
  const [companyName, setCompanyName] = useState('');
  const [requestedSlug, setRequestedSlug] = useState('');
  const [slugManuallyEdited, setSlugManuallyEdited] = useState(false);
  const [bossFullName, setBossFullName] = useState('');
  const [businessEmail, setBusinessEmail] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [notes, setNotes] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  const handleCompanyNameChange = (value: string) => {
    setCompanyName(value);
    if (!slugManuallyEdited) {
      setRequestedSlug(toSlug(value));
    }
  };

  const handleSlugChange = (value: string) => {
    setSlugManuallyEdited(true);
    setRequestedSlug(value.toLowerCase().replace(/[^a-z0-9-]/g, ''));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (companyName.trim().length < 2) {
      setError('Company name must be at least 2 characters.');
      return;
    }

    const cleanSlug = toSlug(requestedSlug || companyName);
    if (cleanSlug.length < 2) {
      setError('Requested company slug must be at least 2 alphanumeric characters.');
      return;
    }

    if (bossFullName.trim().length < 2) {
      setError('Boss / contact full name must be at least 2 characters.');
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(businessEmail.trim())) {
      setError('Please enter a valid business email address.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/onboarding/requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          companyName: companyName.trim(),
          requestedSlug: cleanSlug,
          bossFullName: bossFullName.trim(),
          businessEmail: businessEmail.trim().toLowerCase(),
          phoneNumber: phoneNumber.trim() || undefined,
          notes: notes.trim() || undefined,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Unable to submit company access request.');
        return;
      }

      setSubmitted(true);
    } catch {
      setError('Network error submitting request. Please check your connection and try again.');
    } finally {
      setSubmitting(false);
    }
  };

  if (submitted) {
    return (
      <div className="bg-white border border-[#E2E8F0] rounded-lg p-6 sm:p-8 shadow-xs max-w-lg mx-auto w-full text-[#0F172A] space-y-5">
        <div className="flex flex-col items-center text-center">
          <div className="w-12 h-12 rounded-lg bg-[#EFF6FF] border border-[#BFDBFE] flex items-center justify-center text-[#475569] mb-3">
            <CheckCircle2 className="w-6 h-6" />
          </div>
          <h2 className="text-lg font-extrabold text-[#0F172A] tracking-tight">
            Access Request Submitted
          </h2>
          <p className="text-xs text-[#475569] mt-1.5 leading-relaxed max-w-md">
            Your organization access request is now queued for manual review by a SITEPOINT platform administrator.
          </p>
        </div>

        <div className="p-4 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] space-y-2 text-xs">
          <div className="flex items-center justify-between pb-2 border-b border-[#E2E8F0]">
            <span className="text-[#475569] font-semibold">Status</span>
            <span className="inline-flex items-center space-x-1 font-bold text-[#0F172A]">
              <Clock className="w-3.5 h-3.5 text-[#475569]" />
              <span>Pending Review</span>
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[#475569]">Organization</span>
            <span className="font-semibold text-[#0F172A]">{companyName}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[#475569]">Requested Slug</span>
            <span className="font-mono text-[#0F172A]">{toSlug(requestedSlug || companyName)}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[#475569]">Contact Email</span>
            <span className="font-mono text-[#0F172A] break-all">{businessEmail.trim().toLowerCase()}</span>
          </div>
        </div>

        <div className="p-3.5 rounded-lg bg-[#EFF6FF] border border-[#BFDBFE] text-xs text-[#475569] leading-relaxed">
          No company workspace or login account has been provisioned yet. Once approved, a single-use onboarding link valid for 72 hours will be generated for your business email address.
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
          <button
            type="button"
            onClick={onBackToOverview}
            className="flex-1 px-4 py-2.5 rounded-lg bg-[#F8FAFC] hover:bg-[#EFF6FF] border border-[#E2E8F0] text-[#0F172A] font-semibold text-xs transition-colors cursor-pointer"
          >
            Back to Overview
          </button>
          <button
            type="button"
            onClick={onSwitchToSignIn}
            className="flex-1 inline-flex items-center justify-center space-x-1.5 px-4 py-2.5 rounded-lg bg-[#0F172A] hover:bg-[#1E293B] text-white font-bold text-xs transition-colors cursor-pointer"
          >
            <span>Sign In Instead</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white border border-[#E2E8F0] rounded-lg p-6 sm:p-8 shadow-xs max-w-lg mx-auto w-full text-[#0F172A]">
      <div className="flex flex-col items-center text-center mb-6">
        <img
          src="/assets/logos/sitepoint-circular.png"
          alt="SITEPOINT Logo"
          className="w-16 h-16 object-contain rounded-full shadow-sm border border-[#E2E8F0] mb-3"
        />
        <h2 className="text-base font-extrabold text-[#0F172A] tracking-tight">
          Request Company Access
        </h2>
        <p className="text-xs text-[#475569] mt-1 max-w-sm leading-relaxed">
          New organizations require SITEPOINT administrator approval before provisioning a Boss account and workspace.
        </p>
      </div>

      {error && (
        <div className="mb-5 p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-xs flex items-start space-x-2">
          <AlertCircle className="w-4 h-4 text-[#DC2626] shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">
              Company Name
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#475569]">
                <Building2 className="w-4 h-4" />
              </div>
              <input
                type="text"
                value={companyName}
                onChange={(e) => handleCompanyNameChange(e.target.value)}
                placeholder="e.g. Apex Civil Works"
                maxLength={120}
                className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-[#0F172A] placeholder:text-[#475569]/60 focus:outline-none focus:ring-1 focus:ring-[#1D4ED8] focus:border-[#475569]"
                required
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">
              Requested Company Slug
            </label>
            <input
              type="text"
              value={requestedSlug}
              onChange={(e) => handleSlugChange(e.target.value)}
              placeholder="e.g. apex-civil"
              maxLength={64}
              className="w-full px-3 py-2 text-xs rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-[#0F172A] font-mono placeholder:text-[#475569]/60 focus:outline-none focus:ring-1 focus:ring-[#1D4ED8] focus:border-[#475569]"
              required
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">
              Boss / Contact Full Name
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#475569]">
                <User className="w-4 h-4" />
              </div>
              <input
                type="text"
                value={bossFullName}
                onChange={(e) => setBossFullName(e.target.value)}
                placeholder="e.g. Jordan Reyes"
                maxLength={120}
                className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-[#0F172A] placeholder:text-[#475569]/60 focus:outline-none focus:ring-1 focus:ring-[#1D4ED8] focus:border-[#475569]"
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
                maxLength={40}
                className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-[#0F172A] placeholder:text-[#475569]/60 focus:outline-none focus:ring-1 focus:ring-[#1D4ED8] focus:border-[#475569]"
              />
            </div>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">
            Business Email Address
          </label>
          <div className="relative">
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#475569]">
              <Mail className="w-4 h-4" />
            </div>
            <input
              type="email"
              value={businessEmail}
              onChange={(e) => setBusinessEmail(e.target.value)}
              placeholder="jordan@apexcivil.com"
              maxLength={254}
              className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-[#0F172A] placeholder:text-[#475569]/60 focus:outline-none focus:ring-1 focus:ring-[#1D4ED8] focus:border-[#475569]"
              required
            />
          </div>
          <span className="block text-[11px] text-[#475569] mt-1">
            Your approved onboarding link will be strictly bound to this email address.
          </span>
        </div>

        <div>
          <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">
            Additional Notes (Optional)
          </label>
          <div className="relative">
            <div className="absolute top-2.5 left-3 pointer-events-none text-[#475569]">
              <FileText className="w-4 h-4" />
            </div>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Project portfolio size, active sites, or onboarding timeline..."
              rows={3}
              maxLength={2000}
              className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-[#0F172A] placeholder:text-[#475569]/60 focus:outline-none focus:ring-1 focus:ring-[#1D4ED8] focus:border-[#475569]"
            />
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
              <span>Submitting Request...</span>
            </>
          ) : (
            <>
              <span>Submit Access Request</span>
              <ArrowRight className="w-4 h-4" />
            </>
          )}
        </button>
      </form>

      <div className="mt-6 pt-5 border-t border-[#E2E8F0] text-center">
        <p className="text-xs text-[#475569]">
          Already have an active account?{' '}
          <button
            type="button"
            onClick={onSwitchToSignIn}
            className="font-semibold text-[#0F172A] hover:text-[#475569] hover:underline cursor-pointer"
          >
            Sign In
          </button>
        </p>
      </div>
    </div>
  );
};
