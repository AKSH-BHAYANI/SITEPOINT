import React, { useState } from 'react';
import { AlertCircle, AlertTriangle, Wrench } from 'lucide-react';
import { Equipment } from '../../types/resource.ts';
import { Modal } from '../ui/Modal.tsx';
import { Button } from '../ui/Button.tsx';
import { Input } from '../ui/Input.tsx';
import { getValidAuthToken } from '../../lib/supabase.ts';

interface ReportBreakdownModalProps {
  isOpen: boolean;
  onClose: () => void;
  equipment: Equipment | null;
  onSuccess: () => void;
}

export const ReportBreakdownModal: React.FC<ReportBreakdownModalProps> = ({
  isOpen,
  onClose,
  equipment,
  onSuccess,
}) => {
  const [issueDescription, setIssueDescription] = useState('');
  const [serviceDate, setServiceDate] = useState(new Date().toISOString().split('T')[0]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  React.useEffect(() => {
    if (equipment) {
      setIssueDescription('');
      setServiceDate(new Date().toISOString().split('T')[0]);
      setError(null);
    }
  }, [equipment]);

  if (!equipment) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!issueDescription.trim() || issueDescription.trim().length < 5) {
      setError('Please provide a descriptive failure summary (at least 5 characters).');
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      const token = await getValidAuthToken();
      if (!token) throw new Error('Authentication session not found.');

      const res = await fetch(`/api/resources/equipment/${equipment.id}/maintenance`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          logType: 'BREAKDOWN_REPAIR',
          serviceDate,
          issueDescription: issueDescription.trim(),
          statusAfter: 'broken_down',
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to report breakdown.');
      }

      onSuccess();
      onClose();
    } catch (err: any) {
      setError(err.message || 'Error recording incident.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Report Equipment Breakdown"
      subtitle={`Flagging ${equipment.assetCode} — ${equipment.name}`}
      size="md"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center space-x-2">
            <AlertCircle className="w-4 h-4 shrink-0 text-rose-500" />
            <span>{error}</span>
          </div>
        )}

        <div className="bg-rose-50 border border-rose-200 rounded-lg p-3 text-xs text-rose-900 flex items-start space-x-2.5">
          <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          <div>
            <span className="font-semibold block">Operational Halt Notice</span>
            <span className="text-[11px] text-rose-800 leading-relaxed">
              Reporting this incident will immediately update the asset status to <strong>Broken Down</strong> and trigger alert indicators on the site resource overview dashboard.
            </span>
          </div>
        </div>

        <Input
          type="date"
          label="Incident Date *"
          value={serviceDate}
          onChange={(e) => setServiceDate(e.target.value)}
          required
        />

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Breakdown & Defect Description *
          </label>
          <textarea
            value={issueDescription}
            onChange={(e) => setIssueDescription(e.target.value)}
            placeholder="Describe malfunction (e.g. Engine overheating, burst hydraulic hose on main boom, clutch slippage)"
            rows={3}
            className="w-full text-xs rounded-lg border border-slate-200 p-2.5 focus:outline-none focus:ring-2 focus:ring-rose-500"
            required
          />
        </div>

        <div className="flex justify-end space-x-2 pt-2 border-t border-slate-100">
          <Button variant="outline" size="sm" type="button" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button variant="danger" size="sm" type="submit" disabled={submitting}>
            {submitting ? 'Submitting...' : 'Flag as Broken Down'}
          </Button>
        </div>
      </form>
    </Modal>
  );
};
