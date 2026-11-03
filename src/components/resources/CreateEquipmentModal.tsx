import React, { useState } from 'react';
import { AlertCircle, Wrench, Truck } from 'lucide-react';
import { EquipmentOwnership } from '../../types/resource.ts';
import { Site } from '../../types/site.ts';
import { Modal } from '../ui/Modal.tsx';
import { Button } from '../ui/Button.tsx';
import { Input } from '../ui/Input.tsx';
import { Select } from '../ui/Select.tsx';
import { getValidAuthToken } from '../../lib/supabase.ts';

interface CreateEquipmentModalProps {
  isOpen: boolean;
  onClose: () => void;
  sites: Site[];
  initialSiteId?: string | null;
  onSuccess: () => void;
}

const CATEGORIES = [
  'Earthmoving & Excavation',
  'Concrete & Mortar Machinery',
  'Lifting & Cranes',
  'Compaction & Paving',
  'Power Generation & Compressors',
  'Vehicles & Transport',
  'Scaffolding & Formwork Systems',
  'Surveying & Testing Tools',
  'Small Power Tools',
  'Other Equipment',
];

export const CreateEquipmentModal: React.FC<CreateEquipmentModalProps> = ({
  isOpen,
  onClose,
  sites,
  initialSiteId,
  onSuccess,
}) => {
  const [assetCode, setAssetCode] = useState('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [serialNumber, setSerialNumber] = useState('');
  const [ownershipType, setOwnershipType] = useState<EquipmentOwnership>('owned');
  const [currentSiteId, setCurrentSiteId] = useState(initialSiteId || '');
  const [nextMaintenanceDue, setNextMaintenanceDue] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  React.useEffect(() => {
    if (initialSiteId) {
      setCurrentSiteId(initialSiteId);
    }
  }, [initialSiteId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assetCode.trim() || !name.trim()) {
      setError('Asset code and equipment name are required.');
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      const token = await getValidAuthToken();
      if (!token) throw new Error('Authentication session not found.');

      const res = await fetch('/api/resources/equipment', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          assetCode: assetCode.trim().toUpperCase(),
          name: name.trim(),
          category,
          serialNumber: serialNumber.trim() || undefined,
          ownershipType,
          currentSiteId: currentSiteId || undefined,
          nextMaintenanceDue: nextMaintenanceDue || undefined,
          notes: notes.trim() || undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to register equipment.');
      }

      setAssetCode('');
      setName('');
      setSerialNumber('');
      setNotes('');
      onSuccess();
      onClose();
    } catch (err: any) {
      setError(err.message || 'Error registering equipment.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Register Equipment Asset"
      subtitle="Track heavy machinery, plant, and power tools across company jobsites."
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
            label="Asset Tag / Code *"
            value={assetCode}
            onChange={(e) => setAssetCode(e.target.value)}
            placeholder="e.g. EXC-CAT-320, CRANE-50T"
            required
          />
          <Input
            label="Equipment Name *"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Caterpillar 320 Hydraulic Excavator"
            required
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Select
            label="Equipment Category *"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            options={CATEGORIES.map((c) => ({ label: c, value: c }))}
          />
          <Input
            label="Serial / VIN Number"
            value={serialNumber}
            onChange={(e) => setSerialNumber(e.target.value)}
            placeholder="e.g. CAT0320DGK98231"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Select
            label="Ownership Type *"
            value={ownershipType}
            onChange={(e) => setOwnershipType(e.target.value as EquipmentOwnership)}
            options={[
              { label: 'Company Owned', value: 'owned' },
              { label: 'Rented / Hired', value: 'rented' },
              { label: 'Capital Leased', value: 'leased' },
            ]}
          />
          <Input
            type="date"
            label="Next Scheduled Inspection"
            value={nextMaintenanceDue}
            onChange={(e) => setNextMaintenanceDue(e.target.value)}
          />
        </div>

        <div>
          <Select
            label="Current Jobsite Deployment"
            value={currentSiteId}
            onChange={(e) => setCurrentSiteId(e.target.value)}
            options={[
              { label: 'Central Equipment Depot / Warehouse', value: '' },
              ...sites.map((s) => ({ label: `${s.code} - ${s.name}`, value: s.id })),
            ]}
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Asset Notes & Specifications
          </label>
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="e.g. Operating capacity 1.2 m³, regular service interval 250 operating hours"
            rows={2}
            className="w-full text-xs rounded-lg border border-slate-200 p-2.5 focus:outline-none focus:ring-2 focus:ring-amber-500"
          />
        </div>

        <div className="flex justify-end space-x-2 pt-2 border-t border-slate-100">
          <Button variant="outline" size="sm" type="button" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button variant="primary" size="sm" type="submit" disabled={submitting}>
            {submitting ? 'Registering...' : 'Register Equipment'}
          </Button>
        </div>
      </form>
    </Modal>
  );
};
