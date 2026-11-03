import React, { useState } from 'react';
import { AlertCircle, CheckCircle2, Wrench } from 'lucide-react';
import { Equipment, EquipmentStatus } from '../../types/resource.ts';
import { Modal } from '../ui/Modal.tsx';
import { Button } from '../ui/Button.tsx';
import { Input } from '../ui/Input.tsx';
import { Select } from '../ui/Select.tsx';
import { getValidAuthToken } from '../../lib/supabase.ts';

interface LogMaintenanceModalProps {
  isOpen: boolean;
  onClose: () => void;
  equipment: Equipment | null;
  onSuccess: () => void;
}

export const LogMaintenanceModal: React.FC<LogMaintenanceModalProps> = ({
  isOpen,
  onClose,
  equipment,
  onSuccess,
}) => {
  const [logType, setLogType] = useState<'ROUTINE_SERVICE' | 'BREAKDOWN_REPAIR' | 'INSPECTION'>('ROUTINE_SERVICE');
  const [serviceDate, setServiceDate] = useState(new Date().toISOString().split('T')[0]);
  const [actionTaken, setActionTaken] = useState('');
  const [servicedBy, setServicedBy] = useState('');
  const [statusAfter, setStatusAfter] = useState<EquipmentStatus>('operational');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  React.useEffect(() => {
    if (equipment) {
      setLogType(equipment.operationalStatus === 'broken_down' ? 'BREAKDOWN_REPAIR' : 'ROUTINE_SERVICE');
      setServiceDate(new Date().toISOString().split('T')[0]);
      setActionTaken('');
      setServicedBy('');
      setStatusAfter('operational');
      setError(null);
    }
  }, [equipment]);

  if (!equipment) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actionTaken.trim() || actionTaken.trim().length < 5) {
      setError('Please provide maintenance action details (at least 5 characters).');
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
          logType,
          serviceDate,
          actionTaken: actionTaken.trim(),
          servicedBy: servicedBy.trim() || undefined,
          statusAfter,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to record maintenance.');
      }

      onSuccess();
      onClose();
    } catch (err: any) {
      setError(err.message || 'Error recording service log.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Log Equipment Servicing & Repair"
      subtitle={`Service log for ${equipment.assetCode} — ${equipment.name}`}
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
          <Select
            label="Service Event Type *"
            value={logType}
            onChange={(e) => setLogType(e.target.value as any)}
            options={[
              { label: 'Routine Preventative Maintenance', value: 'ROUTINE_SERVICE' },
              { label: 'Breakdown / Mechanical Repair', value: 'BREAKDOWN_REPAIR' },
              { label: 'Safety & Compliance Inspection', value: 'INSPECTION' },
            ]}
          />
          <Input
            type="date"
            label="Service Date *"
            value={serviceDate}
            onChange={(e) => setServiceDate(e.target.value)}
            required
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Input
            label="Technician / Service Vendor"
            value={servicedBy}
            onChange={(e) => setServicedBy(e.target.value)}
            placeholder="e.g. Caterpillar Field Support, In-house Mechanic"
          />
          <Select
            label="Resulting Operational Status *"
            value={statusAfter}
            onChange={(e) => setStatusAfter(e.target.value as EquipmentStatus)}
            options={[
              { label: 'Operational (Fit for Duty)', value: 'operational' },
              { label: 'Under Ongoing Maintenance', value: 'under_maintenance' },
              { label: 'Decommissioned / Retired', value: 'decommissioned' },
            ]}
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Work Performed & Parts Replaced *
          </label>
          <textarea
            value={actionTaken}
            onChange={(e) => setActionTaken(e.target.value)}
            placeholder="e.g. Replaced hydraulic return filter, swapped high-pressure seals, tested bucket curl at 250 bar"
            rows={3}
            className="w-full text-xs rounded-lg border border-slate-200 p-2.5 focus:outline-none focus:ring-2 focus:ring-amber-500"
            required
          />
        </div>

        <div className="flex justify-end space-x-2 pt-2 border-t border-slate-100">
          <Button variant="outline" size="sm" type="button" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button variant="primary" size="sm" type="submit" disabled={submitting}>
            {submitting ? 'Saving...' : 'Record Service Log'}
          </Button>
        </div>
      </form>
    </Modal>
  );
};
