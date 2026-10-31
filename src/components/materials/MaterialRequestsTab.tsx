import React, { useState, useEffect, useCallback } from 'react';
import { 
  FileText, 
  Plus, 
  Search, 
  Filter, 
  RefreshCw, 
  Calendar, 
  Layers, 
  ChevronDown, 
  CheckCircle2, 
  AlertTriangle, 
  Archive, 
  ArrowRight,
  Eye,
  Send,
  Clock
} from 'lucide-react';
import { 
  MaterialRequest, 
  MaterialRequestStatus, 
  MaterialRequestUrgency,
  MaterialItem 
} from '../../types/material.ts';
import { Site } from '../../types/site.ts';
import { UserRole } from '../../types/auth.ts';
import { Button } from '../ui/Button.tsx';
import { Badge, BadgeVariant } from '../ui/Badge.tsx';
import { CreateRequestModal } from './CreateRequestModal.tsx';
import { RequestDetailsModal } from './RequestDetailsModal.tsx';

interface MaterialRequestsTabProps {
  userRole: UserRole;
  currentUserId?: string;
  sites: Site[];
  materials: MaterialItem[];
  selectedSiteId: string | null;
  onSelectSite: (siteId: string) => void;
  getAuthToken: () => Promise<string | null>;
}

export const MaterialRequestsTab: React.FC<MaterialRequestsTabProps> = ({
  userRole,
  currentUserId,
  sites,
  materials,
  selectedSiteId,
  onSelectSite,
  getAuthToken,
}) => {
  const isBoss = userRole === 'boss';
  const isPM = userRole === 'project_manager';

  const [requests, setRequests] = useState<MaterialRequest[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [urgencyFilter, setUrgencyFilter] = useState<string>('ALL');

  // Modals
  const [isCreateOpen, setIsCreateOpen] = useState<boolean>(false);
  const [activeRequestId, setActiveRequestId] = useState<string | null>(null);
  const [isDetailsOpen, setIsDetailsOpen] = useState<boolean>(false);
  const [archivingDrafts, setArchivingDrafts] = useState<boolean>(false);

  // Fetch Requests
  const fetchRequests = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await getAuthToken();
      if (!token) throw new Error('Authentication session token is missing.');

      let url = '/api/materials/requests?limit=100';
      if (selectedSiteId) {
        url += `&siteId=${encodeURIComponent(selectedSiteId)}`;
      }
      if (statusFilter !== 'ALL') {
        url += `&status=${encodeURIComponent(statusFilter)}`;
      }
      if (urgencyFilter !== 'ALL') {
        url += `&urgency=${encodeURIComponent(urgencyFilter)}`;
      }

      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` },
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to load material requests.');
      }

      setRequests(data.requests || []);
    } catch (err: any) {
      setError(err.message || 'Failed to load material requests.');
    } finally {
      setLoading(false);
    }
  }, [selectedSiteId, statusFilter, urgencyFilter, getAuthToken]);

  useEffect(() => {
    fetchRequests();
  }, [fetchRequests]);

  // Submit Draft Quick Action
  const handleSubmitDraft = async (reqId: string) => {
    try {
      const token = await getAuthToken();
      if (!token) throw new Error('Authentication token is missing.');

      const idempotencyKey = `sub-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;

      const res = await fetch(`/api/materials/requests/${reqId}/submit`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          idempotencyKey,
          notes: 'Submitted via Requests Dashboard',
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to submit draft.');
      }

      setSuccessNotice(`Request ${data.request?.request_number || reqId} submitted for review.`);
      fetchRequests();
    } catch (err: any) {
      setError(err.message || 'Failed to submit request.');
    }
  };

  // Archive Stale Drafts (Boss Only)
  const handleArchiveDrafts = async () => {
    if (!window.confirm('Archive all draft requests inactive for 30+ days?')) return;
    setArchivingDrafts(true);
    setError(null);
    try {
      const token = await getAuthToken();
      if (!token) throw new Error('Authentication token is missing.');

      const res = await fetch('/api/materials/requests/archive-drafts', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to archive stale drafts.');
      }

      setSuccessNotice(`Archived ${data.archivedCount || 0} inactive draft requests.`);
      fetchRequests();
    } catch (err: any) {
      setError(err.message || 'Failed to archive stale drafts.');
    } finally {
      setArchivingDrafts(false);
    }
  };

  // Client-side search filtering
  const filteredRequests = requests.filter((r) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    const matchesNum = r.requestNumber?.toLowerCase().includes(q);
    const matchesNotes = r.notes?.toLowerCase().includes(q);
    const matchesSite = sites.find((s) => s.id === r.siteId)?.name.toLowerCase().includes(q);
    const matchesItem = r.items?.some((it) => it.material?.name.toLowerCase().includes(q));
    return matchesNum || matchesNotes || matchesSite || matchesItem;
  });

  const getStatusBadge = (status: MaterialRequestStatus) => {
    const map: Record<MaterialRequestStatus, { variant: BadgeVariant; label: string }> = {
      DRAFT: { variant: 'slate', label: 'Draft' },
      SUBMITTED: { variant: 'amber', label: 'Submitted' },
      APPROVED: { variant: 'emerald', label: 'Approved' },
      PARTIALLY_APPROVED: { variant: 'sky', label: 'Partial Approval' },
      REJECTED: { variant: 'rose', label: 'Rejected' },
      PARTIALLY_FULFILLED: { variant: 'sky', label: 'Partially Fulfilled' },
      FULFILLED: { variant: 'emerald', label: 'Fulfilled' },
      CANCELLED: { variant: 'slate', label: 'Cancelled' },
      ARCHIVED: { variant: 'slate', label: 'Archived' },
    };
    const s = map[status] || { variant: 'slate', label: status };
    return <Badge variant={s.variant} size="sm">{s.label}</Badge>;
  };

  const getUrgencyBadge = (urgency: MaterialRequestUrgency) => {
    const map: Record<MaterialRequestUrgency, { variant: BadgeVariant; label: string }> = {
      LOW: { variant: 'slate', label: 'Low' },
      ROUTINE: { variant: 'sky', label: 'Routine' },
      URGENT: { variant: 'amber', label: 'Urgent' },
      CRITICAL: { variant: 'rose', label: 'Critical' },
    };
    const u = map[urgency] || { variant: 'slate', label: urgency };
    return <Badge variant={u.variant} size="sm">{u.label}</Badge>;
  };

  return (
    <div className="space-y-4">
      {/* Notifications */}
      {successNotice && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-800 text-xs flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{successNotice}</span>
          </div>
          <button
            onClick={() => setSuccessNotice(null)}
            className="text-emerald-700 hover:text-emerald-900 font-bold"
          >
            ×
          </button>
        </div>
      )}

      {error && (
        <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-800 text-xs flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            onClick={() => setError(null)}
            className="text-rose-700 hover:text-rose-900 font-bold"
          >
            ×
          </button>
        </div>
      )}

      {/* Control Bar & Actions */}
      <div className="bg-white border border-slate-200/90 rounded-xl p-3 sm:p-4 shadow-2xs space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center space-x-2">
            <div className="w-8 h-8 rounded-lg bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-700 shrink-0">
              <FileText className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">Jobsite Material Requests</h3>
              <p className="text-[11px] text-slate-500">
                Track requisitions, item approvals, and delivery fulfillment across construction sites
              </p>
            </div>
          </div>

          <div className="flex items-center space-x-2">
            {isBoss && (
              <Button
                variant="outline"
                size="sm"
                icon={<Archive className="w-3.5 h-3.5 text-slate-500" />}
                onClick={handleArchiveDrafts}
                loading={archivingDrafts}
                title="Archive draft requests inactive for 30+ days"
              >
                Archive Inactive Drafts
              </Button>
            )}

            <Button
              variant="primary"
              size="sm"
              icon={<Plus className="w-3.5 h-3.5" />}
              onClick={() => setIsCreateOpen(true)}
            >
              New Material Request
            </Button>
          </div>
        </div>

        {/* Filter Toolbar */}
        <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2 flex-1 min-w-64">
            {/* Search Box */}
            <div className="relative flex-1 min-w-44">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search request #, notes, or materials..."
                className="w-full bg-slate-50 hover:bg-slate-100/70 border border-slate-200 text-slate-800 rounded-lg pl-8 pr-2.5 py-1.5 text-xs focus:ring-1 focus:ring-amber-500"
              />
            </div>

            {/* Site Filter */}
            <div className="relative min-w-40">
              <select
                value={selectedSiteId || ''}
                onChange={(e) => onSelectSite(e.target.value)}
                className="w-full bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-800 rounded-lg pl-2.5 pr-7 py-1.5 text-xs font-semibold focus:ring-1 focus:ring-amber-500 appearance-none cursor-pointer"
              >
                <option value="">All Company Sites</option>
                {sites.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.code} — {s.name}
                  </option>
                ))}
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>

            {/* Status Filter */}
            <div className="relative">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-800 rounded-lg pl-2.5 pr-7 py-1.5 text-xs font-semibold focus:ring-1 focus:ring-amber-500 appearance-none cursor-pointer"
              >
                <option value="ALL">All Statuses</option>
                <option value="DRAFT">Draft</option>
                <option value="SUBMITTED">Submitted</option>
                <option value="APPROVED">Approved</option>
                <option value="PARTIALLY_APPROVED">Partially Approved</option>
                <option value="REJECTED">Rejected</option>
                <option value="FULFILLED">Fulfilled</option>
                <option value="ARCHIVED">Archived</option>
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>

            {/* Urgency Filter */}
            <div className="relative">
              <select
                value={urgencyFilter}
                onChange={(e) => setUrgencyFilter(e.target.value)}
                className="bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-800 rounded-lg pl-2.5 pr-7 py-1.5 text-xs font-semibold focus:ring-1 focus:ring-amber-500 appearance-none cursor-pointer"
              >
                <option value="ALL">All Urgencies</option>
                <option value="LOW">Low</option>
                <option value="ROUTINE">Routine</option>
                <option value="URGENT">Urgent</option>
                <option value="CRITICAL">Critical</option>
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
          </div>

          <Button
            variant="outline"
            size="sm"
            icon={<RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />}
            onClick={() => fetchRequests()}
          >
            Reload
          </Button>
        </div>
      </div>

      {/* Requests Table */}
      <div className="bg-white border border-slate-200/90 rounded-xl overflow-hidden shadow-2xs">
        {loading ? (
          <div className="py-16 flex flex-col items-center justify-center space-y-2 text-slate-500">
            <Clock className="w-6 h-6 animate-spin text-amber-600" />
            <span className="text-xs">Loading material requests...</span>
          </div>
        ) : filteredRequests.length === 0 ? (
          <div className="py-16 text-center space-y-3">
            <div className="w-12 h-12 rounded-xl bg-slate-100 flex items-center justify-center mx-auto text-slate-400">
              <FileText className="w-6 h-6" />
            </div>
            <div>
              <h4 className="text-sm font-bold text-slate-800">No Material Requests Found</h4>
              <p className="text-xs text-slate-500 mt-0.5">
                {searchQuery || statusFilter !== 'ALL'
                  ? 'No requests match your current filters.'
                  : 'Get started by creating a material requisition for an active site.'}
              </p>
            </div>
            <Button
              variant="primary"
              size="sm"
              icon={<Plus className="w-3.5 h-3.5" />}
              onClick={() => setIsCreateOpen(true)}
            >
              Create First Request
            </Button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 text-[10px] font-bold uppercase tracking-wider border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">Request #</th>
                  <th className="px-4 py-3">Site</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Urgency</th>
                  <th className="px-4 py-3">Required By</th>
                  <th className="px-4 py-3">Items Preview</th>
                  <th className="px-4 py-3">Creator / Date</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRequests.map((req) => {
                  const targetSite = sites.find((s) => s.id === req.siteId);
                  const itemCount = req.items?.length || 0;
                  const itemPreviewNames = (req.items || [])
                    .slice(0, 2)
                    .map((it) => it.material?.name || 'Material')
                    .join(', ');

                  return (
                    <tr key={req.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="px-4 py-3 font-mono font-bold text-amber-900">
                        {req.requestNumber}
                      </td>

                      <td className="px-4 py-3">
                        <span className="font-semibold text-slate-800 block">
                          {targetSite ? targetSite.name : req.siteId}
                        </span>
                        {targetSite && (
                          <span className="font-mono text-[10px] text-slate-400">
                            [{targetSite.code}]
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-3">{getStatusBadge(req.status)}</td>

                      <td className="px-4 py-3">{getUrgencyBadge(req.urgency)}</td>

                      <td className="px-4 py-3 text-slate-700 font-medium">
                        {req.requiredByDate}
                      </td>

                      <td className="px-4 py-3 text-slate-600">
                        <div className="truncate max-w-44 font-medium">
                          {itemPreviewNames || `${itemCount} items`}
                          {itemCount > 2 && ` +${itemCount - 2} more`}
                        </div>
                      </td>

                      <td className="px-4 py-3 text-slate-500 text-[11px]">
                        <div>{req.creatorName || 'Crew member'}</div>
                        <div className="text-[10px] text-slate-400">
                          {new Date(req.createdAt).toLocaleDateString()}
                        </div>
                      </td>

                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end space-x-1">
                          {req.status === 'DRAFT' && (
                            <Button
                              variant="outline"
                              size="sm"
                              icon={<Send className="w-3 h-3 text-amber-600" />}
                              onClick={() => handleSubmitDraft(req.id)}
                              title="Submit draft request for review"
                            >
                              Submit
                            </Button>
                          )}

                          <Button
                            variant="secondary"
                            size="sm"
                            icon={<Eye className="w-3 h-3" />}
                            onClick={() => {
                              setActiveRequestId(req.id);
                              setIsDetailsOpen(true);
                            }}
                          >
                            {req.status === 'SUBMITTED' && (isBoss || isPM) ? 'Review' : 'View'}
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create Modal */}
      {isCreateOpen && (
        <CreateRequestModal
          isOpen={isCreateOpen}
          onClose={() => setIsCreateOpen(false)}
          sites={sites}
          materials={materials}
          defaultSiteId={selectedSiteId}
          getAuthToken={getAuthToken}
          onSuccess={(newId) => {
            setSuccessNotice('Material request created successfully.');
            fetchRequests();
            setActiveRequestId(newId);
            setIsDetailsOpen(true);
          }}
        />
      )}

      {/* Details & Review Modal */}
      {isDetailsOpen && activeRequestId && (
        <RequestDetailsModal
          isOpen={isDetailsOpen}
          onClose={() => {
            setIsDetailsOpen(false);
            setActiveRequestId(null);
          }}
          requestId={activeRequestId}
          userRole={userRole}
          currentUserId={currentUserId}
          getAuthToken={getAuthToken}
          onRefreshList={fetchRequests}
        />
      )}
    </div>
  );
};
