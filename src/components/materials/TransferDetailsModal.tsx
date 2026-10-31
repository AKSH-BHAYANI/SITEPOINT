import React, { useState, useEffect } from 'react';
import { 
  Truck, 
  MapPin, 
  Clock, 
  AlertTriangle, 
  CheckCircle2, 
  FileText, 
  Layers, 
  ArrowRight,
  ShieldAlert,
  Download,
  History,
  Lock,
  PackageCheck
} from 'lucide-react';
import { UserRole } from '../../types/auth.ts';
import { Modal } from '../ui/Modal.tsx';
import { Button } from '../ui/Button.tsx';
import { Badge, BadgeVariant } from '../ui/Badge.tsx';

interface TransferDetailsModalProps {
  isOpen: boolean;
  onClose: () => void;
  transferId: string | null;
  userRole: UserRole;
  getAuthToken: () => Promise<string | null>;
  onOpenReceive?: (transfer: any) => void;
  onOpenDispatch?: (transfer: any) => void;
}

export const TransferDetailsModal: React.FC<TransferDetailsModalProps> = ({
  isOpen,
  onClose,
  transferId,
  userRole,
  getAuthToken,
  onOpenReceive,
  onOpenDispatch,
}) => {
  const isBoss = userRole === 'boss';
  const isPM = userRole === 'project_manager';

  const [loading, setLoading] = useState<boolean>(false);
  const [transfer, setTransfer] = useState<any | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Evidence viewing modal (Boss Only)
  const [activeEvidence, setActiveEvidence] = useState<any | null>(null);
  const [loadingEvidence, setLoadingEvidence] = useState<boolean>(false);

  const fetchDetails = async () => {
    if (!transferId) return;
    setLoading(true);
    setErrorMessage(null);
    try {
      const token = await getAuthToken();
      if (!token) throw new Error('Authentication session token is missing.');

      const res = await fetch(`/api/materials/transfers/${transferId}`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to load transfer details.');
      }

      setTransfer(data.transfer);
    } catch (err: any) {
      setErrorMessage(err.message || 'Failed to load transfer details.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen && transferId) {
      fetchDetails();
    } else {
      setTransfer(null);
      setActiveEvidence(null);
    }
  }, [isOpen, transferId]);

  // Handle viewing evidence (Boss Only)
  const handleViewEvidence = async (evidenceId: string) => {
    if (!isBoss) return;
    setLoadingEvidence(true);
    try {
      const token = await getAuthToken();
      if (!token) return;

      const res = await fetch(`/api/materials/evidence/${evidenceId}`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to view protected evidence.');
      }

      setActiveEvidence(data.evidence);
    } catch (err: any) {
      alert(`Evidence Access Error: ${err.message}`);
    } finally {
      setLoadingEvidence(false);
    }
  };

  const getStatusBadge = (status: string) => {
    const map: Record<string, { variant: BadgeVariant; label: string }> = {
      DRAFT: { variant: 'slate', label: 'Draft' },
      PENDING_DISPATCH: { variant: 'amber', label: 'Pending Dispatch' },
      PARTIALLY_DISPATCHED: { variant: 'sky', label: 'Partially Dispatched' },
      DISPATCHED: { variant: 'sky', label: 'In Transit (Dispatched)' },
      PARTIALLY_RECEIVED: { variant: 'amber', label: 'Partially Received' },
      COMPLETED: { variant: 'emerald', label: 'Completed' },
      CANCELLED: { variant: 'slate', label: 'Cancelled' },
    };
    const s = map[status] || { variant: 'slate', label: status };
    return <Badge variant={s.variant} size="sm">{s.label}</Badge>;
  };

  if (!isOpen) return null;

  const itemsList: any[] = transfer?.material_transfer_items || transfer?.items || [];
  const trucksList: any[] = transfer?.material_transfer_trucks || transfer?.trucks || [];
  const activityList: any[] = transfer?.material_transfer_activity_log || transfer?.activities || [];

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={
        <div className="flex items-center space-x-2">
          <Truck className="w-5 h-5 text-amber-600" />
          <span>Inter-Site Transfer Details</span>
          {transfer && (
            <span className="font-mono text-xs font-bold text-amber-900 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
              {transfer.transfer_number || transfer.transferNumber}
            </span>
          )}
        </div>
      }
      subtitle="View route logistics, truck manifests, receipt events, and audit timeline"
      size="xl"
    >
      {loading ? (
        <div className="py-12 flex flex-col items-center justify-center space-y-2 text-slate-500">
          <Clock className="w-6 h-6 animate-spin text-amber-600" />
          <span className="text-xs">Loading transfer details...</span>
        </div>
      ) : errorMessage && !transfer ? (
        <div className="p-4 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs">
          {errorMessage}
        </div>
      ) : transfer ? (
        <div className="space-y-5">
          {/* Top Route Card */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-3">
              <div className="flex items-center space-x-3 text-xs">
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-400 block tracking-wider">
                    Source Site
                  </span>
                  <span className="font-bold text-slate-900">
                    {transfer.source_site?.name || transfer.sourceSiteName || transfer.source_site_id}
                  </span>
                  {transfer.source_site?.code && (
                    <span className="font-mono text-[10px] text-slate-500 block">
                      [{transfer.source_site.code}]
                    </span>
                  )}
                </div>

                <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />

                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-400 block tracking-wider">
                    Destination Site
                  </span>
                  <span className="font-bold text-slate-900">
                    {transfer.destination_site?.name || transfer.destinationSiteName || transfer.destination_site_id}
                  </span>
                  {transfer.destination_site?.code && (
                    <span className="font-mono text-[10px] text-slate-500 block">
                      [{transfer.destination_site.code}]
                    </span>
                  )}
                </div>
              </div>

              <div>{getStatusBadge(transfer.status)}</div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-400 block">Created</span>
                <span className="text-slate-700 font-medium">
                  {new Date(transfer.created_at || transfer.createdAt).toLocaleDateString()}
                </span>
              </div>

              <div>
                <span className="text-[10px] uppercase font-bold text-slate-400 block">Dispatched</span>
                <span className="text-slate-700 font-medium">
                  {transfer.dispatched_at ? new Date(transfer.dispatched_at).toLocaleDateString() : '—'}
                </span>
              </div>

              <div>
                <span className="text-[10px] uppercase font-bold text-slate-400 block">Completed</span>
                <span className="text-slate-700 font-medium">
                  {transfer.completed_at ? new Date(transfer.completed_at).toLocaleDateString() : '—'}
                </span>
              </div>

              <div>
                <span className="text-[10px] uppercase font-bold text-slate-400 block">Trucks</span>
                <span className="font-bold text-slate-900">{trucksList.length} truck(s)</span>
              </div>
            </div>

            {transfer.notes && (
              <div className="text-xs text-slate-600 bg-white border border-slate-200 rounded-lg p-2.5">
                <span className="font-bold text-slate-700">Remarks:</span> {transfer.notes}
              </div>
            )}
          </div>

          {/* Transfer Line Items Table */}
          <div className="border border-slate-200 rounded-xl overflow-hidden shadow-2xs">
            <div className="bg-slate-100 px-3 py-2 border-b border-slate-200 text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center justify-between">
              <span>Transferred Inventory Breakdown ({itemsList.length})</span>
            </div>

            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 text-[10px] font-bold uppercase tracking-wider border-b border-slate-200">
                <tr>
                  <th className="px-3 py-2">Material</th>
                  <th className="px-3 py-2 text-right">Requested</th>
                  <th className="px-3 py-2 text-right">Dispatched</th>
                  <th className="px-3 py-2 text-right">Received</th>
                  <th className="px-3 py-2 text-right">Transit Variance</th>
                  <th className="px-3 py-2 text-center">Unit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {itemsList.map((it: any) => {
                  const mat = it.material_items || it.material || {};
                  const variance = parseFloat(it.variance_quantity || it.varianceQuantity || 0);

                  return (
                    <tr key={it.id} className="hover:bg-slate-50/70">
                      <td className="px-3 py-2.5">
                        <span className="font-bold text-slate-900 block">{mat.name || 'Material'}</span>
                        <span className="font-mono text-[10px] text-slate-400">
                          {mat.material_code || mat.materialCode}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-right font-semibold text-slate-700">
                        {it.requested_quantity || it.requestedQuantity}
                      </td>
                      <td className="px-3 py-2.5 text-right font-semibold text-slate-800">
                        {it.dispatched_quantity || it.dispatchedQuantity || 0}
                      </td>
                      <td className="px-3 py-2.5 text-right font-bold text-emerald-700">
                        {it.received_quantity || it.receivedQuantity || 0}
                      </td>
                      <td className="px-3 py-2.5 text-right font-semibold">
                        {variance > 0 ? (
                          <span className="text-amber-700 font-bold">-{variance}</span>
                        ) : (
                          <span className="text-slate-400">0</span>
                        )}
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

          {/* Trucks & Convoys Manifest */}
          <div className="space-y-3">
            <div className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center space-x-2">
              <Truck className="w-4 h-4 text-amber-600" />
              <span>Truck Manifests & Dispatched Convoys ({trucksList.length})</span>
            </div>

            {trucksList.length === 0 ? (
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-center text-xs text-slate-500">
                No trucks have been dispatched yet for this transfer.
              </div>
            ) : (
              <div className="space-y-3">
                {trucksList.map((trk: any, idx: number) => {
                  const receiptEvents: any[] =
                    trk.material_transfer_truck_receipt_events || trk.receiptEvents || [];

                  return (
                    <div
                      key={trk.id || idx}
                      className="border border-slate-200 rounded-xl p-3.5 bg-slate-50/50 space-y-3"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200 pb-2">
                        <div className="flex items-center space-x-2.5">
                          <span className="font-mono text-xs font-bold text-slate-900 bg-white border border-slate-300 px-2 py-0.5 rounded">
                            {trk.truck_number || trk.truckNumber}
                          </span>
                          <span className="text-xs font-medium text-slate-700">
                            Driver: <strong className="text-slate-900">{trk.driver_name || trk.driverName}</strong>
                            {(trk.driver_contact || trk.driverContact) && ` (${trk.driver_contact || trk.driverContact})`}
                          </span>
                        </div>

                        <div className="flex items-center space-x-2">
                          <Badge
                            variant={trk.status === 'RECEIVED' ? 'emerald' : 'amber'}
                            size="sm"
                          >
                            {trk.status}
                          </Badge>

                          {/* Waybill Evidence Button / Lock Indicator */}
                          {(trk.waybill_evidence_id || trk.waybillEvidenceId) && (
                            <div>
                              {isBoss ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleViewEvidence(
                                      trk.waybill_evidence_id || trk.waybillEvidenceId
                                    )
                                  }
                                  className="inline-flex items-center space-x-1 text-[11px] font-bold text-amber-700 hover:text-amber-800 bg-amber-50 px-2 py-1 rounded border border-amber-200 cursor-pointer"
                                >
                                  <FileText className="w-3 h-3" />
                                  <span>View Waybill</span>
                                </button>
                              ) : (
                                <span className="inline-flex items-center space-x-1 text-[10px] font-medium text-slate-500 bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                                  <Lock className="w-3 h-3 text-slate-400" />
                                  <span>Waybill Attached (Boss Only)</span>
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Receipt Events for this Truck */}
                      {receiptEvents.length > 0 && (
                        <div className="bg-white border border-slate-200 rounded-lg p-2.5 space-y-1.5">
                          <span className="text-[10px] uppercase font-bold text-slate-500 tracking-wider block">
                            Receipt Events ({receiptEvents.length})
                          </span>
                          <div className="space-y-1 text-xs">
                            {receiptEvents.map((ev: any, evIdx: number) => (
                              <div
                                key={ev.id || evIdx}
                                className="bg-slate-50 border border-slate-100 rounded p-2 flex flex-col sm:flex-row sm:items-center justify-between gap-1"
                              >
                                <div>
                                  <span className="font-bold text-slate-800">
                                    Event #{ev.receipt_sequence || ev.receiptSequence || evIdx + 1}
                                  </span>
                                  <span className="text-slate-500 ml-2">
                                    Accepted: <strong className="text-emerald-700">+{ev.received_quantity || ev.receivedQuantity}</strong>
                                    {parseFloat(ev.variance_quantity || ev.varianceQuantity || 0) > 0 && (
                                      <span className="text-amber-700 ml-2">
                                        Shortage: -{ev.variance_quantity || ev.varianceQuantity}
                                      </span>
                                    )}
                                    {parseFloat(ev.returned_quantity || ev.returnedQuantity || 0) > 0 && (
                                      <span className="text-rose-700 ml-2">
                                        Returned: {ev.returned_quantity || ev.returnedQuantity}
                                      </span>
                                    )}
                                  </span>
                                  {ev.variance_reason && (
                                    <p className="text-[11px] text-slate-600 italic mt-0.5">
                                      Note: {ev.variance_reason}
                                    </p>
                                  )}
                                </div>
                                <span className="text-[10px] text-slate-400 whitespace-nowrap">
                                  {new Date(ev.received_at || ev.receivedAt).toLocaleString()}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Activity Log */}
          {activityList.length > 0 && (
            <div className="border border-slate-200 rounded-xl p-3 bg-white space-y-2">
              <div className="flex items-center space-x-2 text-xs font-bold text-slate-700 uppercase tracking-wider">
                <History className="w-4 h-4 text-slate-500" />
                <span>Transfer Audit Timeline ({activityList.length})</span>
              </div>
              <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
                {activityList.map((act: any, idx: number) => (
                  <div
                    key={act.id || idx}
                    className="text-xs bg-slate-50 border border-slate-100 rounded-lg p-2 flex items-center justify-between"
                  >
                    <span className="font-bold text-slate-800">{act.event_type || act.eventType}</span>
                    <span className="text-[10px] text-slate-400">
                      {new Date(act.created_at || act.createdAt).toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Protected Evidence Viewer Modal for Boss */}
          {activeEvidence && (
            <div className="p-3.5 bg-amber-50/70 border border-amber-200 rounded-xl space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-1.5 text-xs font-bold text-amber-900">
                  <FileText className="w-4 h-4 text-amber-700" />
                  <span>Protected Evidence Metadata (Company Boss Inspection)</span>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveEvidence(null)}
                  className="text-amber-800 font-bold text-xs"
                >
                  Close
                </button>
              </div>
              <div className="text-xs space-y-1 text-slate-800">
                <div>Filename: <strong>{activeEvidence.original_filename}</strong></div>
                <div>Storage Key: <code className="font-mono text-[11px] bg-white px-1.5 py-0.5 rounded">{activeEvidence.object_key}</code></div>
                <div>MIME Type: {activeEvidence.mime_type} · Size: {(activeEvidence.file_size_bytes / 1024).toFixed(1)} KB</div>
                <div className="text-[10px] text-slate-500 font-mono break-all">SHA-256: {activeEvidence.sha256_checksum}</div>
              </div>
            </div>
          )}

          {/* Footer actions */}
          <div className="pt-3 border-t border-slate-200 flex items-center justify-between">
            <div className="flex items-center space-x-2">
              {transfer.status === 'DRAFT' && (isBoss || isPM) && onOpenDispatch && (
                <Button
                  variant="primary"
                  size="sm"
                  icon={<Truck className="w-3.5 h-3.5" />}
                  onClick={() => {
                    onClose();
                    onOpenDispatch(transfer);
                  }}
                >
                  Dispatch Shipment
                </Button>
              )}

              {(transfer.status === 'DISPATCHED' || transfer.status === 'PARTIALLY_RECEIVED') &&
                onOpenReceive && (
                  <Button
                    variant="primary"
                    size="sm"
                    icon={<PackageCheck className="w-3.5 h-3.5" />}
                    onClick={() => {
                      onClose();
                      onOpenReceive(transfer);
                    }}
                  >
                    Receive Truck
                  </Button>
                )}
            </div>

            <Button variant="outline" size="sm" onClick={onClose}>
              Close
            </Button>
          </div>
        </div>
      ) : null}
    </Modal>
  );
};
