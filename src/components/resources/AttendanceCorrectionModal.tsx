import React, { useState } from 'react';
import { AlertCircle, History, ShieldAlert } from 'lucide-react';
import { DailyAttendance, AttendanceStatus } from '../../types/resource.ts';
import { Modal } from '../ui/Modal.tsx';
import { Button } from '../ui/Button.tsx';

interface AttendanceCorrectionModalProps {
  isOpen: boolean;
  onClose: () => void;
  record: DailyAttendance | null;
  onSave: (id: string, newStatus: AttendanceStatus, reason: string) => Promise<void>;
}

export const AttendanceCorrectionModal: React.FC<AttendanceCorrectionModalProps> = ({
  isOpen,
  onClose,
  record,
  onSave,
}) => {
  const [newStatus, setNewStatus] = useState<AttendanceStatus>('present');
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  React.useEffect(() => {
    if (record) {
      setNewStatus(record.status);
      setReason('');
      setError(null);
    }
  }, [record]);

  if (!record) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newStatus === record.status) {
      setError('Please select a different status to make a correction.');
      return;
    }
    if (!reason.trim() || reason.trim().length < 3) {
      setError('A mandatory audit reason (minimum 3 characters) is required to correct attendance.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await onSave(record.id, newStatus, reason.trim());
      onClose();
    } catch (err: any) {
      setError(err.message || 'Failed to correct attendance record.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Correct Attendance Record"
      subtitle={`Worker: ${record.workerCode || ''} — ${record.workerName || 'Worker'} (${record.attendanceDate})`}
      size="md"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center space-x-2">
            <AlertCircle className="w-4 h-4 shrink-0 text-rose-500" />
            <span>{error}</span>
          </div>
        )}

        <div className="bg-amber-50/70 border border-amber-200 rounded-lg p-3 text-xs text-amber-900 flex items-start space-x-2.5">
          <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <span className="font-semibold block">Audit Trail Invariant</span>
            <span className="text-[11px] text-amber-800 leading-relaxed">
              Modifying an already committed roll-call will generate an immutable record in the security attendance audit log with your verified user ID and reason.
            </span>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Current Status
          </label>
          <div className="px-3 py-2 bg-slate-100 rounded-lg text-xs font-medium text-slate-800 capitalize">
            {record.status.replace('_', ' ')}
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Corrected Status <span className="text-rose-500">*</span>
          </label>
          <div className="grid grid-cols-3 gap-2">
            {(['present', 'half_day', 'absent'] as AttendanceStatus[]).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setNewStatus(s)}
                className={`py-2 px-3 rounded-lg text-xs font-semibold border transition-all cursor-pointer ${
                  newStatus === s
                    ? s === 'present'
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : s === 'half_day'
                      ? 'bg-amber-500 text-white border-amber-500'
                      : 'bg-rose-600 text-white border-rose-600'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {s === 'present' ? 'Present' : s === 'half_day' ? 'Half Day' : 'Absent'}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Mandatory Correction Reason <span className="text-rose-500">*</span>
          </label>
          <textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="e.g. Worker arrived late after morning roll-call, or left early due to medical emergency"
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
            {submitting ? 'Committing...' : 'Commit Correction'}
          </Button>
        </div>
      </form>
    </Modal>
  );
};
