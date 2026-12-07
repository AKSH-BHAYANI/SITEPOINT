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
        return <CheckSquare className="w-4 h-4 text-[#B91C1C]" />;
      case 'low_stock':
        return <Boxes className="w-4 h-4 text-[#6B7280]" />;
      case 'equipment_down':
        return <HardHat className="w-4 h-4 text-[#B91C1C]" />;
      case 'pending_request':
        return <AlertCircle className="w-4 h-4 text-[#6B7280]" />;
      default:
        return <AlertTriangle className="w-4 h-4 text-[#B91C1C]" />;
    }
  };

  return (
    <div className="space-y-4 font-sans">
      {/* Category breakdown overview */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
        {categoryBreakdown.map((cat) => (
          <div
            key={cat.category}
            className="p-3 rounded-lg bg-[#F6F7F9] border border-[#EAECEF] flex flex-col justify-between shadow-2xs"
          >
            <span className="text-[10px] text-[#6B7280] font-bold uppercase tracking-wider leading-tight">
              {cat.category}
            </span>
            <div className="flex items-center justify-between mt-1.5">
              <span className="text-base font-extrabold font-mono text-[#111827]">
                {cat.count}
              </span>
              <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: cat.color }} />
            </div>
          </div>
        ))}
      </div>

      {/* Critical Issues Feed */}
      {issues.length === 0 ? (
        <div className="p-6 rounded-lg bg-[#EEF2FF] border border-[#C7D2FE] text-center text-xs text-[#6B7280] flex items-center justify-center gap-2 font-medium">
          <ShieldAlert className="w-4 h-4 text-[#6B7280]" />
          <span>Zero critical operational anomalies detected. All site workstreams and assets are on schedule.</span>
        </div>
      ) : (
        <div className="space-y-2.5">
          {issues.map((issue) => {
            const isCritical = issue.severity === 'critical';
            const isWarning = issue.severity === 'warning';

            const borderClass = isCritical
              ? 'border-[#FECACA] bg-[#FEF2F2]'
              : isWarning
              ? 'border-[#4F46E5] bg-[#F6F7F9]'
              : 'border-[#EAECEF] bg-white';

            return (
              <div
                key={issue.id}
                className={`p-3.5 rounded-lg border ${borderClass} flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs transition-colors`}
              >
                <div className="flex items-start gap-3">
                  <div className="mt-0.5 shrink-0">
                    {getIcon(issue.type)}
                  </div>
                  <div>
                    <div className="text-xs font-bold text-[#111827] flex items-center gap-2">
                      <span>{issue.title}</span>
                      <span className={`text-[10px] font-mono uppercase tracking-wider ${
                        isCritical ? 'text-[#B91C1C] font-bold' : isWarning ? 'text-[#6B7280] font-semibold' : 'text-[#6B7280]'
                      }`}>
                        · {issue.severity}
                      </span>
                    </div>
                    <div className="text-[11px] text-[#6B7280] mt-0.5">
                      {issue.subtitle}
                    </div>
                  </div>
                </div>

                {onNavigateTab && (
                  <button
                    type="button"
                    onClick={() => onNavigateTab(issue.linkTab)}
                    className="self-start sm:self-center flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-white bg-[#111827] hover:bg-[#4338CA] shadow-2xs transition-all cursor-pointer whitespace-nowrap"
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
