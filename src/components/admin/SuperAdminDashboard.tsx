import React, { useState, useEffect, useCallback } from 'react';
import { SitepointWordmark3D } from '../SitepointWordmark3D.tsx';
import {
  ShieldCheck,
  RefreshCw,
  LogOut,
  CheckCircle2,
  XCircle,
  Clock,
  Copy,
  Check,
  Link2,
  Building2,
  Mail,
  Phone,
  FileText,
  AlertCircle,
  Loader2,
  History,
  ClipboardCheck,
} from 'lucide-react';
import {
  AdminOnboardingCounts,
  ApproveOnboardingResponse,
  AuthSessionState,
  OnboardingAuditLogItem,
  OnboardingRequestItem,
  OnboardingRequestStatus,
  OnboardingTokenSummary,
} from '../../types/auth.ts';
import { adminApiFetch } from '../../lib/adminFetch.ts';
import { CompanyManagementPanel } from './CompanyManagementPanel.tsx';
import { PlatformAuditLogsPanel } from './PlatformAuditLogsPanel.tsx';
import { ThemeToggle } from '../../contexts/ThemeContext.tsx';

interface SuperAdminDashboardProps {
  authSession: AuthSessionState;
  onSignOut: () => void;
}

type AdminSection = 'onboarding' | 'companies' | 'audit-logs';
type FilterTab = 'all' | OnboardingRequestStatus;

const STATUS_LABEL: Record<OnboardingRequestStatus, string> = {
  pending: 'Pending Review',
  approved: 'Approved (Awaiting Setup)',
  rejected: 'Rejected',
  completed: 'Onboarded',
};

const STATUS_STYLE: Record<OnboardingRequestStatus, string> = {
  pending: 'bg-[#FDF6EC] border-[#F3D9B1] text-[#8E5B15]',
  approved: 'bg-[#FFF7ED] border-[#F97316] text-[#111827]',
  rejected: 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C]',
  completed: 'bg-[#ECF7F0] border-[#B9DFC5] text-[#26633D]',
};

export const SuperAdminDashboard: React.FC<SuperAdminDashboardProps> = ({
  authSession,
  onSignOut,
}) => {
  const [activeSection, setActiveSection] = useState<AdminSection>('onboarding');
  const [filter, setFilter] = useState<FilterTab>('all');
  const [requests, setRequests] = useState<OnboardingRequestItem[]>([]);
  const [counts, setCounts] = useState<AdminOnboardingCounts>({
    all: 0,
    pending: 0,
    approved: 0,
    rejected: 0,
    completed: 0,
  });
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detailRequest, setDetailRequest] = useState<OnboardingRequestItem | null>(null);
  const [detailTokens, setDetailTokens] = useState<OnboardingTokenSummary[]>([]);
  const [detailAuditLogs, setDetailAuditLogs] = useState<OnboardingAuditLogItem[]>([]);
  const [detailLoading, setDetailLoading] = useState<boolean>(false);

  const [actionBusy, setActionBusy] = useState<boolean>(false);
  const [generatedLinkData, setGeneratedLinkData] = useState<ApproveOnboardingResponse | null>(null);
  const [copiedUrl, setCopiedUrl] = useState<boolean>(false);

  const [showRejectBox, setShowRejectBox] = useState<boolean>(false);
  const [rejectionReason, setRejectionReason] = useState<string>('');

  const fetchRequests = useCallback(async (targetFilter: FilterTab = filter) => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminApiFetch(
        `/api/admin/onboarding/requests?status=${encodeURIComponent(targetFilter)}`,
        authSession
      );

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Failed to load company onboarding requests.');
        return;
      }

      const list: OnboardingRequestItem[] = data.requests || [];
      setRequests(list);
      if (data.counts) {
        setCounts(data.counts);
      }

      setSelectedId((prev) => {
        if (prev && list.some((item) => item.id === prev)) {
          return prev;
        }
        return list.length > 0 ? list[0].id : null;
      });
    } catch {
      setError('Network error loading onboarding requests.');
    } finally {
      setLoading(false);
    }
  }, [authSession, filter]);

  const fetchDetail = useCallback(async (requestId: string) => {
    setDetailLoading(true);
    try {
      const res = await adminApiFetch(
        `/api/admin/onboarding/requests/${encodeURIComponent(requestId)}`,
        authSession
      );
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.request) {
        setDetailRequest(data.request);
        setDetailTokens(data.tokens || []);
        setDetailAuditLogs(data.auditLogs || []);
      } else if (!res.ok) {
        setError(data.error || 'Failed to load onboarding request details.');
      }
    } catch {
      setError('Network error loading onboarding request details.');
    } finally {
      setDetailLoading(false);
    }
  }, [authSession]);

  useEffect(() => {
    fetchRequests(filter);
  }, [filter, fetchRequests]);

  useEffect(() => {
    if (selectedId) {
      setShowRejectBox(false);
      setRejectionReason('');
      fetchDetail(selectedId);
    } else {
      setDetailRequest(null);
      setDetailTokens([]);
      setDetailAuditLogs([]);
    }
  }, [selectedId, fetchDetail]);

  const handleApproveOrRegenerate = async (requestId: string, isRegenerate: boolean) => {
    setActionBusy(true);
    setError(null);
    setGeneratedLinkData(null);

    try {
      const endpoint = isRegenerate
        ? `/api/admin/onboarding/requests/${encodeURIComponent(requestId)}/regenerate-link`
        : `/api/admin/onboarding/requests/${encodeURIComponent(requestId)}/approve`;

      const res = await adminApiFetch(endpoint, authSession, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Failed to issue onboarding link.');
        return;
      }

      setGeneratedLinkData(data as ApproveOnboardingResponse);
      setCopiedUrl(false);
      await fetchRequests(filter);
      await fetchDetail(requestId);
    } catch {
      setError('Network error communicating with approval endpoint.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedId) return;
    const cleanReason = rejectionReason.trim();
    if (cleanReason.length < 3) {
      setError('Please enter a rejection reason (at least 3 characters).');
      return;
    }

    setActionBusy(true);
    setError(null);

    try {
      const res = await adminApiFetch(
        `/api/admin/onboarding/requests/${encodeURIComponent(selectedId)}/reject`,
        authSession,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ rejectionReason: cleanReason }),
        }
      );

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Failed to reject onboarding request.');
        return;
      }

      setShowRejectBox(false);
      setRejectionReason('');
      setGeneratedLinkData(null);
      await fetchRequests(filter);
      await fetchDetail(selectedId);
    } catch {
      setError('Network error rejecting request.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleCopyOnboardingUrl = async () => {
    if (!generatedLinkData?.onboardingUrl) return;
    try {
      await navigator.clipboard.writeText(generatedLinkData.onboardingUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2500);
    } catch {
      setCopiedUrl(false);
    }
  };

  const activeRequest = detailRequest || requests.find((r) => r.id === selectedId) || null;

  const tabs: { key: FilterTab; label: string; count: number }[] = [
    { key: 'all', label: 'All Requests', count: counts.all },
    { key: 'pending', label: 'Pending', count: counts.pending },
    { key: 'approved', label: 'Approved', count: counts.approved },
    { key: 'completed', label: 'Completed', count: counts.completed },
    { key: 'rejected', label: 'Rejected', count: counts.rejected },
  ];

  return (
    <div className="min-h-screen bg-[#F6F7F9] text-[#111827] flex flex-col font-sans antialiased">
      {/* Isolated Platform Super Admin Header */}
      <header className="bg-white border-b border-[#EAECEF] sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center space-x-2.5">
            <img
              src="/assets/logos/sitepoint-circular.png?v=2"
              alt="SITEPOINT"
              className="w-7 h-7 object-contain rounded-full shrink-0"
            />
            <SitepointWordmark3D size="sm" tone="auto" />
            <span className="text-[#EAECEF] hidden sm:inline">|</span>
            <span className="hidden sm:inline-flex items-center space-x-1.5 text-xs font-medium text-[#F97316]">
              <ShieldCheck className="w-3.5 h-3.5 text-[#F97316]" />
              <span>Platform Super Admin</span>
            </span>
          </div>

          <div className="flex items-center space-x-2 sm:space-x-3">
            <ThemeToggle />
            <div className="text-right hidden md:block">
              <p className="text-xs font-bold text-[#111827]">{authSession.user?.fullName || 'Super Admin'}</p>
              <p className="text-[11px] font-mono text-[#6B7280]">{authSession.user?.email}</p>
            </div>
            {activeSection === 'onboarding' && (
              <button
                type="button"
                onClick={() => fetchRequests(filter)}
                className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-[#F6F7F9] hover:bg-[#FFF7ED] border border-[#EAECEF] text-[#111827] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">Refresh</span>
              </button>
            )}
            <button
              type="button"
              onClick={onSignOut}
              className="sp-btn-danger inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-[#FEF2F2] border border-[#EAECEF] text-[#B91C1C] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </div>

        {/* Primary Super Admin Console Section Tabs */}
        <div className="border-t border-[#EAECEF] bg-[#F6F7F9]/70">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 flex items-center gap-1.5 py-1.5 overflow-x-auto">
            <button
              type="button"
              data-solid-active={activeSection === 'onboarding' ? 'true' : 'false'}
              onClick={() => setActiveSection('onboarding')}
              className={`sp-no-hover sp-nav-pill inline-flex items-center space-x-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                activeSection === 'onboarding'
                  ? 'bg-[#FFF7ED] dark:bg-[#F97316]/18 text-[#EA580C] dark:text-[#FB923C] border border-[#FED7AA] dark:border-[#F97316]/50'
                  : 'text-[#6B7280]'
              }`}
            >
              <ClipboardCheck className="w-3.5 h-3.5" />
              <span>Onboarding Requests</span>
              <span className="font-mono text-[11px] tabular-nums px-1.5 py-0.5 rounded bg-white border border-[#EAECEF] text-[#6B7280]">
                {counts.pending}
              </span>
            </button>
            <button
              type="button"
              data-solid-active={activeSection === 'companies' ? 'true' : 'false'}
              onClick={() => setActiveSection('companies')}
              className={`sp-no-hover sp-nav-pill inline-flex items-center space-x-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                activeSection === 'companies'
                  ? 'bg-[#FFF7ED] dark:bg-[#F97316]/18 text-[#EA580C] dark:text-[#FB923C] border border-[#FED7AA] dark:border-[#F97316]/50'
                  : 'text-[#6B7280]'
              }`}
            >
              <Building2 className="w-3.5 h-3.5" />
              <span>Companies</span>
            </button>
            <button
              type="button"
              data-solid-active={activeSection === 'audit-logs' ? 'true' : 'false'}
              onClick={() => setActiveSection('audit-logs')}
              className={`sp-no-hover sp-nav-pill inline-flex items-center space-x-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                activeSection === 'audit-logs'
                  ? 'bg-[#FFF7ED] dark:bg-[#F97316]/18 text-[#EA580C] dark:text-[#FB923C] border border-[#FED7AA] dark:border-[#F97316]/50'
                  : 'text-[#6B7280]'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              <span>Platform Audit Logs</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 space-y-5">
        {activeSection === 'companies' ? (
          <CompanyManagementPanel authSession={authSession} />
        ) : activeSection === 'audit-logs' ? (
          <PlatformAuditLogsPanel authSession={authSession} />
        ) : (
        <>
        {/* Top Summary & Filter Strip */}
        <div className="bg-white border border-[#EAECEF] rounded-lg p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h1 className="text-base font-extrabold text-[#111827] tracking-tight">
                Company Onboarding Governance
              </h1>
              <p className="text-xs text-[#6B7280] mt-0.5">
                Review access requests, verify legitimate construction organizations, and issue single-use 72-hour Boss onboarding links.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 border-t border-[#EAECEF] pt-3">
            {tabs.map((tab) => {
              const active = filter === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  data-solid-active={active ? 'true' : 'false'}
                  onClick={() => setFilter(tab.key)}
                  className={`sp-no-hover sp-nav-pill inline-flex items-center space-x-2 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                    active
                      ? 'bg-[#F97316] text-white'
                      : 'bg-[#F6F7F9] text-[#111827] border border-[#EAECEF]'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`font-mono text-[11px] tabular-nums px-1.5 py-0.5 rounded-md ${
                      active ? 'bg-white/20 text-white' : 'bg-white text-[#6B7280] border border-[#EAECEF]'
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {error && (
          <div className="p-3.5 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-xs flex items-start space-x-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {/* Newly Issued Single-Use Link Banner */}
        {generatedLinkData && (
          <div className="bg-white border border-[#F97316] rounded-lg p-5 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start space-x-2.5">
                <div className="w-8 h-8 rounded-lg bg-[#FFF7ED] border border-[#FED7AA] flex items-center justify-center shrink-0">
                  <Link2 className="w-4 h-4 text-[#6B7280]" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-[#111827]">
                    Single-Use Onboarding Link Ready — {generatedLinkData.request.companyName}
                  </h2>
                  <p className="text-xs text-[#6B7280] mt-0.5">
                    {generatedLinkData.message} Valid until{' '}
                    <span className="font-semibold text-[#111827]">
                      {new Date(generatedLinkData.expiresAt).toLocaleString()}
                    </span>
                    .
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setGeneratedLinkData(null)}
                className="text-xs text-[#6B7280] hover:text-[#111827] font-semibold cursor-pointer"
              >
                Dismiss
              </button>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <div className="flex-1 px-3 py-2 rounded-lg bg-[#F6F7F9] border border-[#EAECEF] font-mono text-xs text-[#111827] break-all select-all">
                {generatedLinkData.onboardingUrl}
              </div>
              <button
                type="button"
                onClick={handleCopyOnboardingUrl}
                className="inline-flex items-center justify-center space-x-1.5 px-4 py-2 rounded-lg bg-[#111827] hover:bg-[#EA580C] text-white text-xs font-bold shrink-0 cursor-pointer"
              >
                {copiedUrl ? <Check className="w-4 h-4 text-[#F97316]" /> : <Copy className="w-4 h-4" />}
                <span>{copiedUrl ? 'Copied' : 'Copy Link'}</span>
              </button>
            </div>

            <p className="text-[11px] text-[#6B7280]">
              Delivery note: Automated outbound email is not enabled in this environment. Send this link directly to{' '}
              <span className="font-mono font-semibold text-[#111827]">
                {generatedLinkData.request.businessEmail}
              </span>
              . This link cannot be viewed again once dismissed; if lost, use Regenerate Link.
            </p>
          </div>
        )}

        {/* Two-Column Request Queue + Detail Inspector */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Request List */}
          <div className="lg:col-span-7 bg-white border border-[#EAECEF] rounded-lg overflow-hidden">
            {loading && requests.length === 0 ? (
              <div className="p-10 text-center text-xs text-[#6B7280] flex flex-col items-center space-y-2">
                <Loader2 className="w-5 h-5 animate-spin" />
                <span>Loading onboarding requests...</span>
              </div>
            ) : requests.length === 0 ? (
              <div className="p-10 text-center text-xs text-[#6B7280]">
                No company onboarding requests match the selected filter.
              </div>
            ) : (
              <div className="divide-y divide-[#EAECEF]">
                {requests.map((item) => {
                  const isSelected = item.id === selectedId;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setSelectedId(item.id)}
                      className={`w-full text-left p-4 transition-colors cursor-pointer ${
                        isSelected ? 'bg-[#FFF7ED]/60' : 'hover:bg-[#F6F7F9]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center space-x-2">
                            <span className="text-sm font-bold text-[#111827] truncate">
                              {item.companyName}
                            </span>
                            <span className="text-[11px] font-mono text-[#6B7280] bg-[#F6F7F9] px-1.5 py-0.5 rounded border border-[#EAECEF]">
                              {item.requestedSlug}
                            </span>
                          </div>
                          <p className="text-xs text-[#6B7280] mt-1 truncate">
                            {item.bossFullName} · <span className="font-mono">{item.businessEmail}</span>
                          </p>
                          <p className="text-[11px] text-[#6B7280] mt-1">
                            Submitted {new Date(item.createdAt).toLocaleString()}
                          </p>
                        </div>

                        <div className="flex flex-col items-end gap-1.5 shrink-0">
                          <span
                            className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold ${
                              STATUS_STYLE[item.status]
                            }`}
                          >
                            {STATUS_LABEL[item.status]}
                          </span>
                          {item.latestToken && (
                            <span className="text-[10px] font-mono text-[#6B7280]">
                              Link: {item.latestToken.status}
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Detail Inspector */}
          <div className="lg:col-span-5 bg-white border border-[#EAECEF] rounded-lg p-5 space-y-5">
            {!activeRequest ? (
              <div className="py-10 text-center text-xs text-[#6B7280]">
                Select a request from the queue to inspect submission details, review history, and take action.
              </div>
            ) : (
              <>
                <div className="flex items-start justify-between gap-3 pb-4 border-b border-[#EAECEF]">
                  <div>
                    <div className="flex items-center space-x-2">
                      <Building2 className="w-4 h-4 text-[#6B7280]" />
                      <h2 className="text-base font-extrabold text-[#111827]">
                        {activeRequest.companyName}
                      </h2>
                    </div>
                    <p className="text-xs font-mono text-[#6B7280] mt-0.5">
                      Slug: {activeRequest.requestedSlug}
                    </p>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-md border text-[11px] font-semibold shrink-0 ${
                      STATUS_STYLE[activeRequest.status]
                    }`}
                  >
                    {STATUS_LABEL[activeRequest.status]}
                  </span>
                </div>

                {/* Contact & Submission Details */}
                <div className="space-y-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#6B7280]">Boss / Contact</span>
                    <span className="font-semibold text-[#111827]">{activeRequest.bossFullName}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#6B7280] inline-flex items-center space-x-1">
                      <Mail className="w-3.5 h-3.5" />
                      <span>Business Email</span>
                    </span>
                    <span className="font-mono font-semibold text-[#111827] break-all">
                      {activeRequest.businessEmail}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#6B7280] inline-flex items-center space-x-1">
                      <Phone className="w-3.5 h-3.5" />
                      <span>Phone</span>
                    </span>
                    <span className="text-[#111827]">{activeRequest.phoneNumber || 'Not provided'}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#6B7280]">Submitted</span>
                    <span className="text-[#111827]">{new Date(activeRequest.createdAt).toLocaleString()}</span>
                  </div>
                  {activeRequest.reviewedAt && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#6B7280]">Last Reviewed</span>
                      <span className="text-[#111827]">{new Date(activeRequest.reviewedAt).toLocaleString()}</span>
                    </div>
                  )}
                </div>

                {activeRequest.notes && (
                  <div className="p-3 rounded-lg bg-[#F6F7F9] border border-[#EAECEF] text-xs space-y-1">
                    <div className="flex items-center space-x-1.5 text-[#6B7280] font-semibold">
                      <FileText className="w-3.5 h-3.5" />
                      <span>Applicant Notes</span>
                    </div>
                    <p className="text-[#111827] leading-relaxed whitespace-pre-wrap">
                      {activeRequest.notes}
                    </p>
                  </div>
                )}

                {activeRequest.rejectionReason && (
                  <div className="p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs space-y-1">
                    <span className="font-bold text-[#B91C1C] block">Rejection Reason</span>
                    <p className="text-[#B91C1C] leading-relaxed">{activeRequest.rejectionReason}</p>
                  </div>
                )}

                {/* Decision Controls */}
                {(activeRequest.status === 'pending' || activeRequest.status === 'approved') && (
                  <div className="pt-2 border-t border-[#EAECEF] space-y-3">
                    <div className="flex flex-wrap gap-2">
                      {activeRequest.status === 'pending' && (
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={() => handleApproveOrRegenerate(activeRequest.id, false)}
                          className="flex-1 inline-flex items-center justify-center space-x-1.5 px-4 py-2.5 rounded-lg bg-[#111827] hover:bg-[#EA580C] text-white text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          <span>Approve &amp; Issue Link (72h)</span>
                        </button>
                      )}

                      {activeRequest.status === 'approved' && (
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={() => handleApproveOrRegenerate(activeRequest.id, true)}
                          className="flex-1 inline-flex items-center justify-center space-x-1.5 px-4 py-2.5 rounded-lg bg-[#111827] hover:bg-[#EA580C] text-white text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer"
                        >
                          <RefreshCw className="w-4 h-4" />
                          <span>Regenerate Link (72h)</span>
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => setShowRejectBox((v) => !v)}
                        className="inline-flex items-center justify-center space-x-1.5 px-4 py-2.5 rounded-lg bg-white hover:bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer"
                      >
                        <XCircle className="w-4 h-4" />
                        <span>{activeRequest.status === 'approved' ? 'Revoke & Reject' : 'Reject'}</span>
                      </button>
                    </div>

                    {showRejectBox && (
                      <form onSubmit={handleReject} className="p-3.5 rounded-lg bg-[#FEF2F2] border border-[#FECACA] space-y-2.5">
                        <label className="block text-xs font-bold text-[#B91C1C]">
                          Rejection Reason (Required)
                        </label>
                        <textarea
                          value={rejectionReason}
                          onChange={(e) => setRejectionReason(e.target.value)}
                          placeholder="Provide a clear reason recorded in the review log..."
                          rows={2}
                          required
                          className="w-full px-3 py-2 text-xs rounded-lg border border-[#FECACA] bg-white text-[#111827] focus:outline-none focus:ring-1 focus:ring-[#B91C1C]"
                        />
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setShowRejectBox(false)}
                            className="px-3 py-1.5 rounded-lg bg-white border border-[#EAECEF] text-xs font-semibold text-[#6B7280] cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="submit"
                            disabled={actionBusy}
                            className="px-3 py-1.5 rounded-lg bg-[#B91C1C] hover:bg-[#A63A23] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                          >
                            Confirm Rejection
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                )}

                {/* Token History & Audit Log */}
                <div className="pt-3 border-t border-[#EAECEF] space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold text-[#111827] inline-flex items-center space-x-1.5">
                      <History className="w-3.5 h-3.5 text-[#6B7280]" />
                      <span>Onboarding Tokens &amp; Audit History</span>
                    </h3>
                    {detailLoading && <Loader2 className="w-3.5 h-3.5 animate-spin text-[#6B7280]" />}
                  </div>

                  {detailTokens.length > 0 && (
                    <div className="space-y-1.5">
                      {detailTokens.map((tok) => (
                        <div
                          key={tok.id}
                          className="p-2.5 rounded-lg bg-[#F6F7F9] border border-[#EAECEF] text-[11px] flex items-center justify-between gap-2"
                        >
                          <div>
                            <span className="font-semibold text-[#111827] uppercase">{tok.status}</span>
                            <span className="text-[#6B7280] block">
                              Expires {new Date(tok.expiresAt).toLocaleString()}
                            </span>
                          </div>
                          <div className="text-right text-[#6B7280]">
                            {tok.usedAt
                              ? `Used ${new Date(tok.usedAt).toLocaleString()}`
                              : tok.revokedAt
                              ? `Revoked ${new Date(tok.revokedAt).toLocaleString()}`
                              : `Issued ${new Date(tok.createdAt).toLocaleString()}`}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {detailAuditLogs.length > 0 && (
                    <div className="space-y-1.5 max-h-48 overflow-y-auto">
                      {detailAuditLogs.map((log) => (
                        <div
                          key={log.id}
                          className="px-2.5 py-2 rounded-lg bg-white border border-[#EAECEF] text-[11px] flex items-center justify-between gap-2"
                        >
                          <span className="font-mono font-semibold text-[#111827]">{log.action}</span>
                          <span className="text-[#6B7280] shrink-0">
                            {new Date(log.createdAt).toLocaleString()}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
        </>
        )}
      </main>
    </div>
  );
};
