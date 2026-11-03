import React, { useState } from 'react';
import { AlertCircle, UserPlus, HardHat } from 'lucide-react';
import { WorkerTrade } from '../../types/resource.ts';
import { Site } from '../../types/site.ts';
import { Modal } from '../ui/Modal.tsx';
import { Button } from '../ui/Button.tsx';
import { Input } from '../ui/Input.tsx';
import { Select } from '../ui/Select.tsx';
import { getValidAuthToken } from '../../lib/supabase.ts';

interface CreateWorkerModalProps {
  isOpen: boolean;
  onClose: () => void;
  sites: Site[];
  initialSiteId?: string | null;
  onSuccess: () => void;
}

const TRADES: { label: string; value: WorkerTrade }[] = [
  { label: 'Mason', value: 'mason' },
  { label: 'Electrician', value: 'electrician' },
  { label: 'Carpenter', value: 'carpenter' },
  { label: 'Plumber', value: 'plumber' },
  { label: 'Welder', value: 'welder' },
  { label: 'Bar Bender', value: 'bar_bender' },
  { label: 'Painter', value: 'painter' },
  { label: 'General Helper', value: 'helper' },
  { label: 'Trade Foreman', value: 'foreman' },
  { label: 'Other Trade', value: 'other' },
];

export const CreateWorkerModal: React.FC<CreateWorkerModalProps> = ({
  isOpen,
  onClose,
  sites,
  initialSiteId,
  onSuccess,
}) => {
  const [workerCode, setWorkerCode] = useState('');
  const [fullName, setFullName] = useState('');
  const [trade, setTrade] = useState<WorkerTrade>('helper');
  const [phone, setPhone] = useState('');
  const [currentSiteId, setCurrentSiteId] = useState(initialSiteId || '');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  React.useEffect(() => {
    if (initialSiteId) {
      setCurrentSiteId(initialSiteId);
    }
  }, [initialSiteId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!workerCode.trim() || !fullName.trim()) {
      setError('Worker code and full name are required.');
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      const token = await getValidAuthToken();
      if (!token) throw new Error('Authentication session not found.');

      const res = await fetch('/api/resources/workers', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          workerCode: workerCode.trim().toUpperCase(),
          fullName: fullName.trim(),
          trade,
          phone: phone.trim() || undefined,
          currentSiteId: currentSiteId || undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to register worker.');
      }

      setWorkerCode('');
      setFullName('');
      setPhone('');
      onSuccess();
      onClose();
    } catch (err: any) {
      setError(err.message || 'Error registering worker.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Register Craft Worker"
      subtitle="Add a trade worker to the company operational roster (no login accounts in V1)."
      size="md"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center space-x-2">
            <AlertCircle className="w-4 h-4 shrink-0 text-rose-500" />
            <span>{error}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Input
            label="Worker Code *"
            value={workerCode}
            onChange={(e) => setWorkerCode(e.target.value)}
            placeholder="e.g. MASON-01, ELEC-14"
            required
          />
          <Input
            label="Full Name *"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="e.g. Ramesh Kumar"
            required
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Select
            label="Craft / Trade Category *"
            value={trade}
            onChange={(e) => setTrade(e.target.value as WorkerTrade)}
            options={TRADES}
          />
          <Input
            label="Phone Number (Optional)"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="e.g. +91 98765 43210"
          />
        </div>

        <div>
          <Select
            label="Initial Construction Site Assignment"
            value={currentSiteId}
            onChange={(e) => setCurrentSiteId(e.target.value)}
            options={[
              { label: 'Unassigned / Central Pool', value: '' },
              ...sites.map((s) => ({ label: `${s.code} - ${s.name}`, value: s.id })),
            ]}
          />
          <p className="text-[11px] text-slate-500 mt-1">
            Workers assigned to a site will appear automatically in that site's daily roll-call attendance sheet.
          </p>
        </div>

        <div className="flex justify-end space-x-2 pt-2 border-t border-slate-100">
          <Button variant="outline" size="sm" type="button" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button variant="primary" size="sm" type="submit" disabled={submitting}>
            {submitting ? 'Registering...' : 'Register Worker'}
          </Button>
        </div>
      </form>
    </Modal>
  );
};
