import React, { useState, useEffect } from 'react';
import { 
  CheckCircle2, 
  XCircle, 
  RotateCcw, 
  Clock, 
  User, 
  AlertTriangle, 
  FileText, 
  Layers,
  History,
  Check,
  X,
  AlertCircle
} from 'lucide-react';
import { 
  MaterialRequest, 
  MaterialRequestItem, 
  MaterialRequestActivityLog 
} from '../../types/material.ts';
import { UserRole } from '../../types/auth.ts';
import { Modal } from '../ui/Modal.tsx';
import { Button } from '../ui/Button.tsx';
import { Badge, BadgeVariant } from '../ui/Badge.tsx';

interface RequestDetailsModalProps {
  isOpen: boolean;
  onClose: () => void;
  requestId: string | null;
  userRole: UserRole;
  currentUserId?: string;
  getAuthToken: () => Promise<string | null>;
  onRefreshList: () => void;
}

export const RequestDetailsModal: React.FC<RequestDetailsModalProps> = ({
  isOpen,
  onClose,
  requestId,
  userRole,
  currentUserId,
  getAuthToken,
  onRefreshList,
}) => {
  const isBoss = userRole === 'boss';
  const isPM = userRole === 'project_manager';
  const canApproveOrReject = isBoss || isPM;

  const [loading, setLoading] = useState<boolean>(false);
  const [request, setRequest] = useState<any | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [actionSuccessMessage, setActionSuccessMessage] = useState<string | null>(null);

  // Approval review state
  const [approvalQuantities, setApprovalQuantities] = useState<Record<string, string>>({});
  const [rejectionReason, setRejectionReason] = useState<string>('');
  const [isRejectOpen, setIsRejectOpen] = useState<boolean>(false);
  const [actionSubmitting, setActionSubmitting] = useState<boolean>(false);

  // Fetch full details
  const fetchDetails = async () => {
    if (!requestId) return;
    setLoading(true);
    setErrorMessage(null);
    try {
      const token = await getAuthToken();
      if (!token) throw new Error('Authentication session token is missing.');

      const res = await fetch(`/api/materials/requests/${requestId}`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to load request details.');
      }

      const reqData = data.request;
      setRequest(reqData);

      // Prepopulate approval quantities with requested quantities
      const initialQtys: Record<string, string> = {};
      const itemsList = reqData.material_request_items || reqData.items || [];
      itemsList.forEach((it: any) => {
        initialQtys[it.id] = String(it.requested_quantity || it.requestedQuantity || 0);
      });
      setApprovalQuantities(initialQtys);
    } catch (err: any) {
      setErrorMessage(err.message || 'Failed to load request details.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen && requestId) {
      setIsRejectOpen(false);
      setRejectionReason('');
      setActionSuccessMessage(null);
      fetchDetails();
    } else {
      setRequest(null);
    }
  }, [isOpen, requestId]);

  const handleApprove = async () => {
    if (!requestId || !request) return;
    setErrorMessage(null);
    setActionSubmitting(true);

    try {
      const token = await getAuthToken();
      if (!token) throw new Error('Authentication session token is missing.');

      const itemsList = request.material_request_items || request.items || [];
      const approvedItems = itemsList.map((it: any) => {
        const qtyVal = parseFloat(approvalQuantities[it.id] || '0');
        const reqQty = parseFloat(it.requested_quantity || it.requestedQuantity || '0');
        if (isNaN(qtyVal) || qtyVal < 0) {
          throw new Error(`Invalid approved quantity for ${it.material_items?.name || 'item'}.`);
        }
        if (qtyVal > reqQty) {
          throw new Error(`Approved quantity (${qtyVal}) cannot exceed requested quantity (${reqQty}).`);
        }
        return {
          request_item_id: it.id,
          approved_quantity: qtyVal,
        };
      });

      const idempotencyKey = `appr-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;

      const res = await fetch(`/api/materials/requests/${requestId}/approve`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          idempotencyKey,
          approvedItems,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to approve request.');
      }

      setActionSuccessMessage('Material request successfully approved!');
      onRefreshList();
      await fetchDetails();
    } catch (err: any) {
      setErrorMessage(err.message || 'Failed to approve material request.');
    } finally {
      setActionSubmitting(false);
    }
  };

  const handleReject = async () => {
    if (!requestId || !request) return;
    if (!rejectionReason.trim() || rejectionReason.trim().length < 2) {
      setErrorMessage('A valid rejection reason (at least 2 characters) is required.');
      return;
    }

    setErrorMessage(null);
    setActionSubmitting(true);

    try {
      const token = await getAuthToken();
      if (!token) throw new Error('Authentication session token is missing.');

      const idempotencyKey = `rej-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;

      const res = await fetch(`/api/materials/requests/${requestId}/reject`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          idempotencyKey,
          rejectionReason: rejectionReason.trim(),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to reject request.');
      }

      setActionSuccessMessage('Material request rejected.');
      setIsRejectOpen(false);
      onRefreshList();
      await fetchDetails();
    } catch (err: any) {
      setErrorMessage(err.message || 'Failed to reject material request.');
    } finally {
      setActionSubmitting(false);
    }
  };

  const handleRestore = async () => {
    if (!requestId) return;
    setErrorMessage(null);
    setActionSubmitting(true);

    try {
      const token = await getAuthToken();
      if (!token) throw new Error('Authentication session token is missing.');

      const idempotencyKey = `rest-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;

      const res = await fetch(`/api/materials/requests/${requestId}/restore`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          idempotencyKey,
          reason: 'Restored from archived/rejected state via UI',
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to restore request.');
      }

      setActionSuccessMessage('Request restored to Draft status.');
      onRefreshList();
      await fetchDetails();
    } catch (err: any) {
      setErrorMessage(err.message || 'Failed to restore request.');
    } finally {
      setActionSubmitting(false);
    }
  };

  const getStatusBadge = (status: string) => {
    const map: Record<string, { variant: BadgeVariant; label: string }> = {
      DRAFT: { variant: 'slate', label: 'Draft' },
      SUBMITTED: { variant: 'amber', label: 'Submitted (Pending Review)' },
      APPROVED: { variant: 'emerald', label: 'Approved' },
      PARTIALLY_APPROVED: { variant: 'sky', label: 'Partially Approved' },
      REJECTED: { variant: 'rose', label: 'Rejected' },
      PARTIALLY_FULFILLED: { variant: 'sky', label: 'Partially Fulfilled' },
      FULFILLED: { variant: 'emerald', label: 'Fulfilled' },
      CANCELLED: { variant: 'slate', label: 'Cancelled' },
      ARCHIVED: { variant: 'slate', label: 'Archived' },
    };
    const s = map[status] || { variant: 'slate', label: status };
    return <Badge variant={s.variant} size="sm">{s.label}</Badge>;
  };

  const getUrgencyBadge = (urgency: string) => {
    const map: Record<string, { variant: BadgeVariant; label: string }> = {
      LOW: { variant: 'slate', label: 'Low' },
      ROUTINE: { variant: 'sky', label: 'Routine' },
      URGENT: { variant: 'amber', label: 'Urgent' },
      CRITICAL: { variant: 'rose', label: 'Critical' },
    };
    const u = map[urgency] || { variant: 'slate', label: urgency };
    return <Badge variant={u.variant} size="sm">{u.label}</Badge>;
  };

  if (!isOpen) return null;

  const itemsList: any[] = request?.material_request_items || request?.items || [];
  const activityList: any[] = request?.material_request_activity_log || request?.activities || [];

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={
        <div className="flex items-center space-x-2">
          <span>Material Request Details</span>
          {request && (
            <span className="font-mono text-xs font-bold text-amber-900 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
              {request.request_number || request.requestNumber}
            </span>
          )}
        </div>
      }
      subtitle="Review requested quantities, approval status, and audit history"
      size="xl"
    >
      {loading ? (
        <div className="py-12 flex flex-col items-center justify-center space-y-2 text-slate-500">
          <Clock className="w-6 h-6 animate-spin text-amber-600" />
          <span className="text-xs">Loading request details...</span>
        </div>
      ) : errorMessage && !request ? (
        <div className="p-4 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center space-x-2">
          <AlertCircle className="w-5 h-5 text-rose-600 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      ) : request ? (
        <div className="space-y-5">
          {actionSuccessMessage && (
            <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center space-x-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{actionSuccessMessage}</span>
            </div>
          )}

          {errorMessage && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center space-x-2">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* Header Summary Card */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div>
              <span className="text-[10px] uppercase font-bold text-slate-400 block tracking-wider">
                Target Site
              </span>
              <span className="font-bold text-slate-900">
                {request.sites?.name || request.siteName || request.site_id}
              </span>
            </div>

            <div>
              <span className="text-[10px] uppercase font-bold text-slate-400 block tracking-wider">
                Status
              </span>
              <div className="mt-0.5">{getStatusBadge(request.status)}</div>
            </div>

            <div>
              <span className="text-[10px] uppercase font-bold text-slate-400 block tracking-wider">
                Urgency
              </span>
              <div className="mt-0.5">{getUrgencyBadge(request.urgency)}</div>
            </div>

            <div>
              <span className="text-[10px] uppercase font-bold text-slate-400 block tracking-wider">
                Required By
              </span>
              <span className="font-semibold text-slate-800">
                {request.required_by_date || request.requiredByDate}
              </span>
            </div>

            <div className="sm:col-span-2">
              <span className="text-[10px] uppercase font-bold text-slate-400 block tracking-wider">
                Creator / Submitted
              </span>
              <span className="text-slate-700">
                Created: {new Date(request.created_at || request.createdAt).toLocaleDateString()}
                {request.submitted_at && ` · Submitted: ${new Date(request.submitted_at).toLocaleDateString()}`}
              </span>
            </div>

            <div className="sm:col-span-2">
              <span className="text-[10px] uppercase font-bold text-slate-400 block tracking-wider">
                Notes
              </span>
              <span className="text-slate-700 italic">
                {request.notes || 'None specified'}
              </span>
            </div>

            {request.rejection_reason && (
              <div className="sm:col-span-4 bg-rose-50 border border-rose-200 rounded-lg p-2.5 text-rose-800">
                <span className="text-[10px] uppercase font-bold text-rose-600 block tracking-wider">
                  Rejection Reason
                </span>
                <span className="font-medium">{request.rejection_reason}</span>
              </div>
            )}
          </div>

          {/* Line Items Table */}
          <div className="border border-slate-200 rounded-xl overflow-hidden">
            <div className="bg-slate-100/75 px-3 py-2 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <Layers className="w-4 h-4 text-amber-600" />
                <span className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                  Line Items ({itemsList.length})
                </span>
              </div>
              {request.status === 'SUBMITTED' && canApproveOrReject && (
                <span className="text-[11px] font-medium text-amber-700">
                  Review & Adjust Approved Quantities below
                </span>
              )}
            </div>

            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 text-[10px] font-bold uppercase tracking-wider border-b border-slate-200">
                <tr>
                  <th className="px-3 py-2">Material</th>
                  <th className="px-3 py-2 text-right">Requested</th>
                  <th className="px-3 py-2 text-right">Approved</th>
                  <th className="px-3 py-2 text-right">Fulfilled</th>
                  <th className="px-3 py-2 text-center">Unit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {itemsList.map((item: any) => {
                  const mat = item.material_items || item.material || {};
                  const isSubmitted = request.status === 'SUBMITTED';

                  return (
                    <tr key={item.id} className="hover:bg-slate-50/60">
                      <td className="px-3 py-2.5">
                        <div className="font-bold text-slate-900">{mat.name || 'Unknown Material'}</div>
                        <div className="font-mono text-[10px] text-slate-500">{mat.material_code || mat.materialCode}</div>
                      </td>
                      <td className="px-3 py-2.5 text-right font-semibold text-slate-700">
                        {item.requested_quantity ?? item.requestedQuantity}
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        {isSubmitted && canApproveOrReject ? (
                          <div className="flex items-center justify-end space-x-1">
                            <input
                              type="number"
                              step="any"
                              min="0"
                              max={item.requested_quantity ?? item.requestedQuantity}
                              value={approvalQuantities[item.id] ?? ''}
                              onChange={(e) =>
                                setApprovalQuantities({
                                  ...approvalQuantities,
                                  [item.id]: e.target.value,
                                })
                              }
                              className="w-20 bg-white border border-slate-300 rounded px-2 py-1 text-right text-xs font-bold text-slate-900 focus:ring-1 focus:ring-amber-500"
                            />
                          </div>
                        ) : (
                          <span className="font-bold text-emerald-700">
                            {item.approved_quantity ?? item.approvedQuantity ?? '—'}
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right font-medium text-slate-600">
                        {item.fulfilled_quantity ?? item.fulfilledQuantity ?? 0}
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        <span className="font-bold text-[10px] bg-slate-100 px-1.5 py-0.5 rounded text-slate-600">
                          {mat.unit || 'UNIT'}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Rejection Form (Expandable) */}
          {isRejectOpen && (
            <div className="p-3 rounded-xl bg-rose-50/60 border border-rose-200 space-y-2">
              <label className="text-xs font-bold text-rose-900 block">
                Reason for Rejection <span className="text-rose-600">*</span>
              </label>
              <textarea
                rows={2}
                value={rejectionReason}
                onChange={(e) => setRejectionReason(e.target.value)}
                placeholder="Explain why this material request is being rejected (e.g. over-budget, excess inventory on site)..."
                className="w-full bg-white border border-rose-300 rounded-lg p-2 text-xs text-slate-900 focus:ring-1 focus:ring-rose-500"
              />
              <div className="flex items-center justify-end space-x-2 pt-1">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setIsRejectOpen(false)}
                  disabled={actionSubmitting}
                >
                  Cancel Rejection
                </Button>
                <Button
                  variant="danger"
                  size="sm"
                  onClick={handleReject}
                  loading={actionSubmitting}
                  disabled={!rejectionReason.trim()}
                >
                  Confirm Rejection
                </Button>
              </div>
            </div>
          )}

          {/* Activity Audit Timeline */}
          {activityList.length > 0 && (
            <div className="border border-slate-200 rounded-xl p-3 bg-white space-y-2">
              <div className="flex items-center space-x-2 text-xs font-bold text-slate-700 uppercase tracking-wider">
                <History className="w-4 h-4 text-slate-500" />
                <span>Request Activity History ({activityList.length})</span>
              </div>

              <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                {activityList.map((act: any, idx: number) => (
                  <div
                    key={act.id || idx}
                    className="text-xs bg-slate-50 border border-slate-100 rounded-lg p-2 flex items-start justify-between gap-2"
                  >
                    <div>
                      <span className="font-bold text-slate-800">{act.event_type || act.eventType}</span>
                      {act.event_payload?.reason && (
                        <p className="text-[11px] text-slate-600 mt-0.5">
                          Reason: {act.event_payload.reason}
                        </p>
                      )}
                    </div>
                    <span className="text-[10px] text-slate-400 whitespace-nowrap">
                      {new Date(act.created_at || act.createdAt).toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Actions Bar */}
          <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div>
              {(request.status === 'REJECTED' || request.status === 'ARCHIVED') && (
                <Button
                  variant="outline"
                  size="sm"
                  icon={<RotateCcw className="w-3.5 h-3.5" />}
                  onClick={handleRestore}
                  loading={actionSubmitting}
                >
                  Restore Request to Draft
                </Button>
              )}
            </div>

            <div className="flex items-center space-x-2">
              <Button variant="outline" size="sm" onClick={onClose} disabled={actionSubmitting}>
                Close
              </Button>

              {request.status === 'SUBMITTED' && canApproveOrReject && !isRejectOpen && (
                <>
                  <Button
                    variant="danger"
                    size="sm"
                    icon={<X className="w-3.5 h-3.5" />}
                    onClick={() => setIsRejectOpen(true)}
                    disabled={actionSubmitting}
                  >
                    Reject
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    icon={<Check className="w-3.5 h-3.5" />}
                    onClick={handleApprove}
                    loading={actionSubmitting}
                  >
                    Approve Request
                  </Button>
                </>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </Modal>
  );
};
