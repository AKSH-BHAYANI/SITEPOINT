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
        return <CheckSquare className="w-4 h-4 text-[#E07A5F]" />;
      case 'low_stock':
        return <Boxes className="w-4 h-4 text-[#B08D57]" />;
      case 'equipment_down':
        return <HardHat className="w-4 h-4 text-[#C84B31]" />;
      case 'pending_request':
        return <AlertCircle className="w-4 h-4 text-[#8CA98C]" />;
      default:
        return <AlertTriangle className="w-4 h-4 text-[#B08D57]" />;
    }
  };

  return (
    <div className="space-y-4">
      {/* Category breakdown overview */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
        {categoryBreakdown.map((cat) => (
          <div
            key={cat.category}
            className="p-2.5 rounded-lg bg-[#141C15] border border-[#8CA98C]/20 flex flex-col justify-between"
          >
            <span className="text-[10px] text-[#8CA98C] font-medium leading-tight">
              {cat.category}
            </span>
            <div className="flex items-center justify-between mt-1.5">
              <span className="text-base font-bold font-mono text-[#F5F2EB]">
                {cat.count}
              </span>
              <span className="w-2 h-2 rounded-xs" style={{ backgroundColor: cat.color }} />
            </div>
          </div>
        ))}
      </div>

      {/* Critical Issues Feed */}
      {issues.length === 0 ? (
        <div className="p-6 rounded-lg bg-[#141C15]/40 border border-[#8CA98C]/15 text-center text-xs text-[#A3D9A5] flex items-center justify-center gap-2">
          <ShieldAlert className="w-4 h-4" />
          <span>Zero critical operational anomalies detected. All site assets and workstreams are operating smoothly.</span>
        </div>
      ) : (
        <div className="space-y-2">
          {issues.map((issue) => {
            const isCritical = issue.severity === 'critical';
            const isWarning = issue.severity === 'warning';

            const borderClass = isCritical
              ? 'border-[#E07A5F]/40 bg-[#E07A5F]/5'
              : isWarning
              ? 'border-[#B08D57]/35 bg-[#B08D57]/5'
              : 'border-[#8CA98C]/25 bg-[#141C15]';

            return (
              <div
                key={issue.id}
                className={`p-3 rounded-lg border ${borderClass} flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors`}
              >
                <div className="flex items-start gap-3">
                  <div className="mt-0.5 shrink-0">
                    {getIcon(issue.type)}
                  </div>
                  <div>
                    <div className="text-xs font-bold text-[#F5F2EB] flex items-center gap-2">
                      <span>{issue.title}</span>
                      <span className={`text-[10px] font-mono uppercase tracking-wider ${
                        isCritical ? 'text-[#E07A5F]' : isWarning ? 'text-[#B08D57]' : 'text-[#8CA98C]'
                      }`}>
                        · {issue.severity}
                      </span>
                    </div>
                    <div className="text-[11px] text-[#8CA98C] mt-0.5">
                      {issue.subtitle}
                    </div>
                  </div>
                </div>

                {onNavigateTab && (
                  <button
                    type="button"
                    onClick={() => onNavigateTab(issue.linkTab)}
                    className="self-start sm:self-center flex items-center gap-1.5 px-3 py-1 rounded-md text-[11px] font-semibold text-[#F5F2EB] bg-[#243625] hover:bg-[#3E5A3F] border border-[#8CA98C]/30 transition-all cursor-pointer whitespace-nowrap"
                  >
                    <span>{issue.actionText}</span>
                    <ArrowRight className="w-3 h-3 text-[#A3D9A5]" />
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
