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
    <div className="relative font-sans">
      <div className="flex items-center gap-1 bg-[#F1F7F7] p-1 rounded-xl border border-[#D5E5E5] text-xs shadow-2xs">
        {periods.map((p) => {
          const isActive = currentPeriod === p.key;
          return (
            <button
              key={p.key}
              type="button"
              disabled={disabled}
              onClick={() => handlePeriodClick(p.key)}
              className={`px-3 py-1.5 rounded-lg font-medium transition-all cursor-pointer whitespace-nowrap text-xs ${
                isActive
                  ? 'bg-[#5D6B6B] text-white font-bold shadow-2xs'
                  : 'text-[#5D6B6B] hover:text-[#2C3636] hover:bg-white'
              } ${disabled ? 'opacity-50 cursor-not-allowed' : ''}`}
            >
              {p.label}
            </button>
          );
        })}
      </div>

      {/* Custom Date Range Modal */}
      {showCustomModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#2C3636]/40 backdrop-blur-xs p-4">
          <div className="bg-white border border-[#D5E5E5] rounded-3xl p-5 w-full max-w-sm shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-[#E5EDED] pb-3">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-[#E8F4F4] border border-[#B0D7D8] flex items-center justify-center text-[#5D6B6B]">
                  <Calendar className="w-3.5 h-3.5" />
                </div>
                <h3 className="text-sm font-extrabold text-[#2C3636]">Custom Date Range</h3>
              </div>
              <button
                onClick={() => setShowCustomModal(false)}
                className="text-[#5D6B6B] hover:text-[#2C3636] p-1 rounded-lg hover:bg-[#F1F7F7] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={applyCustomRange} className="space-y-3.5">
              <div>
                <label className="block text-xs font-bold text-[#2C3636] mb-1">
                  Start Date
                </label>
                <input
                  type="date"
                  value={tempStart}
                  onChange={(e) => setTempStart(e.target.value)}
                  required
                  className="w-full bg-[#F1F7F7] border border-[#D5E5E5] rounded-xl px-3 py-2 text-xs text-[#2C3636] font-mono focus:outline-none focus:border-[#5D6B6B]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#2C3636] mb-1">
                  End Date
                </label>
                <input
                  type="date"
                  value={tempEnd}
                  onChange={(e) => setTempEnd(e.target.value)}
                  required
                  className="w-full bg-[#F1F7F7] border border-[#D5E5E5] rounded-xl px-3 py-2 text-xs text-[#2C3636] font-mono focus:outline-none focus:border-[#5D6B6B]"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#E5EDED]">
                <button
                  type="button"
                  onClick={() => setShowCustomModal(false)}
                  className="px-3 py-1.5 rounded-xl text-xs font-semibold text-[#5D6B6B] hover:text-[#2C3636] hover:bg-[#F1F7F7] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex items-center gap-1.5 px-4 py-1.5 rounded-xl text-xs font-bold bg-[#5D6B6B] hover:bg-[#4A5757] text-white shadow-2xs cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Apply Filter</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
