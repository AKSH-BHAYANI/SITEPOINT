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
      <div className="bg-white border border-[#D5E5E5] rounded-2xl p-6 sm:p-8 shadow-xs max-w-lg mx-auto w-full text-[#2C3636] space-y-5">
        <div className="flex flex-col items-center text-center">
          <div className="w-12 h-12 rounded-2xl bg-[#E8F4F4] border border-[#B0D7D8] flex items-center justify-center text-[#5D6B6B] mb-3">
            <CheckCircle2 className="w-6 h-6" />
          </div>
          <h2 className="text-lg font-extrabold text-[#2C3636] tracking-tight">
            Access Request Submitted
          </h2>
          <p className="text-xs text-[#5D6B6B] mt-1.5 leading-relaxed max-w-md">
            Your organization access request is now queued for manual review by a SITEPOINT platform administrator.
          </p>
        </div>

        <div className="p-4 rounded-xl bg-[#F1F7F7] border border-[#D5E5E5] space-y-2 text-xs">
          <div className="flex items-center justify-between pb-2 border-b border-[#D5E5E5]">
            <span className="text-[#5D6B6B] font-semibold">Status</span>
            <span className="inline-flex items-center space-x-1 font-bold text-[#2C3636]">
              <Clock className="w-3.5 h-3.5 text-[#5D6B6B]" />
              <span>Pending Review</span>
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[#5D6B6B]">Organization</span>
            <span className="font-semibold text-[#2C3636]">{companyName}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[#5D6B6B]">Requested Slug</span>
            <span className="font-mono text-[#2C3636]">{toSlug(requestedSlug || companyName)}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[#5D6B6B]">Contact Email</span>
            <span className="font-mono text-[#2C3636] break-all">{businessEmail.trim().toLowerCase()}</span>
          </div>
        </div>

        <div className="p-3.5 rounded-xl bg-[#E8F4F4] border border-[#B0D7D8] text-xs text-[#5D6B6B] leading-relaxed">
          No company workspace or login account has been provisioned yet. Once approved, a single-use onboarding link valid for 72 hours will be generated for your business email address.
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
          <button
            type="button"
            onClick={onBackToOverview}
            className="flex-1 px-4 py-2.5 rounded-xl bg-[#F1F7F7] hover:bg-[#E8F4F4] border border-[#D5E5E5] text-[#2C3636] font-semibold text-xs transition-colors cursor-pointer"
          >
            Back to Overview
          </button>
          <button
            type="button"
            onClick={onSwitchToSignIn}
            className="flex-1 inline-flex items-center justify-center space-x-1.5 px-4 py-2.5 rounded-xl bg-[#5D6B6B] hover:bg-[#4A5757] text-white font-bold text-xs transition-colors cursor-pointer"
          >
            <span>Sign In Instead</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white border border-[#D5E5E5] rounded-2xl p-6 sm:p-8 shadow-xs max-w-lg mx-auto w-full text-[#2C3636]">
      <div className="flex flex-col items-center text-center mb-6">
        <img
          src="/assets/logos/sitepoint-circular.png"
          alt="SITEPOINT Logo"
          className="w-16 h-16 object-contain rounded-full shadow-sm border border-[#D5E5E5] mb-3"
        />
        <h2 className="text-base font-extrabold text-[#2C3636] tracking-tight">
          Request Company Access
        </h2>
        <p className="text-xs text-[#5D6B6B] mt-1 max-w-sm leading-relaxed">
          New organizations require SITEPOINT administrator approval before provisioning a Boss account and workspace.
        </p>
      </div>

      {error && (
        <div className="mb-5 p-3 rounded-xl bg-[#FCF1F1] border border-[#F7CBCA] text-[#C84B31] text-xs flex items-start space-x-2">
          <AlertCircle className="w-4 h-4 text-[#E07A5F] shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label className="block text-xs font-semibold text-[#2C3636] mb-1.5">
              Company Name
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#5D6B6B]">
                <Building2 className="w-4 h-4" />
              </div>
              <input
                type="text"
                value={companyName}
                onChange={(e) => handleCompanyNameChange(e.target.value)}
                placeholder="e.g. Apex Civil Works"
                maxLength={120}
                className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-[#D5E5E5] bg-[#F1F7F7] text-[#2C3636] placeholder:text-[#5D6B6B]/60 focus:outline-none focus:ring-1 focus:ring-[#B0D7D8] focus:border-[#5D6B6B]"
                required
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#2C3636] mb-1.5">
              Requested Company Slug
            </label>
            <input
              type="text"
              value={requestedSlug}
              onChange={(e) => handleSlugChange(e.target.value)}
              placeholder="e.g. apex-civil"
              maxLength={64}
              className="w-full px-3 py-2 text-xs rounded-xl border border-[#D5E5E5] bg-[#F1F7F7] text-[#2C3636] font-mono placeholder:text-[#5D6B6B]/60 focus:outline-none focus:ring-1 focus:ring-[#B0D7D8] focus:border-[#5D6B6B]"
              required
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label className="block text-xs font-semibold text-[#2C3636] mb-1.5">
              Boss / Contact Full Name
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#5D6B6B]">
                <User className="w-4 h-4" />
              </div>
              <input
                type="text"
                value={bossFullName}
                onChange={(e) => setBossFullName(e.target.value)}
                placeholder="e.g. Jordan Reyes"
                maxLength={120}
                className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-[#D5E5E5] bg-[#F1F7F7] text-[#2C3636] placeholder:text-[#5D6B6B]/60 focus:outline-none focus:ring-1 focus:ring-[#B0D7D8] focus:border-[#5D6B6B]"
                required
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#2C3636] mb-1.5">
              Phone Number (Optional)
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#5D6B6B]">
                <Phone className="w-4 h-4" />
              </div>
              <input
                type="tel"
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
                placeholder="+1 (555) 234-5678"
                maxLength={40}
                className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-[#D5E5E5] bg-[#F1F7F7] text-[#2C3636] placeholder:text-[#5D6B6B]/60 focus:outline-none focus:ring-1 focus:ring-[#B0D7D8] focus:border-[#5D6B6B]"
              />
            </div>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-[#2C3636] mb-1.5">
            Business Email Address
          </label>
          <div className="relative">
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#5D6B6B]">
              <Mail className="w-4 h-4" />
            </div>
            <input
              type="email"
              value={businessEmail}
              onChange={(e) => setBusinessEmail(e.target.value)}
              placeholder="jordan@apexcivil.com"
              maxLength={254}
              className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-[#D5E5E5] bg-[#F1F7F7] text-[#2C3636] placeholder:text-[#5D6B6B]/60 focus:outline-none focus:ring-1 focus:ring-[#B0D7D8] focus:border-[#5D6B6B]"
              required
            />
          </div>
          <span className="block text-[11px] text-[#5D6B6B] mt-1">
            Your approved onboarding link will be strictly bound to this email address.
          </span>
        </div>

        <div>
          <label className="block text-xs font-semibold text-[#2C3636] mb-1.5">
            Additional Notes (Optional)
          </label>
          <div className="relative">
            <div className="absolute top-2.5 left-3 pointer-events-none text-[#5D6B6B]">
              <FileText className="w-4 h-4" />
            </div>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Project portfolio size, active sites, or onboarding timeline..."
              rows={3}
              maxLength={2000}
              className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-[#D5E5E5] bg-[#F1F7F7] text-[#2C3636] placeholder:text-[#5D6B6B]/60 focus:outline-none focus:ring-1 focus:ring-[#B0D7D8] focus:border-[#5D6B6B]"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="w-full mt-2 inline-flex items-center justify-center space-x-2 px-4 py-2.5 rounded-xl bg-[#5D6B6B] hover:bg-[#4A5757] text-white font-bold text-xs shadow-xs transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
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

      <div className="mt-6 pt-5 border-t border-[#D5E5E5] text-center">
        <p className="text-xs text-[#5D6B6B]">
          Already have an active account?{' '}
          <button
            type="button"
            onClick={onSwitchToSignIn}
            className="font-semibold text-[#2C3636] hover:text-[#5D6B6B] hover:underline cursor-pointer"
          >
            Sign In
          </button>
        </p>
      </div>
    </div>
  );
};
