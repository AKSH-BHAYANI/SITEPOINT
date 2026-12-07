import React, { useState } from 'react';
import { Truck, Plus, Trash2, AlertCircle, Upload, CheckCircle2, ShieldCheck } from 'lucide-react';
import { MaterialTransfer, MaterialTransferItem } from '../../types/material.ts';
import { Modal } from '../ui/Modal.tsx';
import { Button } from '../ui/Button.tsx';

interface DispatchTransferModalProps {
  isOpen: boolean;
  onClose: () => void;
  transfer: any; // material transfer object
  getAuthToken: () => Promise<string | null>;
  onSuccess: () => void;
}

interface TruckInput {
  id: string;
  truckNumber: string;
  driverName: string;
  driverContact: string;
  waybillFile: File | null;
  items: Record<string, string>; // transferItemId -> quantity string
}

export const DispatchTransferModal: React.FC<DispatchTransferModalProps> = ({
  isOpen,
  onClose,
  transfer,
  getAuthToken,
  onSuccess,
}) => {
  const transferItems: any[] = transfer?.material_transfer_items || transfer?.items || [];

  const [trucks, setTrucks] = useState<TruckInput[]>([
    {
      id: 'trk-1',
      truckNumber: '',
      driverName: '',
      driverContact: '',
      waybillFile: null,
      items: transferItems.reduce((acc, it) => {
        const remaining = Math.max(0, (it.requested_quantity || it.requestedQuantity || 0) - (it.dispatched_quantity || it.dispatchedQuantity || 0));
        acc[it.id] = remaining > 0 ? String(remaining) : '0';
        return acc;
      }, {} as Record<string, string>),
    },
  ]);

  const [submitting, setSubmitting] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleAddTruck = () => {
    setTrucks((prev) => [
      ...prev,
      {
        id: `trk-${Date.now()}-${Math.random().toString(36).substring(2, 5)}`,
        truckNumber: '',
        driverName: '',
        driverContact: '',
        waybillFile: null,
        items: transferItems.reduce((acc, it) => {
          acc[it.id] = '0';
          return acc;
        }, {} as Record<string, string>),
      },
    ]);
  };

  const handleRemoveTruck = (id: string) => {
    if (trucks.length <= 1) return;
    setTrucks((prev) => prev.filter((t) => t.id !== id));
  };

  const handleTruckFieldChange = (
    truckId: string,
    field: 'truckNumber' | 'driverName' | 'driverContact',
    value: string
  ) => {
    setTrucks((prev) =>
      prev.map((t) => (t.id === truckId ? { ...t, [field]: value } : t))
    );
  };

  const handleTruckItemQtyChange = (truckId: string, transferItemId: string, value: string) => {
    setTrucks((prev) =>
      prev.map((t) =>
        t.id === truckId
          ? {
              ...t,
              items: {
                ...t.items,
                [transferItemId]: value,
              },
            }
          : t
      )
    );
  };

  const handleFileChange = (truckId: string, file: File | null) => {
    setTrucks((prev) =>
      prev.map((t) => (t.id === truckId ? { ...t, waybillFile: file } : t))
    );
  };

  // Helper to calculate sha256 of file
  const calculateSha256 = async (file: File): Promise<string> => {
    const buffer = await file.arrayBuffer();
    const hashBuffer = await crypto.subtle.digest('SHA-256', buffer);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    // Validate trucks
    for (let i = 0; i < trucks.length; i++) {
      const t = trucks[i];
      if (!t.truckNumber || t.truckNumber.trim().length < 2) {
        setErrorMessage(`Truck #${i + 1}: License plate / truck number must be at least 2 characters.`);
        return;
      }
      if (!t.driverName || t.driverName.trim().length < 2) {
        setErrorMessage(`Truck #${i + 1}: Driver name must be at least 2 characters.`);
        return;
      }

      // Check if truck carries at least one item > 0
      const totalQty = Object.values(t.items).reduce((sum, v) => sum + (parseFloat(v) || 0), 0);
      if (totalQty <= 0) {
        setErrorMessage(`Truck #${i + 1} (${t.truckNumber}): Must be assigned at least one material with dispatched quantity > 0.`);
        return;
      }
    }

    setSubmitting(true);
    try {
      const token = await getAuthToken();
      if (!token) throw new Error('Authentication session token is missing.');

      // 1. Stage any waybill evidence files
      const trucksPayload = [];

      for (const t of trucks) {
        let waybillEvidenceId: string | null = null;
        if (t.waybillFile) {
          const checksum = await calculateSha256(t.waybillFile);
          const stageRes = await fetch('/api/materials/evidence/stage', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              objectKey: `transfers/${transfer.id}/${Date.now()}_${t.waybillFile.name}`,
              originalFilename: t.waybillFile.name,
              mimeType: t.waybillFile.type || 'application/pdf',
              fileSizeBytes: t.waybillFile.size,
              sha256Checksum: checksum,
            }),
          });

          if (!stageRes.ok) {
            const errData = await stageRes.json();
            throw new Error(`Failed to stage waybill for truck ${t.truckNumber}: ${errData.error}`);
          }
          const stageData = await stageRes.json();
          waybillEvidenceId = stageData.uploadId;
        }

        const truckItems = Object.entries(t.items)
          .map(([itemId, qtyStr]) => ({
            transfer_item_id: itemId,
            dispatched_quantity: parseFloat(qtyStr) || 0,
          }))
          .filter((it) => it.dispatched_quantity > 0);

        trucksPayload.push({
          truck_number: t.truckNumber.trim(),
          driver_name: t.driverName.trim(),
          driver_contact: t.driverContact.trim() || undefined,
          waybill_evidence_id: waybillEvidenceId,
          items: truckItems,
        });
      }

      const idempotencyKey = `disp-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;

      const res = await fetch(`/api/materials/transfers/${transfer.id}/dispatch`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          idempotencyKey,
          trucks: trucksPayload,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to dispatch trucks.');
      }

      onSuccess();
      onClose();
    } catch (err: any) {
      setErrorMessage(err.message || 'An unexpected error occurred during dispatch.');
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
          <Truck className="w-5 h-5 text-amber-600" />
          <span>Dispatch Transfer Trucks</span>
        </div>
      }
      subtitle={`Assign trucks, drivers, and quantities for transfer ${transfer?.transfer_number || transfer?.transferNumber || ''}`}
      size="xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {errorMessage && (
          <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 flex items-start space-x-2 text-rose-800 text-xs">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <div>{errorMessage}</div>
          </div>
        )}

        <div className="flex items-center justify-between pb-1">
          <div className="text-xs text-slate-600">
            Configure each truck manifest. Inventory will be automatically deducted from the source site upon dispatch.
          </div>
          <Button
            variant="outline"
            size="sm"
            type="button"
            icon={<Plus className="w-3.5 h-3.5" />}
            onClick={handleAddTruck}
          >
            Add Another Truck
          </Button>
        </div>

        {/* Trucks List */}
        <div className="space-y-4 max-h-[60vh] overflow-y-auto pr-1">
          {trucks.map((truck, idx) => (
            <div
              key={truck.id}
              className="border border-slate-200 rounded-lg p-4 bg-slate-50/70 space-y-3 shadow-2xs"
            >
              <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                <div className="flex items-center space-x-2">
                  <div className="w-6 h-6 rounded bg-amber-500/20 text-amber-900 font-bold text-xs flex items-center justify-center">
                    {idx + 1}
                  </div>
                  <span className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                    Truck Manifest #{idx + 1}
                  </span>
                </div>

                {trucks.length > 1 && (
                  <button
                    type="button"
                    onClick={() => handleRemoveTruck(truck.id)}
                    className="text-slate-400 hover:text-rose-600 p-1 rounded"
                    title="Remove truck"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>

              {/* Vehicle & Driver Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-700 uppercase tracking-wider block">
                    Truck Number (Plate) <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. KDA-452Y"
                    value={truck.truckNumber}
                    onChange={(e) => handleTruckFieldChange(truck.id, 'truckNumber', e.target.value)}
                    className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 font-semibold focus:ring-1 focus:ring-amber-500"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-700 uppercase tracking-wider block">
                    Driver Name <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. John Mwangi"
                    value={truck.driverName}
                    onChange={(e) => handleTruckFieldChange(truck.id, 'driverName', e.target.value)}
                    className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 font-medium focus:ring-1 focus:ring-amber-500"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-700 uppercase tracking-wider block">
                    Driver Contact (Phone)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. +254 712 345678"
                    value={truck.driverContact}
                    onChange={(e) => handleTruckFieldChange(truck.id, 'driverContact', e.target.value)}
                    className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 focus:ring-1 focus:ring-amber-500"
                  />
                </div>
              </div>

              {/* Waybill Document Upload */}
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-slate-700 uppercase tracking-wider block">
                  Waybill / Bill of Lading Document (Optional)
                </label>
                <div className="flex items-center space-x-2">
                  <input
                    type="file"
                    accept=".pdf,image/*"
                    onChange={(e) => handleFileChange(truck.id, e.target.files?.[0] || null)}
                    className="text-xs text-slate-500 file:mr-2 file:py-1 file:px-2.5 file:rounded file:border-0 file:text-xs file:font-semibold file:bg-amber-50 file:text-amber-800 hover:file:bg-amber-100"
                  />
                  {truck.waybillFile && (
                    <span className="text-[11px] text-emerald-700 font-medium flex items-center space-x-1">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>{truck.waybillFile.name}</span>
                    </span>
                  )}
                </div>
              </div>

              {/* Items loaded on this truck */}
              <div className="bg-white border border-slate-200 rounded-lg p-2.5 space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Materials Dispatched on this Truck
                </div>

                <div className="space-y-1.5">
                  {transferItems.map((it: any) => {
                    const mat = it.material_items || it.material || {};
                    const requestedQty = it.requested_quantity || it.requestedQuantity || 0;
                    const alreadyDispatched = it.dispatched_quantity || it.dispatchedQuantity || 0;
                    const remainingToDispatch = Math.max(0, requestedQty - alreadyDispatched);

                    return (
                      <div
                        key={it.id}
                        className="flex items-center justify-between text-xs py-1 border-b border-slate-100 last:border-0"
                      >
                        <div className="flex-1 pr-2">
                          <span className="font-bold text-slate-800">{mat.name || 'Material'}</span>
                          <span className="font-mono text-[10px] text-slate-400 ml-1.5">
                            [{mat.material_code || mat.materialCode}]
                          </span>
                          <span className="text-[10px] text-slate-500 block">
                            Requested: {requestedQty} · Remaining: {remainingToDispatch} {mat.unit}
                          </span>
                        </div>

                        <div className="w-28 flex items-center space-x-1">
                          <input
                            type="number"
                            step="any"
                            min="0"
                            placeholder="0"
                            value={truck.items[it.id] ?? ''}
                            onChange={(e) =>
                              handleTruckItemQtyChange(truck.id, it.id, e.target.value)
                            }
                            className="w-full bg-slate-50 border border-slate-300 rounded px-2 py-1 text-right text-xs font-bold text-slate-900 focus:ring-1 focus:ring-amber-500"
                          />
                          <span className="text-[10px] font-bold text-slate-500">
                            {mat.unit || 'UNIT'}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Footer */}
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
            icon={<Truck className="w-3.5 h-3.5" />}
          >
            Confirm & Dispatch Trucks
          </Button>
        </div>
      </form>
    </Modal>
  );
};
