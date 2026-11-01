import React from 'react';
import { CriticalIssueItem } from '../../types/analytics.ts';
import { AlertCircle, AlertTriangle, ArrowRight, ShieldAlert, Boxes, HardHat, CheckSquare } from 'lucide-react';

export interface IssueAlertsListProps {
  issues: CriticalIssueItem[];
  categoryBreakdown: Array<{ category: string; count: number; color: string }>;
  onNavigateTab?: (tab: 'tasks' | 'materials' | 'resources') => void;
}

export const IssueAlertsList: React.FC<IssueAlertsListProps> = ({
  issues,
  categoryBreakdown,
  onNavigateTab,
}) => {
  const getIcon = (type: CriticalIssueItem['type']) => {
    switch (type) {
      case 'blocked_task':
      case 'overdue_task':
        return <CheckSquare className="w-4 h-4 text-[#C84B31]" />;
      case 'low_stock':
        return <Boxes className="w-4 h-4 text-[#5D6B6B]" />;
      case 'equipment_down':
        return <HardHat className="w-4 h-4 text-[#C84B31]" />;
      case 'pending_request':
        return <AlertCircle className="w-4 h-4 text-[#5D6B6B]" />;
      default:
        return <AlertTriangle className="w-4 h-4 text-[#C84B31]" />;
    }
  };

  return (
    <div className="space-y-4 font-sans">
      {/* Category breakdown overview */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
        {categoryBreakdown.map((cat) => (
          <div
            key={cat.category}
            className="p-3 rounded-2xl bg-[#F1F7F7] border border-[#D5E5E5] flex flex-col justify-between shadow-2xs"
          >
            <span className="text-[10px] text-[#5D6B6B] font-bold uppercase tracking-wider leading-tight">
              {cat.category}
            </span>
            <div className="flex items-center justify-between mt-1.5">
              <span className="text-base font-extrabold font-mono text-[#2C3636]">
                {cat.count}
              </span>
              <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: cat.color }} />
            </div>
          </div>
        ))}
      </div>

      {/* Critical Issues Feed */}
      {issues.length === 0 ? (
        <div className="p-6 rounded-2xl bg-[#E8F4F4] border border-[#B0D7D8] text-center text-xs text-[#5D6B6B] flex items-center justify-center gap-2 font-medium">
          <ShieldAlert className="w-4 h-4 text-[#5D6B6B]" />
          <span>Zero critical operational anomalies detected. All site workstreams and assets are on schedule.</span>
        </div>
      ) : (
        <div className="space-y-2.5">
          {issues.map((issue) => {
            const isCritical = issue.severity === 'critical';
            const isWarning = issue.severity === 'warning';

            const borderClass = isCritical
              ? 'border-[#F7CBCA] bg-[#FCF1F1]'
              : isWarning
              ? 'border-[#B0D7D8] bg-[#F1F7F7]'
              : 'border-[#D5E5E5] bg-white';

            return (
              <div
                key={issue.id}
                className={`p-3.5 rounded-2xl border ${borderClass} flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs transition-colors`}
              >
                <div className="flex items-start gap-3">
                  <div className="mt-0.5 shrink-0">
                    {getIcon(issue.type)}
                  </div>
                  <div>
                    <div className="text-xs font-bold text-[#2C3636] flex items-center gap-2">
                      <span>{issue.title}</span>
                      <span className={`text-[10px] font-mono uppercase tracking-wider ${
                        isCritical ? 'text-[#C84B31] font-bold' : isWarning ? 'text-[#5D6B6B] font-semibold' : 'text-[#5D6B6B]'
                      }`}>
                        · {issue.severity}
                      </span>
                    </div>
                    <div className="text-[11px] text-[#5D6B6B] mt-0.5">
                      {issue.subtitle}
                    </div>
                  </div>
                </div>

                {onNavigateTab && (
                  <button
                    type="button"
                    onClick={() => onNavigateTab(issue.linkTab)}
                    className="self-start sm:self-center flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold text-white bg-[#5D6B6B] hover:bg-[#4A5757] shadow-2xs transition-all cursor-pointer whitespace-nowrap"
                  >
                    <span>{issue.actionText}</span>
                    <ArrowRight className="w-3 h-3 text-white" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
