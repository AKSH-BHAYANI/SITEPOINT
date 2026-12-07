import React, { useState, useEffect, useCallback } from 'react';
import {
  History,
  RefreshCw,
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Filter,
} from 'lucide-react';
import { AuthSessionState, PlatformAuditLogItem } from '../../types/auth.ts';
import { adminApiFetch } from '../../lib/adminFetch.ts';

interface PlatformAuditLogsPanelProps {
  authSession: AuthSessionState;
}

const PAGE_SIZE = 25;

const ACTION_OPTIONS = [
  { value: 'all', label: 'All Actions' },
  { value: 'COMPANY_SUSPENDED', label: 'Company Suspended' },
  { value: 'COMPANY_ARCHIVED', label: 'Company Archived' },
  { value: 'COMPANY_REACTIVATED', label: 'Company Reactivated' },
  { value: 'COMPANY_RESTORED', label: 'Company Restored' },
  { value: 'ONBOARDING_REQUEST_APPROVED', label: 'Onboarding Approved' },
  { value: 'ONBOARDING_LINK_REGENERATED', label: 'Onboarding Link Regenerated' },
  { value: 'ONBOARDING_REQUEST_REJECTED', label: 'Onboarding Rejected' },
  { value: 'COMPANY_ONBOARDING_COMPLETED', label: 'Onboarding Completed' },
  { value: 'SUPER_ADMIN_LOGIN_SUCCESS', label: 'Super Admin Login' },
  { value: 'SUPER_ADMIN_LOGIN_FAILED', label: 'Super Admin Failed Login' },
  { value: 'SUPER_ADMIN_LOGOUT', label: 'Super Admin Logout' },
];

const TARGET_OPTIONS = [
  { value: 'all', label: 'All Targets' },
  { value: 'company', label: 'Companies' },
  { value: 'onboarding_request', label: 'Onboarding Requests' },
  { value: 'super_admin_auth', label: 'Super Admin Auth' },
];

const ACTION_STYLE: Record<string, string> = {
  COMPANY_SUSPENDED: 'bg-[#FDF6EC] border-[#F3D9B1] text-[#8E5B15]',
  COMPANY_ARCHIVED: 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C]',
  COMPANY_REACTIVATED: 'bg-[#ECF7F0] border-[#B9DFC5] text-[#26633D]',
  COMPANY_RESTORED: 'bg-[#EEF2FF] border-[#4F46E5] text-[#111827]',
  ONBOARDING_REQUEST_REJECTED: 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C]',
  ONBOARDING_REQUEST_APPROVED: 'bg-[#EEF2FF] border-[#4F46E5] text-[#111827]',
  COMPANY_ONBOARDING_COMPLETED: 'bg-[#ECF7F0] border-[#B9DFC5] text-[#26633D]',
  SUPER_ADMIN_LOGIN_SUCCESS: 'bg-[#ECF7F0] border-[#B9DFC5] text-[#26633D]',
  SUPER_ADMIN_LOGIN_FAILED: 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C]',
  SUPER_ADMIN_LOGOUT: 'bg-[#F6F7F9] border-[#EAECEF] text-[#6B7280]',
};

function summarizeMetadata(metadata: Record<string, unknown>): string {
  const parts: string[] = [];
  if (typeof metadata.company_name === 'string') {
    parts.push(metadata.company_name);
  }
  if (typeof metadata.company_slug === 'string') {
    parts.push(`(${metadata.company_slug})`);
  }
  if (typeof metadata.previous_status === 'string' && typeof metadata.new_status === 'string') {
    parts.push(`${metadata.previous_status} -> ${metadata.new_status}`);
  }
  if (typeof metadata.reason === 'string') {
    parts.push(`Reason: ${metadata.reason}`);
  } else if (typeof metadata.rejection_reason === 'string') {
    parts.push(`Reason: ${metadata.rejection_reason}`);
  }
  if (parts.length > 0) return parts.join(' · ');

  const keys = Object.keys(metadata);
  if (keys.length === 0) return 'No additional metadata';
  return keys
    .slice(0, 4)
    .map((k) => `${k}: ${String(metadata[k])}`)
    .join(' · ');
}

export const PlatformAuditLogsPanel: React.FC<PlatformAuditLogsPanelProps> = ({ authSession }) => {
  const [actionFilter, setActionFilter] = useState<string>('all');
  const [targetTypeFilter, setTargetTypeFilter] = useState<string>('all');
  const [offset, setOffset] = useState<number>(0);

  const [logs, setLogs] = useState<PlatformAuditLogItem[]>([]);
  const [total, setTotal] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const fetchLogs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      params.set('limit', String(PAGE_SIZE));
      params.set('offset', String(offset));
      if (actionFilter !== 'all') params.set('action', actionFilter);
      if (targetTypeFilter !== 'all') params.set('targetType', targetTypeFilter);

      const res = await adminApiFetch(`/api/admin/audit-logs?${params.toString()}`, authSession);
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        setError(data.error || 'Failed to load platform audit logs.');
        return;
      }

      setLogs(data.logs || []);
      setTotal(typeof data.total === 'number' ? data.total : (data.logs || []).length);
    } catch {
      setError('Network error loading platform audit logs.');
    } finally {
      setLoading(false);
    }
  }, [authSession, actionFilter, targetTypeFilter, offset]);

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs]);

  const handleActionChange = (val: string) => {
    setOffset(0);
    setActionFilter(val);
  };

  const handleTargetChange = (val: string) => {
    setOffset(0);
    setTargetTypeFilter(val);
  };

  const hasPrev = offset > 0;
  const hasNext = offset + PAGE_SIZE < total;

  return (
    <div className="space-y-5">
      {/* Filter Header */}
      <div className="bg-white border border-[#EAECEF] rounded-lg p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h1 className="text-base font-extrabold text-[#111827] tracking-tight">
              Platform Audit Ledger
            </h1>
            <p className="text-xs text-[#6B7280] mt-0.5">
              Immutable record of Super Admin onboarding decisions and company lifecycle transitions.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center space-x-1.5 text-xs text-[#6B7280]">
              <Filter className="w-3.5 h-3.5" />
            </div>
            <select
              value={targetTypeFilter}
              onChange={(e) => handleTargetChange(e.target.value)}
              aria-label="Filter by target type"
              className="px-2.5 py-1.5 rounded-lg bg-[#F6F7F9] border border-[#EAECEF] text-xs font-semibold text-[#111827] focus:outline-none focus:border-[#6B7280]"
            >
              {TARGET_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            <select
              value={actionFilter}
              onChange={(e) => handleActionChange(e.target.value)}
              aria-label="Filter by action"
              className="px-2.5 py-1.5 rounded-lg bg-[#F6F7F9] border border-[#EAECEF] text-xs font-semibold text-[#111827] focus:outline-none focus:border-[#6B7280]"
            >
              {ACTION_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={fetchLogs}
              className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-[#F6F7F9] hover:bg-[#EEF2FF] border border-[#EAECEF] text-[#111827] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-xs flex items-start space-x-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* Audit Table */}
      <div className="bg-white border border-[#EAECEF] rounded-lg overflow-hidden">
        {loading && logs.length === 0 ? (
          <div className="divide-y divide-[#EAECEF]">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="p-4 animate-pulse flex items-center justify-between gap-4">
                <div className="h-4 w-44 bg-[#EEF2FF] rounded" />
                <div className="h-3 w-72 bg-[#F6F7F9] rounded" />
                <div className="h-3 w-32 bg-[#F6F7F9] rounded" />
              </div>
            ))}
          </div>
        ) : logs.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <History className="w-6 h-6 text-[#6B7280] mx-auto opacity-60" />
            <p className="text-xs font-semibold text-[#111827]">No platform audit entries found.</p>
            <p className="text-[11px] text-[#6B7280]">
              Administrative actions appear here immediately after execution.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#EAECEF] bg-[#F6F7F9] text-[11px] font-bold text-[#6B7280] uppercase tracking-wider">
                  <th className="py-2.5 px-4">Timestamp</th>
                  <th className="py-2.5 px-4">Action</th>
                  <th className="py-2.5 px-4">Actor</th>
                  <th className="py-2.5 px-4">Target</th>
                  <th className="py-2.5 px-4">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAECEF] text-xs">
                {logs.map((log) => (
                  <tr key={log.id} className="hover:bg-[#F6F7F9]/60 align-top">
                    <td className="py-3 px-4 font-mono tabular-nums text-[11px] text-[#6B7280] whitespace-nowrap">
                      {new Date(log.createdAt).toLocaleString()}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span
                        className={`inline-block px-2 py-0.5 rounded-md border font-mono text-[10px] font-semibold ${
                          ACTION_STYLE[log.action] ||
                          'bg-[#F6F7F9] border-[#EAECEF] text-[#111827]'
                        }`}
                      >
                        {log.action}
                      </span>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      {log.actorAdmin ? (
                        <div>
                          <span className="font-semibold text-[#111827] block">
                            {log.actorAdmin.fullName}
                          </span>
                          <span className="font-mono text-[10px] text-[#6B7280]">
                            {log.actorAdmin.email}
                          </span>
                        </div>
                      ) : (
                        <span className="font-mono text-[11px] text-[#6B7280]">
                          {log.actorUserId ? log.actorUserId.slice(0, 8) + '…' : 'System'}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span className="font-semibold text-[#111827] block">{log.targetType}</span>
                      {log.targetId && (
                        <span className="font-mono text-[10px] text-[#6B7280]">
                          {log.targetId.slice(0, 8)}…
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-[#111827] max-w-md">
                      <p className="leading-snug break-words">{summarizeMetadata(log.metadata || {})}</p>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination Footer */}
        <div className="px-4 py-3 border-t border-[#EAECEF] bg-[#F6F7F9]/60 flex items-center justify-between text-xs text-[#6B7280]">
          <span className="font-mono tabular-nums">
            Showing {total === 0 ? 0 : offset + 1}–{Math.min(offset + logs.length, total)} of {total}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!hasPrev || loading}
              onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
              className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-lg bg-white border border-[#EAECEF] text-[#111827] font-semibold disabled:opacity-40 cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>Previous</span>
            </button>
            <button
              type="button"
              disabled={!hasNext || loading}
              onClick={() => setOffset(offset + PAGE_SIZE)}
              className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-lg bg-white border border-[#EAECEF] text-[#111827] font-semibold disabled:opacity-40 cursor-pointer"
            >
              <span>Next</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
