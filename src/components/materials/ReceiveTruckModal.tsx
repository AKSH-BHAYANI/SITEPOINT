import React, { useState } from 'react';
import { 
  PackageCheck, 
  AlertTriangle, 
  RotateCcw, 
  Upload, 
  CheckCircle2, 
  ShieldAlert, 
  AlertCircle,
  FileCheck
} from 'lucide-react';
import { UserRole } from '../../types/auth.ts';
import { Modal } from '../ui/Modal.tsx';
import { Button } from '../ui/Button.tsx';

interface ReceiveTruckModalProps {
  isOpen: boolean;
  onClose: () => void;
  transfer: any; // material transfer object
  userRole: UserRole;
  getAuthToken: () => Promise<string | null>;
  onSuccess: () => void;
}

interface ReceiptItemRow {
  transferItemId: string;
  name: string;
  unit: string;
  dispatchedQty: number;
  alreadyReceivedQty: number;
  remainingQty: number;
  receivedQty: string;
  varianceQty: string;
  returnedQty: string;
  varianceReason: string;
}

export const ReceiveTruckModal: React.FC<ReceiveTruckModalProps> = ({
  isOpen,
  onClose,
  transfer,
  userRole,
  getAuthToken,
  onSuccess,
}) => {
  const isBoss = userRole === 'boss';
  const isPM = userRole === 'project_manager';
  const canAuthorizeReturns = isBoss || isPM;

  const trucks: any[] = (transfer?.material_transfer_trucks || transfer?.trucks || []).filter(
    (t: any) => t.status !== 'RECEIVED'
  );

  const [selectedTruckId, setSelectedTruckId] = useState<string>(trucks[0]?.id || '');
  const [recipientNotes, setRecipientNotes] = useState<string>('');
  const [evidenceFile, setEvidenceFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const currentTruck = trucks.find((t) => t.id === selectedTruckId) || trucks[0];

  // Helper to build receipt rows for the active truck
  const buildReceiptRows = (trk: any): ReceiptItemRow[] => {
    if (!trk) return [];
    const trkItems: any[] = trk.material_transfer_truck_items || trk.items || [];
    const transferItems: any[] = transfer?.material_transfer_items || transfer?.items || [];

    return trkItems.map((ti: any) => {
      const matchTrf = transferItems.find((t) => t.id === ti.transfer_item_id);
      const mat = matchTrf?.material_items || matchTrf?.material || {};
      const dispatched = parseFloat(ti.dispatched_quantity || ti.dispatchedQuantity || 0);
      const received = parseFloat(ti.received_quantity || ti.receivedQuantity || 0);
      const variance = parseFloat(ti.variance_quantity || ti.varianceQuantity || 0);
      const returned = parseFloat(ti.returned_quantity || ti.returnedQuantity || 0);
      const remaining = Math.max(0, dispatched - (received + variance + returned));

      return {
        transferItemId: ti.transfer_item_id || ti.transferItemId,
        name: mat.name || 'Material Item',
        unit: mat.unit || 'UNIT',
        dispatchedQty: dispatched,
        alreadyReceivedQty: received,
        remainingQty: remaining,
        receivedQty: String(remaining), // default to receiving the remaining quantity
        varianceQty: '0',
        returnedQty: '0',
        varianceReason: '',
      };
    });
  };

  const [rows, setRows] = useState<ReceiptItemRow[]>(() => buildReceiptRows(currentTruck));

  // Sync rows when changing selected truck
  const handleSelectTruck = (truckId: string) => {
    setSelectedTruckId(truckId);
    const trk = trucks.find((t) => t.id === truckId);
    setRows(buildReceiptRows(trk));
  };

  const handleRowChange = (
    transferItemId: string,
    field: 'receivedQty' | 'varianceQty' | 'returnedQty' | 'varianceReason',
    value: string
  ) => {
    setRows((prev) =>
      prev.map((r) => (r.transferItemId === transferItemId ? { ...r, [field]: value } : r))
    );
  };

  const calculateSha256 = async (file: File): Promise<string> => {
    const buffer = await file.arrayBuffer();
    const hashBuffer = await crypto.subtle.digest('SHA-256', buffer);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!selectedTruckId) {
      setErrorMessage('Please select a truck to receive.');
      return;
    }

    // Validate rows
    const receiptItemsPayload: any[] = [];
    let totalProcessed = 0;

    for (const r of rows) {
      const rQty = parseFloat(r.receivedQty) || 0;
      const vQty = parseFloat(r.varianceQty) || 0;
      const retQty = parseFloat(r.returnedQty) || 0;

      if (rQty < 0 || vQty < 0 || retQty < 0) {
        setErrorMessage(`Quantities for ${r.name} cannot be negative.`);
        return;
      }

      if (rQty + vQty + retQty > r.remainingQty) {
        setErrorMessage(
          `Total of Received (${rQty}) + Variance (${vQty}) + Returned (${retQty}) exceeds remaining shipment on truck (${r.remainingQty}) for ${r.name}.`
        );
        return;
      }

      // Check return authorization
      if (retQty > 0 && !canAuthorizeReturns) {
        setErrorMessage(
          `Access Denied: Site Engineers cannot authorize inventory returns to the source site. Please have a Project Manager or Boss authorize this return.`
        );
        return;
      }

      // Reason required if shortage or return
      if ((vQty > 0 || retQty > 0) && (!r.varianceReason || r.varianceReason.trim().length < 2)) {
        setErrorMessage(
          `Please provide an explanation / reason for transit variance or returned stock on ${r.name}.`
        );
        return;
      }

      totalProcessed += rQty + vQty + retQty;

      receiptItemsPayload.push({
        transfer_item_id: r.transferItemId,
        received_qty: rQty,
        variance_qty: vQty,
        returned_qty: retQty,
        variance_reason: r.varianceReason.trim() || undefined,
      });
    }

    if (totalProcessed <= 0) {
      setErrorMessage('You must receive, report variance, or return at least some quantity.');
      return;
    }

    setSubmitting(true);
    try {
      const token = await getAuthToken();
      if (!token) throw new Error('Authentication session token is missing.');

      // Stage evidence if attached
      const evidenceIds: string[] = [];
      if (evidenceFile) {
        const checksum = await calculateSha256(evidenceFile);
        const stageRes = await fetch('/api/materials/evidence/stage', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            objectKey: `transfers/${transfer.id}/receipt_${Date.now()}_${evidenceFile.name}`,
            originalFilename: evidenceFile.name,
            mimeType: evidenceFile.type || 'application/pdf',
            fileSizeBytes: evidenceFile.size,
            sha256Checksum: checksum,
          }),
        });

        if (!stageRes.ok) {
          const errData = await stageRes.json();
          throw new Error(`Failed to stage delivery evidence: ${errData.error}`);
        }
        const stageData = await stageRes.json();
        evidenceIds.push(stageData.uploadId);
      }

      const idempotencyKey = `rcv-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;

      const res = await fetch(`/api/materials/transfers/${transfer.id}/receive`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          truckId: selectedTruckId,
          receiptItems: receiptItemsPayload,
          evidenceIds,
          recipientNotes: recipientNotes.trim() || undefined,
          idempotencyKey,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to process truck receipt.');
      }

      onSuccess();
      onClose();
    } catch (err: any) {
      setErrorMessage(err.message || 'An unexpected error occurred during receiving.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={
        <div className="flex items-center space-x-2">
          <PackageCheck className="w-5 h-5 text-emerald-600" />
          <span>Receive Truck Shipment</span>
        </div>
      }
      subtitle={`Verify received materials, transit shortages, and returns for ${transfer?.transfer_number || transfer?.transferNumber || ''}`}
      size="xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {errorMessage && (
          <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 flex items-start space-x-2 text-rose-800 text-xs">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <div>{errorMessage}</div>
          </div>
        )}

        {/* Truck Selection Header */}
        <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="space-y-1">
            <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block">
              Receiving Truck <span className="text-rose-500">*</span>
            </label>
            <select
              value={selectedTruckId}
              onChange={(e) => handleSelectTruck(e.target.value)}
              className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-900 focus:ring-1 focus:ring-amber-500"
            >
              {trucks.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.truck_number || t.truckNumber} ({t.driver_name || t.driverName}) — {t.status}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-2 space-y-1">
            <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block">
              Recipient Verification Notes
            </label>
            <input
              type="text"
              placeholder="e.g. Inspected shipment on arrival; offloaded into warehouse bay 3"
              value={recipientNotes}
              onChange={(e) => setRecipientNotes(e.target.value)}
              className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 focus:ring-1 focus:ring-amber-500"
            />
          </div>
        </div>

        {/* Proof of Delivery / Signed Waybill Staging */}
        <div className="p-3 border border-slate-200 rounded-lg bg-slate-50/50 space-y-1.5">
          <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block">
            Attach Signed Proof of Delivery / Waybill (Protected)
          </label>
          <div className="flex items-center space-x-2">
            <input
              type="file"
              accept=".pdf,image/*"
              onChange={(e) => setEvidenceFile(e.target.files?.[0] || null)}
              className="text-xs text-slate-500 file:mr-2 file:py-1 file:px-2.5 file:rounded file:border-0 file:text-xs file:font-semibold file:bg-emerald-50 file:text-emerald-800 hover:file:bg-emerald-100"
            />
            {evidenceFile && (
              <span className="text-[11px] text-emerald-700 font-medium flex items-center space-x-1">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{evidenceFile.name}</span>
              </span>
            )}
          </div>
          <span className="text-[11px] text-slate-400 block">
            Protected document: Once uploaded, file is securely retained and viewable strictly by Company Boss.
          </span>
        </div>

        {/* Receipt Line Items Table */}
        <div className="border border-slate-200 rounded-lg overflow-hidden shadow-2xs">
          <div className="bg-slate-100 px-3 py-2 border-b border-slate-200 flex items-center justify-between text-xs font-bold text-slate-800 uppercase tracking-wider">
            <span>Material Inspection & Quantities</span>
            {!canAuthorizeReturns && (
              <span className="text-[10px] text-amber-700 lowercase font-medium">
                (returns to source site require PM or Boss authorization)
              </span>
            )}
          </div>

          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 text-[10px] font-bold uppercase tracking-wider border-b border-slate-200">
              <tr>
                <th className="px-3 py-2">Material</th>
                <th className="px-3 py-2 text-right">Dispatched</th>
                <th className="px-3 py-2 text-right">Remaining</th>
                <th className="px-3 py-2 text-right w-24">Accepted (+)</th>
                <th className="px-3 py-2 text-right w-24">Shortage (~)</th>
                <th className="px-3 py-2 text-right w-24">Return (←)</th>
                <th className="px-3 py-2">Variance / Return Reason</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((row) => (
                <tr key={row.transferItemId} className="hover:bg-slate-50/70">
                  <td className="px-3 py-2.5">
                    <span className="font-bold text-slate-900 block">{row.name}</span>
                    <span className="text-[10px] text-slate-400 font-bold uppercase">{row.unit}</span>
                  </td>

                  <td className="px-3 py-2.5 text-right font-semibold text-slate-700">
                    {row.dispatchedQty}
                  </td>

                  <td className="px-3 py-2.5 text-right font-bold text-amber-800">
                    {row.remainingQty}
                  </td>

                  {/* Accepted Quantity (Destination Stock +) */}
                  <td className="px-3 py-2.5 text-right">
                    <input
                      type="number"
                      step="any"
                      min="0"
                      max={row.remainingQty}
                      value={row.receivedQty}
                      onChange={(e) =>
                        handleRowChange(row.transferItemId, 'receivedQty', e.target.value)
                      }
                      className="w-20 bg-emerald-50/40 border border-emerald-300 rounded px-2 py-1 text-right text-xs font-bold text-emerald-900 focus:ring-1 focus:ring-emerald-500"
                    />
                  </td>

                  {/* Shortage / Damage Variance (Loss) */}
                  <td className="px-3 py-2.5 text-right">
                    <input
                      type="number"
                      step="any"
                      min="0"
                      max={row.remainingQty}
                      value={row.varianceQty}
                      onChange={(e) =>
                        handleRowChange(row.transferItemId, 'varianceQty', e.target.value)
                      }
                      className="w-20 bg-amber-50/40 border border-amber-300 rounded px-2 py-1 text-right text-xs font-bold text-amber-900 focus:ring-1 focus:ring-amber-500"
                    />
                  </td>

                  {/* Return to Source Site (Restores Source Stock) */}
                  <td className="px-3 py-2.5 text-right">
                    <input
                      type="number"
                      step="any"
                      min="0"
                      max={row.remainingQty}
                      disabled={!canAuthorizeReturns}
                      value={row.returnedQty}
                      onChange={(e) =>
                        handleRowChange(row.transferItemId, 'returnedQty', e.target.value)
                      }
                      title={!canAuthorizeReturns ? 'Returns require PM or Boss authorization' : 'Return to source inventory'}
                      className={`w-20 border rounded px-2 py-1 text-right text-xs font-bold ${
                        canAuthorizeReturns
                          ? 'bg-rose-50/40 border-rose-300 text-rose-900 focus:ring-1 focus:ring-rose-500'
                          : 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed'
                      }`}
                    />
                  </td>

                  {/* Variance Reason */}
                  <td className="px-3 py-2.5">
                    <input
                      type="text"
                      placeholder="e.g. 2 bags torn in transit"
                      value={row.varianceReason}
                      onChange={(e) =>
                        handleRowChange(row.transferItemId, 'varianceReason', e.target.value)
                      }
                      className="w-full bg-white border border-slate-200 rounded px-2 py-1 text-xs text-slate-800 focus:ring-1 focus:ring-amber-500"
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Footer Actions */}
        <div className="pt-3 border-t border-slate-200 flex items-center justify-end space-x-2">
          <Button variant="outline" size="sm" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button
            variant="primary"
            size="sm"
            type="submit"
            loading={submitting}
            disabled={submitting}
            icon={<PackageCheck className="w-3.5 h-3.5" />}
          >
            Confirm & Complete Receipt
          </Button>
        </div>
      </form>
    </Modal>
  );
};
