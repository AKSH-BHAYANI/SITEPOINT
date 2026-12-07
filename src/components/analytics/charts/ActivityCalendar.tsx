import React from 'react';
import { ActivityCalendarPoint } from '../../../types/analytics.ts';
import { Calendar, AlertTriangle } from 'lucide-react';

export interface ActivityCalendarProps {
  activity: ActivityCalendarPoint[];
  consistencyScore: number;
  missingDates: string[];
}

export const ActivityCalendar: React.FC<ActivityCalendarProps> = ({
  activity,
  consistencyScore,
  missingDates,
}) => {
  if (!activity || activity.length === 0) {
    return (
      <div className="w-full flex items-center justify-center text-xs text-[#6B7280] bg-[#F6F7F9] rounded-lg border border-[#EAECEF] py-8">
        No daily reporting activity recorded for this period.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Consistency Header Metric */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-lg bg-[#F6F7F9] border border-[#EAECEF]">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-white border border-[#EAECEF] flex items-center justify-center text-[#6B7280]">
            <Calendar className="w-4 h-4" />
          </div>
          <div>
            <div className="text-[11px] text-[#6B7280] font-semibold uppercase tracking-wider">
              Reporting Consistency Index
            </div>
            <div className="text-sm font-bold text-[#111827] flex items-center gap-2">
              <span className="tabular-nums">{consistencyScore}% of operational days recorded</span>
              <span className={`text-[11px] font-mono font-medium ${
                consistencyScore >= 80 ? 'text-[#6B7280]' : consistencyScore >= 50 ? 'text-[#4F46E5]' : 'text-[#B91C1C]'
              }`}>
                ({consistencyScore >= 80 ? 'Optimal' : consistencyScore >= 50 ? 'Moderate' : 'Under-reported'})
              </span>
            </div>
          </div>
        </div>

        {missingDates.length > 0 && (
          <div className="flex items-center gap-1.5 text-xs text-[#B91C1C] bg-[#FEF2F2] px-2.5 py-1 rounded-lg border border-[#FECACA]">
            <AlertTriangle className="w-3.5 h-3.5" />
            <span className="tabular-nums">{missingDates.length} operational weekday(s) without logged activity</span>
          </div>
        )}
      </div>

      {/* Activity Timeline Grid */}
      <div className="overflow-x-auto pb-2">
        <div className="flex items-center gap-1.5 min-w-max">
          {activity.map((day) => {
            const isMissing = missingDates.includes(day.date);
            const dateNumber = day.date.split('-')[2];

            let cellBg = 'bg-white border-[#EAECEF] text-[#111827]';
            if (day.active) {
              cellBg = day.evidenceUploaded 
                ? 'bg-[#4F46E5]/20 border-[#4F46E5] text-[#111827]' 
                : 'bg-[#F6F7F9] border-[#EAECEF] text-[#111827]';
            } else if (isMissing) {
              cellBg = 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C]';
            }

            return (
              <div
                key={`act-${day.date}`}
                className={`flex flex-col items-center justify-between p-2 rounded-lg border text-center transition-all w-11 h-20 shadow-2xs ${cellBg}`}
                title={`${day.date} (${day.dayOfWeek}): ${
                  day.active
                    ? `${day.updatesCount} status transitions, ${day.attendanceLogged ? 'Attendance roll-call recorded' : 'No attendance'}, ${day.evidenceUploaded ? 'Photo proof uploaded' : ''}`
                    : isMissing
                    ? 'Missing operational reporting'
                    : 'Weekend / Inactive'
                }`}
              >
                <span className="text-[10px] text-[#6B7280] font-mono uppercase">{day.dayOfWeek}</span>
                <span className="text-xs font-bold font-mono my-0.5 tabular-nums">{dateNumber}</span>
                
                <div className="flex items-center justify-center gap-1 mt-auto">
                  {day.attendanceLogged && (
                    <span className="w-1.5 h-1.5 rounded-full bg-[#6B7280]" title="Attendance recorded" />
                  )}
                  {day.evidenceUploaded && (
                    <span className="w-1.5 h-1.5 rounded-full bg-[#4F46E5]" title="Photo evidence submitted" />
                  )}
                  {day.updatesCount > 0 && !day.attendanceLogged && !day.evidenceUploaded && (
                    <span className="w-1.5 h-1.5 rounded-full bg-[#E5E7EB]" title="Task update recorded" />
                  )}
                  {!day.active && isMissing && (
                    <span className="w-1.5 h-1.5 rounded-full bg-[#FECACA]" title="Missing report" />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-4 text-[11px] text-[#6B7280] pt-1 border-t border-[#EAECEF] font-mono">
        <div className="flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-[#6B7280]" />
          <span>Attendance Recorded</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-[#4F46E5]" />
          <span>Photo Evidence Attached</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-[#E5E7EB]" />
          <span>Task Updates Submitted</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-[#FECACA]" />
          <span>Missing Weekday Report</span>
        </div>
      </div>
    </div>
  );
};
