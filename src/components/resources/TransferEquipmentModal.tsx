import React, { useState } from 'react';
import { AlertCircle, Truck, Building2 } from 'lucide-react';
import { Equipment } from '../../types/resource.ts';
import { Site } from '../../types/site.ts';
import { Modal } from '../ui/Modal.tsx';
import { Button } from '../ui/Button.tsx';
import { Select } from '../ui/Select.tsx';
import { getValidAuthToken } from '../../lib/supabase.ts';

interface TransferEquipmentModalProps {
  isOpen: boolean;
  onClose: () => void;
  equipment: Equipment | null;
  sites: Site[];
  onSuccess: () => void;
}

export const TransferEquipmentModal: React.FC<TransferEquipmentModalProps> = ({
  isOpen,
  onClose,
  equipment,
  sites,
  onSuccess,
}) => {
  const [toSiteId, setToSiteId] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  React.useEffect(() => {
    if (equipment) {
      setToSiteId('');
      setNotes('');
      setError(null);
    }
  }, [equipment]);

  if (!equipment) return null;

  const currentSite = sites.find((s) => s.id === equipment.currentSiteId);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (toSiteId === equipment.currentSiteId) {
      setError('Equipment is already deployed to this site.');
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      const token = await getValidAuthToken();
      if (!token) throw new Error('Authentication session not found.');

      const res = await fetch(`/api/resources/equipment/${equipment.id}/movement`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          toSiteId: toSiteId || null,
          notes: notes.trim() || undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to dispatch equipment transfer.');
      }

      onSuccess();
      onClose();
    } catch (err: any) {
      setError(err.message || 'Error transferring equipment.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Dispatch Equipment Transfer"
      subtitle={`Mobilizing ${equipment.assetCode} — ${equipment.name}`}
      size="md"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center space-x-2">
            <AlertCircle className="w-4 h-4 shrink-0 text-rose-500" />
            <span>{error}</span>
          </div>
        )}

        <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs space-y-1">
          <div className="flex items-center space-x-2 text-slate-600">
            <Building2 className="w-3.5 h-3.5 text-slate-400" />
            <span>Current Location:</span>
            <span className="font-semibold text-slate-800">
              {currentSite ? `${currentSite.code} - ${currentSite.name}` : 'Central Yard / Equipment Depot'}
            </span>
          </div>
        </div>

        <div>
          <Select
            label="Destination Jobsite *"
            value={toSiteId}
            onChange={(e) => setToSiteId(e.target.value)}
            options={[
              { label: 'Central Equipment Depot / Warehouse', value: '' },
              ...sites
                .filter((s) => s.id !== equipment.currentSiteId)
                .map((s) => ({ label: `${s.code} - ${s.name}`, value: s.id })),
            ]}
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Dispatch & Transport Notes
          </label>
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="e.g. Lowbed trailer transport dispatched via logistics contractor"
            rows={3}
            className="w-full text-xs rounded-lg border border-slate-200 p-2.5 focus:outline-none focus:ring-2 focus:ring-amber-500"
          />
        </div>

        <div className="flex justify-end space-x-2 pt-2 border-t border-slate-100">
          <Button variant="outline" size="sm" type="button" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button variant="primary" size="sm" type="submit" disabled={submitting}>
            {submitting ? 'Dispatching...' : 'Dispatch Equipment'}
          </Button>
        </div>
      </form>
    </Modal>
  );
};
