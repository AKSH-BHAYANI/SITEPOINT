import React, { useState } from 'react';
import { AnalyticsPeriodKey } from '../../types/analytics.ts';
import { Calendar, Check, X } from 'lucide-react';

export interface PeriodSelectorProps {
  currentPeriod: AnalyticsPeriodKey;
  startDate?: string;
  endDate?: string;
  onSelectPeriod: (period: AnalyticsPeriodKey, customStart?: string, customEnd?: string) => void;
  disabled?: boolean;
}

export const PeriodSelector: React.FC<PeriodSelectorProps> = ({
  currentPeriod,
  startDate,
  endDate,
  onSelectPeriod,
  disabled = false,
}) => {
  const [showCustomModal, setShowCustomModal] = useState(false);
  const [tempStart, setTempStart] = useState(startDate || new Date().toISOString().split('T')[0]);
  const [tempEnd, setTempEnd] = useState(endDate || new Date().toISOString().split('T')[0]);

  const periods: Array<{ key: AnalyticsPeriodKey; label: string }> = [
    { key: '7d', label: '7D' },
    { key: '30d', label: '30D' },
    { key: '90d', label: '90D' },
    { key: 'this_month', label: 'This Month' },
    { key: 'prev_month', label: 'Prev Month' },
    { key: 'custom', label: 'Custom Range' },
  ];

  const handlePeriodClick = (key: AnalyticsPeriodKey) => {
    if (key === 'custom') {
      setShowCustomModal(true);
    } else {
      onSelectPeriod(key);
    }
  };

  const applyCustomRange = (e: React.FormEvent) => {
    e.preventDefault();
    if (tempStart && tempEnd) {
      onSelectPeriod('custom', tempStart, tempEnd);
      setShowCustomModal(false);
    }
  };

  return (
    <div className="relative">
      <div className="flex items-center gap-1 bg-[#141C15] p-1 rounded-lg border border-[#8CA98C]/25 text-xs shadow-xs">
        {periods.map((p) => {
          const isActive = currentPeriod === p.key;
          return (
            <button
              key={p.key}
              type="button"
              disabled={disabled}
              onClick={() => handlePeriodClick(p.key)}
              className={`px-3 py-1.5 rounded-md font-medium transition-all cursor-pointer whitespace-nowrap text-xs ${
                isActive
                  ? 'bg-[#B08D57] text-[#0B0F0D] font-bold shadow-xs'
                  : 'text-[#8CA98C] hover:text-[#F5F2EB] hover:bg-[#1F2A1F]'
              } ${disabled ? 'opacity-50 cursor-not-allowed' : ''}`}
            >
              {p.label}
            </button>
          );
        })}
      </div>

      {/* Custom Date Range Modal */}
      {showCustomModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="bg-[#1F2A1F] border border-[#8CA98C]/40 rounded-xl p-5 w-full max-w-sm shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-[#8CA98C]/20 pb-3">
              <div className="flex items-center gap-2">
                <Calendar className="w-4 h-4 text-[#B08D57]" />
                <h3 className="text-sm font-bold text-[#F5F2EB]">Select Custom Date Window</h3>
              </div>
              <button
                onClick={() => setShowCustomModal(false)}
                className="text-[#8CA98C] hover:text-[#F5F2EB] p-1 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={applyCustomRange} className="space-y-3.5">
              <div>
                <label className="block text-[11px] font-medium text-[#8CA98C] uppercase tracking-wider mb-1">
                  Start Date
                </label>
                <input
                  type="date"
                  value={tempStart}
                  onChange={(e) => setTempStart(e.target.value)}
                  required
                  className="w-full bg-[#141C15] border border-[#8CA98C]/30 rounded-lg px-3 py-2 text-sm text-[#F5F2EB] font-mono focus:outline-hidden focus:border-[#B08D57]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#8CA98C] uppercase tracking-wider mb-1">
                  End Date
                </label>
                <input
                  type="date"
                  value={tempEnd}
                  onChange={(e) => setTempEnd(e.target.value)}
                  required
                  className="w-full bg-[#141C15] border border-[#8CA98C]/30 rounded-lg px-3 py-2 text-sm text-[#F5F2EB] font-mono focus:outline-hidden focus:border-[#B08D57]"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#8CA98C]/20">
                <button
                  type="button"
                  onClick={() => setShowCustomModal(false)}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold text-[#8CA98C] hover:text-[#F5F2EB] hover:bg-[#141C15] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-bold bg-[#B08D57] text-[#0B0F0D] hover:bg-[#C29E68] shadow-md cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  Apply Filter
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
