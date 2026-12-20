import React, { useState } from 'react';
import { SitepointWordmark3D } from './SitepointWordmark3D.tsx';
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
      <div className="bg-white border border-[#EAECEF] rounded-2xl p-6 sm:p-8 shadow-xs max-w-lg mx-auto w-full text-[#111827] space-y-5">
        <div className="flex flex-col items-center text-center">
          <div className="w-12 h-12 rounded-lg bg-[#EEF2FF] border border-[#C7D2FE] flex items-center justify-center text-[#6B7280] mb-3">
            <CheckCircle2 className="w-6 h-6" />
          </div>
          <h2 className="text-lg font-extrabold text-[#111827] tracking-tight">
            Access Request Submitted
          </h2>
          <p className="text-xs text-[#6B7280] mt-1.5 leading-relaxed max-w-md">
            Your organization access request is now queued for manual review by a SITEPOINT platform administrator.
          </p>
        </div>

        <div className="p-4 rounded-lg bg-[#F6F7F9] border border-[#EAECEF] space-y-2 text-xs">
          <div className="flex items-center justify-between pb-2 border-b border-[#EAECEF]">
            <span className="text-[#6B7280] font-semibold">Status</span>
            <span className="inline-flex items-center space-x-1 font-bold text-[#111827]">
              <Clock className="w-3.5 h-3.5 text-[#6B7280]" />
              <span>Pending Review</span>
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[#6B7280]">Organization</span>
            <span className="font-semibold text-[#111827]">{companyName}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[#6B7280]">Requested Slug</span>
            <span className="font-mono text-[#111827]">{toSlug(requestedSlug || companyName)}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[#6B7280]">Contact Email</span>
            <span className="font-mono text-[#111827] break-all">{businessEmail.trim().toLowerCase()}</span>
          </div>
        </div>

        <div className="p-3.5 rounded-lg bg-[#EEF2FF] border border-[#C7D2FE] text-xs text-[#6B7280] leading-relaxed">
          No company workspace or login account has been provisioned yet. Once approved, a single-use onboarding link valid for 72 hours will be generated for your business email address.
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
          <button
            type="button"
            onClick={onBackToOverview}
            className="flex-1 px-4 py-2.5 rounded-lg bg-[#F6F7F9] hover:bg-[#EEF2FF] border border-[#EAECEF] text-[#111827] font-semibold text-xs transition-colors cursor-pointer"
          >
            Back to Overview
          </button>
          <button
            type="button"
            onClick={onSwitchToSignIn}
            className="flex-1 inline-flex items-center justify-center space-x-1.5 px-4 py-2.5 rounded-lg bg-[#F97316] hover:bg-[#EA580C] text-white font-semibold text-xs transition-colors cursor-pointer"
          >
            <span>Sign In Instead</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white border border-[#EAECEF] rounded-2xl p-6 sm:p-8 shadow-xs max-w-lg mx-auto w-full text-[#111827]">
      <div className="flex flex-col items-center text-center mb-6">
        <img
          src="/assets/logos/sitepoint-circular.png"
          alt="SITEPOINT Logo"
          className="w-14 h-14 object-contain rounded-full shadow-sm border border-[#27272E] mb-3"
        />
        <div className="mb-3 pt-1">
          <SitepointWordmark3D size="md" tone="auto" />
        </div>
        <h2 className="text-base font-extrabold text-[#111827] tracking-tight">
          Request Company Access
        </h2>
        <p className="text-xs text-[#6B7280] mt-1 max-w-sm leading-relaxed">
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
            <label className="block text-xs font-semibold text-[#111827] mb-1.5">
              Company Name
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#6B7280]">
                <Building2 className="w-4 h-4" />
              </div>
              <input
                type="text"
                value={companyName}
                onChange={(e) => handleCompanyNameChange(e.target.value)}
                placeholder="e.g. Apex Civil Works"
                maxLength={120}
                className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-[#EAECEF] bg-[#F6F7F9] text-[#111827] placeholder:text-[#6B7280]/60 focus:outline-none focus:ring-1 focus:ring-[#4F46E5] focus:border-[#6B7280]"
                required
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#111827] mb-1.5">
              Requested Company Slug
            </label>
            <input
              type="text"
              value={requestedSlug}
              onChange={(e) => handleSlugChange(e.target.value)}
              placeholder="e.g. apex-civil"
              maxLength={64}
              className="w-full px-3 py-2 text-xs rounded-lg border border-[#EAECEF] bg-[#F6F7F9] text-[#111827] font-mono placeholder:text-[#6B7280]/60 focus:outline-none focus:ring-1 focus:ring-[#4F46E5] focus:border-[#6B7280]"
              required
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label className="block text-xs font-semibold text-[#111827] mb-1.5">
              Boss / Contact Full Name
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#6B7280]">
                <User className="w-4 h-4" />
              </div>
              <input
                type="text"
                value={bossFullName}
                onChange={(e) => setBossFullName(e.target.value)}
                placeholder="e.g. Jordan Reyes"
                maxLength={120}
                className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-[#EAECEF] bg-[#F6F7F9] text-[#111827] placeholder:text-[#6B7280]/60 focus:outline-none focus:ring-1 focus:ring-[#4F46E5] focus:border-[#6B7280]"
                required
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#111827] mb-1.5">
              Phone Number (Optional)
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#6B7280]">
                <Phone className="w-4 h-4" />
              </div>
              <input
                type="tel"
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
                placeholder="+1 (555) 234-5678"
                maxLength={40}
                className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-[#EAECEF] bg-[#F6F7F9] text-[#111827] placeholder:text-[#6B7280]/60 focus:outline-none focus:ring-1 focus:ring-[#4F46E5] focus:border-[#6B7280]"
              />
            </div>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-[#111827] mb-1.5">
            Business Email Address
          </label>
          <div className="relative">
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#6B7280]">
              <Mail className="w-4 h-4" />
            </div>
            <input
              type="email"
              value={businessEmail}
              onChange={(e) => setBusinessEmail(e.target.value)}
              placeholder="jordan@apexcivil.com"
              maxLength={254}
              className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-[#EAECEF] bg-[#F6F7F9] text-[#111827] placeholder:text-[#6B7280]/60 focus:outline-none focus:ring-1 focus:ring-[#4F46E5] focus:border-[#6B7280]"
              required
            />
          </div>
          <span className="block text-[11px] text-[#6B7280] mt-1">
            Your approved onboarding link will be strictly bound to this email address.
          </span>
        </div>

        <div>
          <label className="block text-xs font-semibold text-[#111827] mb-1.5">
            Additional Notes (Optional)
          </label>
          <div className="relative">
            <div className="absolute top-2.5 left-3 pointer-events-none text-[#6B7280]">
              <FileText className="w-4 h-4" />
            </div>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Project portfolio size, active sites, or onboarding timeline..."
              rows={3}
              maxLength={2000}
              className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-[#EAECEF] bg-[#F6F7F9] text-[#111827] placeholder:text-[#6B7280]/60 focus:outline-none focus:ring-1 focus:ring-[#4F46E5] focus:border-[#6B7280]"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="w-full mt-2 inline-flex items-center justify-center space-x-2 px-4 py-2.5 rounded-lg bg-[#F97316] hover:bg-[#EA580C] text-white font-semibold text-xs shadow-xs transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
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

      <div className="mt-6 pt-5 border-t border-[#EAECEF] text-center">
        <p className="text-xs text-[#6B7280]">
          Already have an active account?{' '}
          <button
            type="button"
            onClick={onSwitchToSignIn}
            className="font-semibold text-[#111827] hover:text-[#6B7280] hover:underline cursor-pointer"
          >
            Sign In
          </button>
        </p>
      </div>
    </div>
  );
};
