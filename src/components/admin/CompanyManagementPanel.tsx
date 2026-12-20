import React, { useState, useEffect, useCallback } from 'react';
import {
  Building2,
  Search,
  RefreshCw,
  Users,
  MapPin,
  ShieldAlert,
  Archive,
  RotateCcw,
  CheckCircle2,
  AlertCircle,
  Loader2,
  History,
  UserCheck,
  Calendar,
} from 'lucide-react';
import {
  AdminCompanyCounts,
  AdminCompanyDetailResponse,
  AdminCompanyListItem,
  AdminCompanyStatus,
  AuthSessionState,
  CompanyStatus,
  UpdateCompanyStatusResponse,
} from '../../types/auth.ts';
import { adminApiFetch } from '../../lib/adminFetch.ts';

interface CompanyManagementPanelProps {
  authSession: AuthSessionState;
}

type CompanyFilterTab = 'all' | AdminCompanyStatus;

function resolveAdminDisplayStatus(status: unknown): AdminCompanyStatus {
  if (status === 'active' || status === 'suspended' || status === 'archived') {
    return status;
  }
  return 'unknown';
}

const COMPANY_STATUS_LABEL: Record<AdminCompanyStatus, string> = {
  active: 'Active',
  suspended: 'Suspended',
  archived: 'Archived',
  unknown: 'Unknown / Invalid Status',
};

const COMPANY_STATUS_STYLE: Record<AdminCompanyStatus, string> = {
  active: 'bg-[#ECF7F0] border-[#B9DFC5] text-[#26633D]',
  suspended: 'bg-[#FDF6EC] border-[#F3D9B1] text-[#8E5B15]',
  archived: 'bg-[#F6F7F9] border-[#EAECEF] text-[#6B7280]',
  unknown: 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C]',
};

const ROLE_LABEL: Record<string, string> = {
  boss: 'Company Boss',
  project_manager: 'Project Manager',
  site_engineer: 'Site Engineer',
};

const AUDIT_ACTION_STYLE: Record<string, string> = {
  COMPANY_SUSPENDED: 'bg-[#FDF6EC] border-[#F3D9B1] text-[#8E5B15]',
  COMPANY_ARCHIVED: 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C]',
  COMPANY_REACTIVATED: 'bg-[#ECF7F0] border-[#B9DFC5] text-[#26633D]',
  COMPANY_RESTORED: 'bg-[#FFF7ED] border-[#F97316] text-[#111827]',
};

interface PendingTransition {
  targetStatus: CompanyStatus;
  title: string;
  actionLabel: string;
  impactDescription: string;
  requiresSlugConfirmation: boolean;
  tone: 'warning' | 'danger' | 'primary';
}

export const CompanyManagementPanel: React.FC<CompanyManagementPanelProps> = ({ authSession }) => {
  const [statusFilter, setStatusFilter] = useState<CompanyFilterTab>('all');
  const [searchInput, setSearchInput] = useState<string>('');
  const [appliedSearch, setAppliedSearch] = useState<string>('');

  const [companies, setCompanies] = useState<AdminCompanyListItem[]>([]);
  const [counts, setCounts] = useState<AdminCompanyCounts>({
    all: 0,
    active: 0,
    suspended: 0,
    archived: 0,
    unknown: 0,
  });
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<AdminCompanyDetailResponse | null>(null);
  const [detailLoading, setDetailLoading] = useState<boolean>(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  const [pendingTransition, setPendingTransition] = useState<PendingTransition | null>(null);
  const [transitionReason, setTransitionReason] = useState<string>('');
  const [slugConfirmation, setSlugConfirmation] = useState<string>('');
  const [actionBusy, setActionBusy] = useState<boolean>(false);

  // Debounce search query smoothly
  useEffect(() => {
    const timer = setTimeout(() => {
      setAppliedSearch(searchInput.trim());
    }, 220);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const fetchCompanies = useCallback(
    async (targetStatus: CompanyFilterTab = statusFilter, targetSearch: string = appliedSearch) => {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams();
        params.set('status', targetStatus);
        if (targetSearch) {
          params.set('search', targetSearch);
        }

        const res = await adminApiFetch(`/api/admin/companies?${params.toString()}`, authSession);
        const data = await res.json().catch(() => ({}));

        if (!res.ok) {
          setError(data.error || 'Failed to load companies.');
          return;
        }

        const list: AdminCompanyListItem[] = data.companies || [];
        setCompanies(list);
        if (data.counts) {
          setCounts({
            all: data.counts.all ?? 0,
            active: data.counts.active ?? 0,
            suspended: data.counts.suspended ?? 0,
            archived: data.counts.archived ?? 0,
            unknown: data.counts.unknown ?? 0,
          });
        }

        setSelectedId((prev) => {
          if (prev && list.some((c) => c.id === prev)) return prev;
          return list.length > 0 ? list[0].id : null;
        });
      } catch {
        setError('Network error loading companies.');
      } finally {
        setLoading(false);
      }
    },
    [authSession, statusFilter, appliedSearch]
  );

  const fetchCompanyDetail = useCallback(
    async (companyId: string) => {
      setDetailLoading(true);
      setDetailError(null);
      try {
        const res = await adminApiFetch(
          `/api/admin/companies/${encodeURIComponent(companyId)}`,
          authSession
        );
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setDetailError(data.error || 'Failed to load company details.');
          return;
        }
        setDetail(data as AdminCompanyDetailResponse);
      } catch {
        setDetailError('Network error loading company details.');
      } finally {
        setDetailLoading(false);
      }
    },
    [authSession]
  );

  useEffect(() => {
    fetchCompanies(statusFilter, appliedSearch);
  }, [statusFilter, appliedSearch, fetchCompanies]);

  useEffect(() => {
    setPendingTransition(null);
    setTransitionReason('');
    setSlugConfirmation('');
    if (selectedId) {
      fetchCompanyDetail(selectedId);
    } else {
      setDetail(null);
    }
  }, [selectedId, fetchCompanyDetail]);

  const activeCompanySummary = companies.find((c) => c.id === selectedId) || null;
  const activeCompany = detail?.company || activeCompanySummary;
  const activeDisplayStatus: AdminCompanyStatus | null = activeCompany
    ? resolveAdminDisplayStatus(activeCompany.status)
    : null;

  const openTransitionDialog = (targetStatus: CompanyStatus) => {
    if (!activeCompany || activeDisplayStatus === 'unknown') return;
    setError(null);
    setSuccessNotice(null);
    setTransitionReason('');
    setSlugConfirmation('');

    if (targetStatus === 'suspended') {
      setPendingTransition({
        targetStatus: 'suspended',
        title: `Suspend ${activeCompany.name}`,
        actionLabel: 'Confirm Suspension',
        impactDescription:
          'Suspending immediately blocks all Boss, Project Manager, and Site Engineer API and RLS access. Zero company records are deleted and the company can be reactivated at any time.',
        requiresSlugConfirmation: true,
        tone: 'warning',
      });
    } else if (targetStatus === 'archived') {
      setPendingTransition({
        targetStatus: 'archived',
        title: `Archive ${activeCompany.name}`,
        actionLabel: 'Confirm Archive',
        impactDescription:
          'Archiving disables all tenant access and records immutable archive metadata. Zero data is deleted; the company can only be restored directly to Active status.',
        requiresSlugConfirmation: true,
        tone: 'danger',
      });
    } else {
      const isRestore = activeDisplayStatus === 'archived';
      setPendingTransition({
        targetStatus: 'active',
        title: isRestore ? `Restore ${activeCompany.name}` : `Reactivate ${activeCompany.name}`,
        actionLabel: isRestore ? 'Confirm Restore to Active' : 'Confirm Reactivation',
        impactDescription: isRestore
          ? 'Restoring returns this company from archived to active status, clears archive flags, and restores tenant access for active members.'
          : 'Reactivating immediately restores workspace and API access for all active Boss, Project Manager, and Site Engineer members.',
        requiresSlugConfirmation: false,
        tone: 'primary',
      });
    }
  };

  const handleSubmitStatusChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCompany || !pendingTransition || activeDisplayStatus === 'unknown') return;

    const cleanReason = transitionReason.trim();
    if (cleanReason.length < 3 || cleanReason.length > 1000) {
      setError('A clear administrative reason (3 to 1000 characters) is required.');
      return;
    }

    if (
      pendingTransition.requiresSlugConfirmation &&
      slugConfirmation.trim().toLowerCase() !== activeCompany.slug.toLowerCase()
    ) {
      setError(`Type the company slug "${activeCompany.slug}" to confirm this lifecycle change.`);
      return;
    }

    setActionBusy(true);
    setError(null);
    setSuccessNotice(null);

    try {
      const res = await adminApiFetch(
        `/api/admin/companies/${encodeURIComponent(activeCompany.id)}/status`,
        authSession,
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            status: pendingTransition.targetStatus,
            reason: cleanReason,
          }),
        }
      );

      const data = (await res.json().catch(() => ({}))) as Partial<UpdateCompanyStatusResponse> & {
        error?: string;
      };

      if (!res.ok) {
        setError(data.error || 'Failed to update company lifecycle status.');
        return;
      }

      setSuccessNotice(data.message || 'Company lifecycle status updated.');
      setPendingTransition(null);
      setTransitionReason('');
      setSlugConfirmation('');

      await fetchCompanies(statusFilter, appliedSearch);
      await fetchCompanyDetail(activeCompany.id);
    } catch {
      setError('Network error communicating with company lifecycle endpoint.');
    } finally {
      setActionBusy(false);
    }
  };

  const filterTabs: { key: CompanyFilterTab; label: string; count: number }[] = [
    { key: 'all', label: 'All Companies', count: counts.all },
    { key: 'active', label: 'Active', count: counts.active },
    { key: 'suspended', label: 'Suspended', count: counts.suspended },
    { key: 'archived', label: 'Archived', count: counts.archived },
    ...(counts.unknown > 0
      ? [{ key: 'unknown' as CompanyFilterTab, label: 'Unknown / Invalid', count: counts.unknown }]
      : []),
  ];

  return (
    <div className="space-y-5">
      {/* Governance Header, Status Tabs & Search */}
      <div className="bg-white border border-[#EAECEF] rounded-lg p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h1 className="text-base font-extrabold text-[#111827] tracking-tight">
              Organization Lifecycle Management
            </h1>
            <p className="text-xs text-[#6B7280] mt-0.5">
              Inspect onboarded construction companies, review members and audit trails, and enforce active, suspended, or archived states.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative flex-1 md:w-64">
              <Search className="w-3.5 h-3.5 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search name, slug, or owner..."
                aria-label="Search companies"
                className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-[#F6F7F9] border border-[#EAECEF] text-xs text-[#111827] placeholder-[#6B7280] focus:outline-none focus:bg-white focus:border-[#6B7280]"
              />
            </div>
            <button
              type="button"
              onClick={() => {
                fetchCompanies(statusFilter, appliedSearch);
                if (selectedId) fetchCompanyDetail(selectedId);
              }}
              className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-[#F6F7F9] hover:bg-[#FFF7ED] border border-[#EAECEF] text-[#111827] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-2 border-t border-[#EAECEF] pt-3">
          {filterTabs.map((tab) => {
            const isActive = statusFilter === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                data-solid-active={isActive ? 'true' : 'false'}
                onClick={() => setStatusFilter(tab.key)}
                className={`sp-no-hover sp-nav-pill inline-flex items-center space-x-2 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'bg-[#F97316] text-white'
                    : 'bg-[#F6F7F9] text-[#111827] border border-[#EAECEF]'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`font-mono text-[11px] tabular-nums px-1.5 py-0.5 rounded-md ${
                    isActive ? 'bg-white/20 text-white' : 'bg-white text-[#6B7280] border border-[#EAECEF]'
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

      {successNotice && (
        <div className="p-3.5 rounded-lg bg-[#ECF7F0] border border-[#B9DFC5] text-[#26633D] text-xs flex items-start justify-between gap-2">
          <div className="flex items-start space-x-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{successNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setSuccessNotice(null)}
            className="text-[11px] font-bold hover:underline cursor-pointer shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Two-Column Directory + Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Company Directory */}
        <div className="lg:col-span-7 bg-white border border-[#EAECEF] rounded-lg overflow-hidden">
          {loading && companies.length === 0 ? (
            <div className="divide-y divide-[#EAECEF]">
              {[0, 1, 2].map((idx) => (
                <div key={idx} className="p-4 animate-pulse space-y-2">
                  <div className="h-4 w-48 bg-[#FFF7ED] rounded" />
                  <div className="h-3 w-64 bg-[#F6F7F9] rounded" />
                </div>
              ))}
            </div>
          ) : companies.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <Building2 className="w-6 h-6 text-[#6B7280] mx-auto opacity-60" />
              <p className="text-xs font-semibold text-[#111827]">No companies match the current filter.</p>
              <p className="text-[11px] text-[#6B7280]">
                Try clearing your search query or switching to All Companies.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#EAECEF]">
              {companies.map((company) => {
                const isSelected = company.id === selectedId;
                return (
                  <button
                    key={company.id}
                    type="button"
                    onClick={() => setSelectedId(company.id)}
                    className={`w-full text-left p-4 transition-colors cursor-pointer ${
                      isSelected ? 'bg-[#FFF7ED]/60' : 'hover:bg-[#F6F7F9]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center flex-wrap gap-2">
                          <span className="text-sm font-bold text-[#111827] truncate">
                            {company.name}
                          </span>
                          <span className="text-[11px] font-mono text-[#6B7280] bg-[#F6F7F9] px-1.5 py-0.5 rounded border border-[#EAECEF]">
                            {company.slug}
                          </span>
                        </div>

                        <p className="text-xs text-[#6B7280] truncate">
                          Owner:{' '}
                          <span className="font-semibold text-[#111827]">
                            {company.owner?.fullName || 'Unassigned'}
                          </span>
                          {company.owner?.loginIdentifier ? (
                            <>
                              {' '}· <span className="font-mono text-[11px]">{company.owner.loginIdentifier}</span>
                            </>
                          ) : null}
                        </p>

                        <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#6B7280] pt-0.5">
                          <span className="inline-flex items-center space-x-1 font-mono tabular-nums">
                            <Users className="w-3 h-3" />
                            <span>
                              {company.activeMemberCount}/{company.memberCount} members
                            </span>
                          </span>
                          <span className="inline-flex items-center space-x-1 font-mono tabular-nums">
                            <MapPin className="w-3 h-3" />
                            <span>
                              {company.activeSiteCount}/{company.siteCount} sites
                            </span>
                          </span>
                          <span className="inline-flex items-center space-x-1 font-mono tabular-nums">
                            <Calendar className="w-3 h-3" />
                            <span>Created {new Date(company.createdAt).toLocaleDateString()}</span>
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-col items-end gap-1.5 shrink-0">
                        {(() => {
                          const displayStatus = resolveAdminDisplayStatus(company.status);
                          return (
                            <span
                              className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold ${
                                COMPANY_STATUS_STYLE[displayStatus]
                              }`}
                            >
                              {COMPANY_STATUS_LABEL[displayStatus]}
                            </span>
                          );
                        })()}
                        {company.statusUpdatedAt && (
                          <span className="text-[10px] font-mono tabular-nums text-[#6B7280]">
                            Updated {new Date(company.statusUpdatedAt).toLocaleDateString()}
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

        {/* Company Detail & Lifecycle Action Inspector */}
        <div className="lg:col-span-5 bg-white border border-[#EAECEF] rounded-lg p-5 space-y-5">
          {!activeCompany ? (
            <div className="py-10 text-center text-xs text-[#6B7280]">
              Select a company from the directory to view lifecycle metadata, team members, and audit history.
            </div>
          ) : (
            <>
              {/* Header */}
              <div className="flex items-start justify-between gap-3 pb-4 border-b border-[#EAECEF]">
                <div className="min-w-0">
                  <div className="flex items-center space-x-2">
                    <Building2 className="w-4 h-4 text-[#6B7280] shrink-0" />
                    <h2 className="text-base font-extrabold text-[#111827] truncate">
                      {activeCompany.name}
                    </h2>
                  </div>
                  <p className="text-xs font-mono text-[#6B7280] mt-0.5">
                    Slug: {activeCompany.slug}
                  </p>
                  <p className="text-[10px] font-mono text-[#6B7280] mt-0.5 break-all">
                    ID: {activeCompany.id}
                  </p>
                </div>
                {activeDisplayStatus && (
                  <span
                    className={`px-2.5 py-1 rounded-md border text-[11px] font-semibold shrink-0 ${
                      COMPANY_STATUS_STYLE[activeDisplayStatus]
                    }`}
                  >
                    {COMPANY_STATUS_LABEL[activeDisplayStatus]}
                  </span>
                )}
              </div>

              {detailError && (
                <div className="p-2.5 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-xs">
                  {detailError}
                </div>
              )}

              {/* Structured Metadata Grid */}
              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#6B7280]">Created</span>
                  <span className="font-mono tabular-nums text-[#111827]">
                    {new Date(activeCompany.createdAt).toLocaleString()}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#6B7280]">Primary Owner (Boss)</span>
                  <span className="font-semibold text-[#111827] text-right">
                    {detail?.owner?.fullName || activeCompanySummary?.owner?.fullName || 'Not assigned'}
                  </span>
                </div>
                {(detail?.owner?.loginIdentifier || activeCompanySummary?.owner?.loginIdentifier) && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#6B7280]">Owner Identifier</span>
                    <span className="font-mono text-[11px] text-[#111827] break-all text-right">
                      {detail?.owner?.loginIdentifier || activeCompanySummary?.owner?.loginIdentifier}
                    </span>
                  </div>
                )}
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#6B7280]">Construction Sites</span>
                  <span className="font-mono tabular-nums text-[#111827]">
                    {detail
                      ? `${detail.sitesSummary.active} active / ${detail.sitesSummary.total} total`
                      : `${activeCompanySummary?.activeSiteCount ?? 0} active / ${activeCompanySummary?.siteCount ?? 0} total`}
                  </span>
                </div>
                {activeCompany.statusUpdatedAt && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#6B7280]">Status Updated</span>
                    <span className="font-mono tabular-nums text-[#111827] text-right">
                      {new Date(activeCompany.statusUpdatedAt).toLocaleString()}
                    </span>
                  </div>
                )}
                {activeCompany.statusUpdatedByAdmin && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#6B7280]">Updated By</span>
                    <span className="text-[#111827] font-mono text-[11px] text-right">
                      {activeCompany.statusUpdatedByAdmin.email}
                    </span>
                  </div>
                )}
                {activeCompany.archivedAt && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#6B7280]">Archived At</span>
                    <span className="font-mono tabular-nums text-[#111827]">
                      {new Date(activeCompany.archivedAt).toLocaleString()}
                    </span>
                  </div>
                )}
              </div>

              {(activeCompany.statusReason || activeCompany.archiveReason) && (
                <div className="p-3 rounded-lg bg-[#F6F7F9] border border-[#EAECEF] text-xs space-y-1">
                  <span className="text-[11px] font-bold text-[#6B7280] block">
                    {activeCompany.status === 'archived' ? 'Archive Reason' : 'Latest Lifecycle Reason'}
                  </span>
                  <p className="text-[#111827] leading-relaxed">
                    {activeCompany.status === 'archived'
                      ? activeCompany.archiveReason || activeCompany.statusReason
                      : activeCompany.statusReason}
                  </p>
                </div>
              )}

              {/* Lifecycle Controls (Matches Migration 00020 State Machine) */}
              <div className="pt-3 border-t border-[#EAECEF] space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold text-[#111827]">Lifecycle Controls</h3>
                  <span className="text-[10px] font-mono text-[#6B7280]">
                    Non-destructive · Audited
                  </span>
                </div>

                <div className="flex flex-wrap gap-2">
                  {activeDisplayStatus === 'active' && (
                    <>
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => openTransitionDialog('suspended')}
                        className="flex-1 inline-flex items-center justify-center space-x-1.5 px-3.5 py-2 rounded-lg bg-[#FDF6EC] hover:bg-[#FAECD4] border border-[#F3D9B1] text-[#8E5B15] text-xs font-bold transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                      >
                        <ShieldAlert className="w-3.5 h-3.5" />
                        <span>Suspend Company</span>
                      </button>
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => openTransitionDialog('archived')}
                        className="flex-1 inline-flex items-center justify-center space-x-1.5 px-3.5 py-2 rounded-lg bg-white hover:bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-xs font-bold transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                      >
                        <Archive className="w-3.5 h-3.5" />
                        <span>Archive Company</span>
                      </button>
                    </>
                  )}

                  {activeDisplayStatus === 'suspended' && (
                    <>
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => openTransitionDialog('active')}
                        className="flex-1 inline-flex items-center justify-center space-x-1.5 px-3.5 py-2 rounded-lg bg-[#111827] hover:bg-[#EA580C] text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Reactivate Company</span>
                      </button>
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => openTransitionDialog('archived')}
                        className="flex-1 inline-flex items-center justify-center space-x-1.5 px-3.5 py-2 rounded-lg bg-white hover:bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-xs font-bold transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                      >
                        <Archive className="w-3.5 h-3.5" />
                        <span>Archive Company</span>
                      </button>
                    </>
                  )}

                  {activeDisplayStatus === 'archived' && (
                    <div className="w-full space-y-2">
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => openTransitionDialog('active')}
                        className="w-full inline-flex items-center justify-center space-x-1.5 px-3.5 py-2 rounded-lg bg-[#111827] hover:bg-[#EA580C] text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Restore to Active</span>
                      </button>
                      <p className="text-[11px] text-[#6B7280]">
                        Archived organizations must be restored to Active before any suspension state can be applied.
                      </p>
                    </div>
                  )}

                  {activeDisplayStatus === 'unknown' && (
                    <div className="w-full p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-xs space-y-1">
                      <div className="flex items-center space-x-1.5 font-bold">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                        <span>Unknown / Invalid Status — Lifecycle Actions Disabled</span>
                      </div>
                      <p className="text-[11px] leading-relaxed text-[#8E3524]">
                        This organization has a missing or unrecognized lifecycle status. All lifecycle transitions are disabled and tenant access remains blocked (fail-closed) until the database record is verified.
                      </p>
                    </div>
                  )}
                </div>

                {/* Inline Confirmation Form */}
                {pendingTransition && activeDisplayStatus !== 'unknown' && (
                  <form
                    onSubmit={handleSubmitStatusChange}
                    className={`p-4 rounded-lg border space-y-3 ${
                      pendingTransition.tone === 'danger'
                        ? 'bg-[#FEF2F2] border-[#FECACA]'
                        : pendingTransition.tone === 'warning'
                        ? 'bg-[#FDF6EC] border-[#F3D9B1]'
                        : 'bg-[#FFF7ED] border-[#F97316]'
                    }`}
                  >
                    <div>
                      <h4 className="text-xs font-extrabold text-[#111827]">
                        {pendingTransition.title}
                      </h4>
                      <p className="text-[11px] text-[#6B7280] mt-1 leading-relaxed">
                        {pendingTransition.impactDescription}
                      </p>
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center justify-between">
                        <label className="text-[11px] font-bold text-[#111827]">
                          Audit Reason (Required)
                        </label>
                        <span className="text-[10px] font-mono tabular-nums text-[#6B7280]">
                          {transitionReason.trim().length}/1000
                        </span>
                      </div>
                      <textarea
                        value={transitionReason}
                        onChange={(e) => setTransitionReason(e.target.value)}
                        rows={2}
                        maxLength={1000}
                        required
                        placeholder="State the operational, billing, or compliance reason for this lifecycle action..."
                        className="w-full px-3 py-2 text-xs rounded-lg border border-[#EAECEF] bg-white text-[#111827] focus:outline-none focus:border-[#6B7280]"
                      />
                    </div>

                    {pendingTransition.requiresSlugConfirmation && (
                      <div className="space-y-1">
                        <label className="block text-[11px] font-bold text-[#111827]">
                          Type <span className="font-mono text-[#B91C1C]">{activeCompany.slug}</span> to confirm
                        </label>
                        <input
                          type="text"
                          value={slugConfirmation}
                          onChange={(e) => setSlugConfirmation(e.target.value)}
                          placeholder={activeCompany.slug}
                          required
                          className="w-full px-3 py-1.5 text-xs font-mono rounded-lg border border-[#EAECEF] bg-white text-[#111827] focus:outline-none focus:border-[#6B7280]"
                        />
                      </div>
                    )}

                    <div className="flex items-center justify-end gap-2 pt-1">
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => setPendingTransition(null)}
                        className="px-3 py-1.5 rounded-lg bg-white border border-[#EAECEF] text-xs font-semibold text-[#6B7280] cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={actionBusy}
                        className={`inline-flex items-center space-x-1.5 px-3.5 py-1.5 rounded-lg text-white text-xs font-bold cursor-pointer disabled:opacity-50 ${
                          pendingTransition.tone === 'danger'
                            ? 'bg-[#B91C1C] hover:bg-[#A63A23]'
                            : pendingTransition.tone === 'warning'
                            ? 'bg-[#8E5B15] hover:bg-[#734910]'
                            : 'bg-[#111827] hover:bg-[#EA580C]'
                        }`}
                      >
                        {actionBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                        <span>{pendingTransition.actionLabel}</span>
                      </button>
                    </div>
                  </form>
                )}
              </div>

              {/* Associated Members */}
              <div className="pt-3 border-t border-[#EAECEF] space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold text-[#111827] inline-flex items-center space-x-1.5">
                    <UserCheck className="w-3.5 h-3.5 text-[#6B7280]" />
                    <span>Associated Users ({detail?.members.length ?? 0})</span>
                  </h3>
                  {detailLoading && <Loader2 className="w-3.5 h-3.5 animate-spin text-[#6B7280]" />}
                </div>

                {detail && detail.members.length === 0 ? (
                  <p className="text-[11px] text-[#6B7280]">No company members recorded.</p>
                ) : (
                  <div className="space-y-1.5 max-h-44 overflow-y-auto">
                    {(detail?.members || []).map((member) => (
                      <div
                        key={member.id}
                        className="px-3 py-2 rounded-lg bg-[#F6F7F9] border border-[#EAECEF] text-[11px] flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="font-bold text-[#111827] truncate">{member.fullName}</p>
                          <p className="font-mono text-[10px] text-[#6B7280] truncate">
                            {member.loginIdentifier}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <span className="font-semibold text-[#111827] block">
                            {ROLE_LABEL[member.role] || member.role}
                          </span>
                          <span className="font-mono text-[10px] text-[#6B7280] uppercase">
                            {member.status}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Company Audit History */}
              <div className="pt-3 border-t border-[#EAECEF] space-y-2.5">
                <h3 className="text-xs font-bold text-[#111827] inline-flex items-center space-x-1.5">
                  <History className="w-3.5 h-3.5 text-[#6B7280]" />
                  <span>Company Audit History ({detail?.auditLogs.length ?? 0})</span>
                </h3>

                {detail && detail.auditLogs.length === 0 ? (
                  <p className="text-[11px] text-[#6B7280]">
                    No lifecycle status transitions logged for this company yet.
                  </p>
                ) : (
                  <div className="space-y-2 max-h-56 overflow-y-auto">
                    {(detail?.auditLogs || []).map((log) => {
                      const reason =
                        typeof log.metadata?.reason === 'string' ? log.metadata.reason : null;
                      const prevStatus =
                        typeof log.metadata?.previous_status === 'string'
                          ? log.metadata.previous_status
                          : null;
                      const nextStatus =
                        typeof log.metadata?.new_status === 'string'
                          ? log.metadata.new_status
                          : null;

                      return (
                        <div
                          key={log.id}
                          className="p-2.5 rounded-lg bg-white border border-[#EAECEF] text-[11px] space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`px-1.5 py-0.5 rounded border font-mono text-[10px] font-semibold ${
                                AUDIT_ACTION_STYLE[log.action] ||
                                'bg-[#F6F7F9] border-[#EAECEF] text-[#111827]'
                              }`}
                            >
                              {log.action}
                            </span>
                            <span className="font-mono tabular-nums text-[10px] text-[#6B7280] shrink-0">
                              {new Date(log.createdAt).toLocaleString()}
                            </span>
                          </div>
                          {prevStatus && nextStatus && (
                            <p className="font-mono text-[10px] text-[#6B7280]">
                              {prevStatus} -&gt; {nextStatus}
                            </p>
                          )}
                          {reason && <p className="text-[#111827] leading-snug">{reason}</p>}
                          {log.actorAdmin && (
                            <p className="text-[10px] text-[#6B7280] font-mono">
                              By {log.actorAdmin.fullName} ({log.actorAdmin.email})
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
