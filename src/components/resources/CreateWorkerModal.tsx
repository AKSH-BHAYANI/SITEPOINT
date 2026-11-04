import React, { useState, useEffect } from 'react';
import { AlertCircle, UserPlus, HardHat, Sparkles } from 'lucide-react';
import { Worker, WorkerTrade } from '../../types/resource.ts';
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
  onSuccess: (newWorker?: Worker) => void;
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

const TRADE_PREFIXES: Record<WorkerTrade, string> = {
  mason: 'MAS',
  electrician: 'ELE',
  carpenter: 'CAR',
  plumber: 'PLU',
  welder: 'WEL',
  bar_bender: 'BAR',
  painter: 'PNT',
  helper: 'HLP',
  foreman: 'FOR',
  other: 'WRK',
};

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
  const [currentSiteId, setCurrentSiteId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Synchronize and reset state whenever the modal is opened
  useEffect(() => {
    if (isOpen) {
      setWorkerCode('');
      setFullName('');
      setPhone('');
      setError(null);

      // Pre-select active site if valid, else default to first available site
      if (initialSiteId && initialSiteId !== 'all' && initialSiteId !== 'unassigned' && sites.some((s) => s.id === initialSiteId)) {
        setCurrentSiteId(initialSiteId);
      } else if (sites.length > 0) {
        setCurrentSiteId(sites[0].id);
      } else {
        setCurrentSiteId('');
      }
    }
  }, [isOpen, initialSiteId, sites]);

  const handleGenerateCode = (selectedTrade = trade) => {
    const pfx = TRADE_PREFIXES[selectedTrade] || 'WRK';
    const rand = Math.floor(100 + Math.random() * 900);
    setWorkerCode(`${pfx}-${rand}`);
    setError(null);
  };

  const handleTradeChange = (newTrade: WorkerTrade) => {
    setTrade(newTrade);
    // If worker code is empty or matches an existing auto-pattern, update prefix
    if (!workerCode || Object.values(TRADE_PREFIXES).some((p) => workerCode.startsWith(`${p}-`))) {
      const rand = Math.floor(100 + Math.random() * 900);
      setWorkerCode(`${TRADE_PREFIXES[newTrade] || 'WRK'}-${rand}`);
    }
  };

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
      onSuccess(data.worker);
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
          <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs flex flex-col space-y-1">
            <div className="flex items-center space-x-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-500" />
              <span className="font-semibold">{error}</span>
            </div>
            {error.toLowerCase().includes('already exists') && (
              <p className="text-[11px] text-rose-600 pl-6">
                Different workers can have identical names and trades, but worker codes must be unique across the company.
                Click <strong>Auto-generate</strong> to create a new unique code.
              </p>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-xs font-semibold text-slate-700">Worker Code *</label>
              <button
                type="button"
                onClick={() => handleGenerateCode()}
                className="text-[10px] font-bold text-amber-700 hover:text-amber-800 flex items-center space-x-1 cursor-pointer"
                title="Generate unique code for this trade"
              >
                <Sparkles className="w-3 h-3" />
                <span>Auto-generate</span>
              </button>
            </div>
            <Input
              value={workerCode}
              onChange={(e) => setWorkerCode(e.target.value.toUpperCase())}
              placeholder="e.g. MASON-01, ELEC-14"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Full Name *</label>
            <Input
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="e.g. Ramesh Kumar"
              required
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Select
            label="Craft / Trade Category *"
            value={trade}
            onChange={(e) => handleTradeChange(e.target.value as WorkerTrade)}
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
              ...sites.map((s) => ({ label: `${s.code} - ${s.name}`, value: s.id })),
              { label: 'Unassigned / Central Pool (Executive Visibility)', value: '' },
            ]}
          />
          <p className="text-[11px] text-slate-500 mt-1">
            Workers assigned to a site appear in that site's daily roll-call attendance sheet and company roster.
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
