import React, { useState } from 'react';
import { Plus, Trash2, AlertCircle, FileText, Calendar, AlertTriangle, Layers } from 'lucide-react';
import { MaterialItem, MaterialRequestUrgency } from '../../types/material.ts';
import { Site } from '../../types/site.ts';
import { Modal } from '../ui/Modal.tsx';
import { Button } from '../ui/Button.tsx';

interface CreateRequestModalProps {
  isOpen: boolean;
  onClose: () => void;
  sites: Site[];
  materials: MaterialItem[];
  defaultSiteId?: string | null;
  getAuthToken: () => Promise<string | null>;
  onSuccess: (requestId: string) => void;
}

interface RequestItemInput {
  id: string;
  materialItemId: string;
  quantity: string;
}

export const CreateRequestModal: React.FC<CreateRequestModalProps> = ({
  isOpen,
  onClose,
  sites,
  materials,
  defaultSiteId,
  getAuthToken,
  onSuccess,
}) => {
  const [siteId, setSiteId] = useState<string>(defaultSiteId || (sites[0]?.id ?? ''));
  const [urgency, setUrgency] = useState<MaterialRequestUrgency>('ROUTINE');
  const [requiredByDate, setRequiredByDate] = useState<string>(() => {
    const d = new Date();
    d.setDate(d.getDate() + 7);
    return d.toISOString().split('T')[0];
  });
  const [notes, setNotes] = useState<string>('');
  const [submitImmediately, setSubmitImmediately] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const activeMaterials = materials.filter((m) => m.status === 'active');
  const activeSites = sites.filter((s) => s.status === 'active');

  const [items, setItems] = useState<RequestItemInput[]>([
    {
      id: 'item-1',
      materialItemId: activeMaterials[0]?.id || '',
      quantity: '',
    },
  ]);

  const handleAddItem = () => {
    setItems((prev) => [
      ...prev,
      {
        id: `item-${Date.now()}-${Math.random().toString(36).substring(2, 5)}`,
        materialItemId: activeMaterials[0]?.id || '',
        quantity: '',
      },
    ]);
  };

  const handleRemoveItem = (id: string) => {
    if (items.length <= 1) return;
    setItems((prev) => prev.filter((i) => i.id !== id));
  };

  const handleItemChange = (id: string, field: 'materialItemId' | 'quantity', value: string) => {
    setItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, [field]: value } : item))
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!siteId) {
      setErrorMessage('Please select a construction site.');
      return;
    }

    if (!requiredByDate) {
      setErrorMessage('Please select a required-by date.');
      return;
    }

    // Validate items
    const parsedItems: { materialItemId: string; requestedQuantity: number }[] = [];
    const usedMaterials = new Set<string>();

    for (const item of items) {
      if (!item.materialItemId) {
        setErrorMessage('Please select a material for all line items.');
        return;
      }
      if (usedMaterials.has(item.materialItemId)) {
        setErrorMessage('Duplicate material selected. Please combine quantities into a single item.');
        return;
      }
      usedMaterials.add(item.materialItemId);

      const qty = parseFloat(item.quantity);
      if (isNaN(qty) || qty <= 0) {
        setErrorMessage('All item quantities must be greater than zero.');
        return;
      }
      parsedItems.push({
        materialItemId: item.materialItemId,
        requestedQuantity: qty,
      });
    }

    setSubmitting(true);
    try {
      const token = await getAuthToken();
      if (!token) throw new Error('Authentication session token is missing.');

      const idempotencyKey = `req-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;

      // 1. Create Draft Request
      const res = await fetch('/api/materials/requests', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          siteId,
          requiredByDate,
          urgency,
          notes: notes.trim() || undefined,
          items: parsedItems,
          idempotencyKey,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to create material request.');
      }

      const createdRequestId = data.request?.id || data.request?.request_id;

      // 2. Submit immediately if requested
      if (submitImmediately && createdRequestId) {
        const submitKey = `sub-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
        const submitRes = await fetch(`/api/materials/requests/${createdRequestId}/submit`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            idempotencyKey: submitKey,
            notes: 'Submitted on creation',
          }),
        });

        if (!submitRes.ok) {
          const submitData = await submitRes.json();
          // Created as draft, but submit failed
          throw new Error(`Draft created (#${createdRequestId}), but immediate submit failed: ${submitData.error}`);
        }
      }

      onSuccess(createdRequestId);
      onClose();
    } catch (err: any) {
      setErrorMessage(err.message || 'An unexpected error occurred.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Create Material Request"
      subtitle="Request construction materials and equipment for an active jobsite"
      size="lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {errorMessage && (
          <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 flex items-start space-x-2 text-rose-800 text-xs">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <div>{errorMessage}</div>
          </div>
        )}

        {/* Site and Urgency Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="sm:col-span-2 space-y-1">
            <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block">
              Target Site <span className="text-rose-500">*</span>
            </label>
            <select
              value={siteId}
              onChange={(e) => setSiteId(e.target.value)}
              className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 text-xs font-semibold text-slate-900 focus:outline-hidden focus:ring-1 focus:ring-amber-500"
              required
            >
              {activeSites.length === 0 ? (
                <option value="">No active sites assigned</option>
              ) : (
                activeSites.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.code} — {s.name}
                  </option>
                ))
              )}
            </select>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block">
              Urgency <span className="text-rose-500">*</span>
            </label>
            <select
              value={urgency}
              onChange={(e) => setUrgency(e.target.value as MaterialRequestUrgency)}
              className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 text-xs font-semibold text-slate-900 focus:outline-hidden focus:ring-1 focus:ring-amber-500"
            >
              <option value="LOW">Low</option>
              <option value="ROUTINE">Routine</option>
              <option value="URGENT">Urgent</option>
              <option value="CRITICAL">Critical</option>
            </select>
          </div>
        </div>

        {/* Required Date & Notes Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="space-y-1">
            <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block">
              Required By <span className="text-rose-500">*</span>
            </label>
            <input
              type="date"
              value={requiredByDate}
              onChange={(e) => setRequiredByDate(e.target.value)}
              className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 text-xs text-slate-900 font-medium focus:outline-hidden focus:ring-1 focus:ring-amber-500"
              required
            />
          </div>

          <div className="sm:col-span-2 space-y-1">
            <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block">
              Notes & Purpose
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g., Pouring floor slabs for Sector B; urgently required"
              className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 text-xs text-slate-900 focus:outline-hidden focus:ring-1 focus:ring-amber-500"
            />
          </div>
        </div>

        {/* Line Items List */}
        <div className="border border-slate-200 rounded-lg p-3 bg-slate-50/50 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <Layers className="w-4 h-4 text-amber-600" />
              <span className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                Requested Materials ({items.length})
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
            {items.map((item, idx) => {
              const selectedMat = activeMaterials.find((m) => m.id === item.materialItemId);
              return (
                <div
                  key={item.id}
                  className="bg-white border border-slate-200/90 rounded-lg p-2.5 flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shadow-2xs"
                >
                  <span className="text-[11px] font-bold text-slate-400 w-5 shrink-0">
                    #{idx + 1}
                  </span>

                  {/* Material selection */}
                  <div className="flex-1">
                    <select
                      value={item.materialItemId}
                      onChange={(e) => handleItemChange(item.id, 'materialItemId', e.target.value)}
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
                  </div>

                  {/* Quantity input */}
                  <div className="w-full sm:w-36 flex items-center space-x-1.5">
                    <input
                      type="number"
                      step="any"
                      min="0.01"
                      placeholder="Qty"
                      value={item.quantity}
                      onChange={(e) => handleItemChange(item.id, 'quantity', e.target.value)}
                      className="w-full bg-slate-50 border border-slate-300 rounded-md px-2.5 py-1.5 text-xs text-slate-900 font-bold focus:ring-1 focus:ring-amber-500"
                      required
                    />
                    <span className="text-[11px] font-bold text-slate-500 bg-slate-100 border border-slate-200 rounded px-1.5 py-1 shrink-0 uppercase">
                      {selectedMat ? selectedMat.unit : 'UNIT'}
                    </span>
                  </div>

                  {/* Remove button */}
                  <button
                    type="button"
                    onClick={() => handleRemoveItem(item.id)}
                    disabled={items.length <= 1}
                    className="text-slate-400 hover:text-rose-600 disabled:opacity-30 disabled:cursor-not-allowed p-1.5 rounded transition-colors"
                    title="Remove item"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        {/* Immediate submit toggle */}
        <div className="flex items-center space-x-2 pt-1">
          <input
            type="checkbox"
            id="submitImmediately"
            checked={submitImmediately}
            onChange={(e) => setSubmitImmediately(e.target.checked)}
            className="rounded border-slate-300 text-amber-600 focus:ring-amber-500 h-4 w-4"
          />
          <label htmlFor="submitImmediately" className="text-xs font-medium text-slate-700 cursor-pointer">
            Submit immediately for Project Manager / Boss review (skips Draft state)
          </label>
        </div>

        {/* Footer actions */}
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
            {submitImmediately ? 'Create & Submit Request' : 'Save as Draft'}
          </Button>
        </div>
      </form>
    </Modal>
  );
};
