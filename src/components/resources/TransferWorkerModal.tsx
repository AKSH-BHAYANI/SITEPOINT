import React, { useState } from 'react';
import { AlertCircle, ArrowRightLeft, Building2 } from 'lucide-react';
import { Worker } from '../../types/resource.ts';
import { Site } from '../../types/site.ts';
import { Modal } from '../ui/Modal.tsx';
import { Button } from '../ui/Button.tsx';
import { Select } from '../ui/Select.tsx';
import { getValidAuthToken } from '../../lib/supabase.ts';

interface TransferWorkerModalProps {
  isOpen: boolean;
  onClose: () => void;
  worker: Worker | null;
  sites: Site[];
  onSuccess: () => void;
}

export const TransferWorkerModal: React.FC<TransferWorkerModalProps> = ({
  isOpen,
  onClose,
  worker,
  sites,
  onSuccess,
}) => {
  const [toSiteId, setToSiteId] = useState('');
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  React.useEffect(() => {
    if (worker) {
      setToSiteId('');
      setReason('');
      setError(null);
    }
  }, [worker]);

  if (!worker) return null;

  const currentSite = sites.find((s) => s.id === worker.currentSiteId);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (toSiteId === worker.currentSiteId) {
      setError('Worker is already assigned to this site.');
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      const token = await getValidAuthToken();
      if (!token) throw new Error('Authentication session not found.');

      const res = await fetch(`/api/resources/workers/${worker.id}/transfer`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          toSiteId: toSiteId || null,
          reason: reason.trim() || undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to transfer worker.');
      }

      onSuccess();
      onClose();
    } catch (err: any) {
      setError(err.message || 'Error executing transfer.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Transfer Worker Between Sites"
      subtitle={`Reassigning ${worker.workerCode} — ${worker.fullName}`}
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
            <span>Current Assignment:</span>
            <span className="font-semibold text-slate-800">
              {currentSite ? `${currentSite.code} - ${currentSite.name}` : 'Unassigned / Central Yard'}
            </span>
          </div>
        </div>

        <div>
          <Select
            label="Destination Construction Site *"
            value={toSiteId}
            onChange={(e) => setToSiteId(e.target.value)}
            options={[
              { label: 'Unassigned / Central Yard Pool', value: '' },
              ...sites
                .filter((s) => s.id !== worker.currentSiteId)
                .map((s) => ({ label: `${s.code} - ${s.name}`, value: s.id })),
            ]}
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Transfer Reason / Field Notes
          </label>
          <textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="e.g. Reinforcement crew reinforcement required on Tower B slabs"
            rows={3}
            className="w-full text-xs rounded-lg border border-slate-200 p-2.5 focus:outline-none focus:ring-2 focus:ring-amber-500"
          />
        </div>

        <div className="flex justify-end space-x-2 pt-2 border-t border-slate-100">
          <Button variant="outline" size="sm" type="button" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button variant="primary" size="sm" type="submit" disabled={submitting}>
            {submitting ? 'Transferring...' : 'Execute Transfer'}
          </Button>
        </div>
      </form>
    </Modal>
  );
};
