import React, { useState, useEffect } from 'react';
import { Truck, Plus, Trash2, AlertCircle, ArrowRight, Layers, FileText } from 'lucide-react';
import { MaterialItem, SiteStock } from '../../types/material.ts';
import { Site } from '../../types/site.ts';
import { Modal } from '../ui/Modal.tsx';
import { Button } from '../ui/Button.tsx';

interface CreateTransferModalProps {
  isOpen: boolean;
  onClose: () => void;
  sites: Site[];
  materials: MaterialItem[];
  getAuthToken: () => Promise<string | null>;
  onSuccess: (transferId: string) => void;
}

interface TransferItemInput {
  id: string;
  materialItemId: string;
  requestedQuantity: string;
}

export const CreateTransferModal: React.FC<CreateTransferModalProps> = ({
  isOpen,
  onClose,
  sites,
  materials,
  getAuthToken,
  onSuccess,
}) => {
  const activeSites = sites.filter((s) => s.status === 'active');
  const activeMaterials = materials.filter((m) => m.status === 'active');

  const [sourceSiteId, setSourceSiteId] = useState<string>(activeSites[0]?.id || '');
  const [destinationSiteId, setDestinationSiteId] = useState<string>(
    activeSites[1]?.id || (activeSites[0]?.id !== '' ? activeSites[0]?.id : '')
  );
  const [notes, setNotes] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Source site stock cache to show inventory availability
  const [sourceStock, setSourceStock] = useState<Record<string, number>>({});
  const [loadingStock, setLoadingStock] = useState<boolean>(false);

  const [items, setItems] = useState<TransferItemInput[]>([
    {
      id: 'it-1',
      materialItemId: activeMaterials[0]?.id || '',
      requestedQuantity: '',
    },
  ]);

  // Fetch source site stock to display live available balances
  useEffect(() => {
    const fetchSourceStock = async () => {
      if (!sourceSiteId) return;
      setLoadingStock(true);
      try {
        const token = await getAuthToken();
        if (!token) return;

        const res = await fetch(`/api/materials/stock?siteId=${encodeURIComponent(sourceSiteId)}`, {
          headers: { Authorization: `Bearer ${token}` },
        });

        if (res.ok) {
          const data = await res.json();
          const map: Record<string, number> = {};
          (data.stock || []).forEach((s: any) => {
            map[s.materialItemId || s.material_item_id] = parseFloat(s.quantity) || 0;
          });
          setSourceStock(map);
        }
      } catch {
        // quiet error on stock peek
      } finally {
        setLoadingStock(false);
      }
    };

    if (isOpen && sourceSiteId) {
      fetchSourceStock();
    }
  }, [isOpen, sourceSiteId, getAuthToken]);

  const handleAddItem = () => {
    setItems((prev) => [
      ...prev,
      {
        id: `it-${Date.now()}-${Math.random().toString(36).substring(2, 5)}`,
        materialItemId: activeMaterials[0]?.id || '',
        requestedQuantity: '',
      },
    ]);
  };

  const handleRemoveItem = (id: string) => {
    if (items.length <= 1) return;
    setItems((prev) => prev.filter((i) => i.id !== id));
  };

  const handleItemChange = (id: string, field: 'materialItemId' | 'requestedQuantity', value: string) => {
    setItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, [field]: value } : item))
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!sourceSiteId || !destinationSiteId) {
      setErrorMessage('Please select both source and destination sites.');
      return;
    }

    if (sourceSiteId === destinationSiteId) {
      setErrorMessage('Source and Destination sites must be different construction sites.');
      return;
    }

    // Validate items
    const parsedItems: { materialItemId: string; requestedQuantity: number }[] = [];
    const used = new Set<string>();

    for (const it of items) {
      if (!it.materialItemId) {
        setErrorMessage('Select a material for every transfer item.');
        return;
      }
      if (used.has(it.materialItemId)) {
        setErrorMessage('Duplicate material selected. Please combine quantities.');
        return;
      }
      used.add(it.materialItemId);

      const qty = parseFloat(it.requestedQuantity);
      if (isNaN(qty) || qty <= 0) {
        setErrorMessage('Requested quantities must be greater than zero.');
        return;
      }

      parsedItems.push({
        materialItemId: it.materialItemId,
        requestedQuantity: qty,
      });
    }

    setSubmitting(true);
    try {
      const token = await getAuthToken();
      if (!token) throw new Error('Authentication session token is missing.');

      const idempotencyKey = `trf-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;

      const res = await fetch('/api/materials/transfers', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          sourceSiteId,
          destinationSiteId,
          notes: notes.trim() || undefined,
          items: parsedItems,
          idempotencyKey,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to create material transfer.');
      }

      const createdTransferId = data.transfer?.id || data.transfer?.transfer_id;
      onSuccess(createdTransferId);
      onClose();
    } catch (err: any) {
      setErrorMessage(err.message || 'An unexpected error occurred while creating the transfer.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Create Inter-Site Material Transfer"
      subtitle="Schedule transfer of construction inventory between authorized sites"
      size="lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {errorMessage && (
          <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 flex items-start space-x-2 text-rose-800 text-xs">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <div>{errorMessage}</div>
          </div>
        )}

        {/* Source and Destination Site Selectors */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 bg-slate-50 border border-slate-200 rounded-xl">
          <div className="space-y-1">
            <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block">
              Origin (Source Site) <span className="text-rose-500">*</span>
            </label>
            <select
              value={sourceSiteId}
              onChange={(e) => setSourceSiteId(e.target.value)}
              className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs font-semibold text-slate-900 focus:ring-1 focus:ring-amber-500"
              required
            >
              {activeSites.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.code} — {s.name}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block">
              Destination Site <span className="text-rose-500">*</span>
            </label>
            <select
              value={destinationSiteId}
              onChange={(e) => setDestinationSiteId(e.target.value)}
              className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs font-semibold text-slate-900 focus:ring-1 focus:ring-amber-500"
              required
            >
              {activeSites.map((s) => (
                <option key={s.id} value={s.id} disabled={s.id === sourceSiteId}>
                  {s.code} — {s.name} {s.id === sourceSiteId ? '(Source)' : ''}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-2 space-y-1 pt-1">
            <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block">
              Transfer Notes & Waybill Remarks
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g., Transferring extra rebar bundle from Phase 1 to Phase 2 foundation"
              className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs text-slate-900 focus:ring-1 focus:ring-amber-500"
            />
          </div>
        </div>

        {/* Transfer Items */}
        <div className="border border-slate-200 rounded-xl p-3 bg-slate-50/50 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <Layers className="w-4 h-4 text-amber-600" />
              <span className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                Materials to Transfer ({items.length})
              </span>
            </div>
            <button
              type="button"
              onClick={handleAddItem}
              className="inline-flex items-center space-x-1 text-xs font-bold text-amber-700 hover:text-amber-800 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Material</span>
            </button>
          </div>

          <div className="space-y-2">
            {items.map((it, idx) => {
              const selectedMat = activeMaterials.find((m) => m.id === it.materialItemId);
              const availableInSource = sourceStock[it.materialItemId] ?? 0;

              return (
                <div
                  key={it.id}
                  className="bg-white border border-slate-200/90 rounded-lg p-2.5 flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shadow-2xs"
                >
                  <span className="text-[11px] font-bold text-slate-400 w-5 shrink-0">
                    #{idx + 1}
                  </span>

                  {/* Material dropdown */}
                  <div className="flex-1">
                    <select
                      value={it.materialItemId}
                      onChange={(e) => handleItemChange(it.id, 'materialItemId', e.target.value)}
                      className="w-full bg-slate-50 border border-slate-300 rounded-md px-2.5 py-1.5 text-xs text-slate-900 font-medium focus:ring-1 focus:ring-amber-500"
                      required
                    >
                      <option value="">Select a catalog material...</option>
                      {activeMaterials.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.materialCode} — {m.name} ({m.unit})
                        </option>
                      ))}
                    </select>

                    {/* Available source stock indicator */}
                    {selectedMat && (
                      <div className="mt-1 text-[10px] text-slate-500 flex items-center space-x-1">
                        <span>Source site balance:</span>
                        <span className={`font-bold ${availableInSource > 0 ? 'text-emerald-700' : 'text-rose-600'}`}>
                          {availableInSource} {selectedMat.unit}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Quantity input */}
                  <div className="w-full sm:w-36 flex items-center space-x-1.5">
                    <input
                      type="number"
                      step="any"
                      min="0.01"
                      placeholder="Qty"
                      value={it.requestedQuantity}
                      onChange={(e) => handleItemChange(it.id, 'requestedQuantity', e.target.value)}
                      className="w-full bg-slate-50 border border-slate-300 rounded-md px-2.5 py-1.5 text-xs text-slate-900 font-bold focus:ring-1 focus:ring-amber-500"
                      required
                    />
                    <span className="text-[11px] font-bold text-slate-500 bg-slate-100 border border-slate-200 rounded px-1.5 py-1 shrink-0 uppercase">
                      {selectedMat ? selectedMat.unit : 'UNIT'}
                    </span>
                  </div>

                  {/* Remove */}
                  <button
                    type="button"
                    onClick={() => handleRemoveItem(it.id)}
                    disabled={items.length <= 1}
                    className="text-slate-400 hover:text-rose-600 disabled:opacity-30 disabled:cursor-not-allowed p-1.5 rounded transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              );
            })}
          </div>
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
            disabled={submitting || items.length === 0}
          >
            Create Transfer Manifest
          </Button>
        </div>
      </form>
    </Modal>
  );
};
