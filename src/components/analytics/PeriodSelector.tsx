import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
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
      <div className="flex items-center gap-1 bg-[#F6F7F9] p-1 rounded-lg border border-[#EAECEF] text-xs shadow-2xs">
        {periods.map((p) => {
          const isActive = currentPeriod === p.key;
          return (
            <button
              key={p.key}
              type="button"
              disabled={disabled}
              data-active={isActive ? 'true' : 'false'}
              onClick={() => handlePeriodClick(p.key)}
              className={`sp-no-hover sp-nav-pill relative px-3 py-1.5 rounded-lg font-medium cursor-pointer whitespace-nowrap text-xs group ${
                isActive
                  ? 'text-white font-semibold'
                  : 'text-[#6B7280]'
              } ${disabled ? 'opacity-50 cursor-not-allowed' : ''}`}
            >
              {isActive && (
                <motion.span
                  layoutId="period-active-pill"
                  transition={{ type: 'spring', stiffness: 500, damping: 38 }}
                  className="sp-active-pill absolute inset-0 rounded-lg bg-[#F97316] border border-[#F97316] shadow-2xs transition-[border-color,box-shadow,filter] duration-150"
                  aria-hidden="true"
                />
              )}
              <span className="relative z-10">{p.label}</span>
            </button>
          );
        })}
      </div>

      {/* Custom Date Range Modal */}
      <AnimatePresence>
        {showCustomModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#111827]/40 backdrop-blur-xs p-4"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 6 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="bg-white border border-[#EAECEF] rounded-3xl p-5 w-full max-w-sm shadow-2xl space-y-4"
            >
            <div className="flex items-center justify-between border-b border-[#EAECEF] pb-3">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-[#FFF7ED] border border-[#FED7AA] flex items-center justify-center text-[#6B7280]">
                  <Calendar className="w-3.5 h-3.5" />
                </div>
                <h3 className="text-sm font-extrabold text-[#111827]">Custom Date Range</h3>
              </div>
              <button
                onClick={() => setShowCustomModal(false)}
                className="text-[#6B7280] hover:text-[#111827] p-1 rounded-lg hover:bg-[#F6F7F9] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={applyCustomRange} className="space-y-3.5">
              <div>
                <label className="block text-xs font-bold text-[#111827] mb-1">
                  Start Date
                </label>
                <input
                  type="date"
                  value={tempStart}
                  onChange={(e) => setTempStart(e.target.value)}
                  required
                  className="w-full bg-[#F6F7F9] border border-[#EAECEF] rounded-lg px-3 py-2 text-xs text-[#111827] font-mono focus:outline-none focus:border-[#6B7280]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#111827] mb-1">
                  End Date
                </label>
                <input
                  type="date"
                  value={tempEnd}
                  onChange={(e) => setTempEnd(e.target.value)}
                  required
                  className="w-full bg-[#F6F7F9] border border-[#EAECEF] rounded-lg px-3 py-2 text-xs text-[#111827] font-mono focus:outline-none focus:border-[#6B7280]"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#EAECEF]">
                <button
                  type="button"
                  onClick={() => setShowCustomModal(false)}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold text-[#6B7280] hover:text-[#111827] hover:bg-[#F6F7F9] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-bold bg-[#111827] hover:bg-[#EA580C] text-white shadow-2xs cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Apply Filter</span>
                </button>
              </div>
            </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
