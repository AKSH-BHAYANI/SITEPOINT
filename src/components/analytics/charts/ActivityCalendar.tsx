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
      <div className="w-full flex items-center justify-center text-xs text-[#5D6B6B] bg-[#F1F7F7] rounded-xl border border-[#D5E5E5] py-8">
        No daily reporting activity recorded for this period.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Consistency Header Metric */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl bg-[#F1F7F7] border border-[#D5E5E5]">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-white border border-[#D5E5E5] flex items-center justify-center text-[#5D6B6B]">
            <Calendar className="w-4 h-4" />
          </div>
          <div>
            <div className="text-[11px] text-[#5D6B6B] font-semibold uppercase tracking-wider">
              Reporting Consistency Index
            </div>
            <div className="text-sm font-bold text-[#2C3636] flex items-center gap-2">
              <span className="tabular-nums">{consistencyScore}% of operational days recorded</span>
              <span className={`text-[11px] font-mono font-medium ${
                consistencyScore >= 80 ? 'text-[#5D6B6B]' : consistencyScore >= 50 ? 'text-[#B0D7D8]' : 'text-[#C84B31]'
              }`}>
                ({consistencyScore >= 80 ? 'Optimal' : consistencyScore >= 50 ? 'Moderate' : 'Under-reported'})
              </span>
            </div>
          </div>
        </div>

        {missingDates.length > 0 && (
          <div className="flex items-center gap-1.5 text-xs text-[#C84B31] bg-[#FCF1F1] px-2.5 py-1 rounded-lg border border-[#F7CBCA]">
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

            let cellBg = 'bg-white border-[#D5E5E5] text-[#2C3636]';
            if (day.active) {
              cellBg = day.evidenceUploaded 
                ? 'bg-[#B0D7D8]/20 border-[#B0D7D8] text-[#2C3636]' 
                : 'bg-[#F1F7F7] border-[#D5E5E5] text-[#2C3636]';
            } else if (isMissing) {
              cellBg = 'bg-[#FCF1F1] border-[#F7CBCA] text-[#C84B31]';
            }

            return (
              <div
                key={`act-${day.date}`}
                className={`flex flex-col items-center justify-between p-2 rounded-xl border text-center transition-all w-11 h-20 shadow-2xs ${cellBg}`}
                title={`${day.date} (${day.dayOfWeek}): ${
                  day.active
                    ? `${day.updatesCount} status transitions, ${day.attendanceLogged ? 'Attendance roll-call recorded' : 'No attendance'}, ${day.evidenceUploaded ? 'Photo proof uploaded' : ''}`
                    : isMissing
                    ? 'Missing operational reporting'
                    : 'Weekend / Inactive'
                }`}
              >
                <span className="text-[10px] text-[#5D6B6B] font-mono uppercase">{day.dayOfWeek}</span>
                <span className="text-xs font-bold font-mono my-0.5 tabular-nums">{dateNumber}</span>
                
                <div className="flex items-center justify-center gap-1 mt-auto">
                  {day.attendanceLogged && (
                    <span className="w-1.5 h-1.5 rounded-full bg-[#5D6B6B]" title="Attendance recorded" />
                  )}
                  {day.evidenceUploaded && (
                    <span className="w-1.5 h-1.5 rounded-full bg-[#B0D7D8]" title="Photo evidence submitted" />
                  )}
                  {day.updatesCount > 0 && !day.attendanceLogged && !day.evidenceUploaded && (
                    <span className="w-1.5 h-1.5 rounded-full bg-[#DDD3D3]" title="Task update recorded" />
                  )}
                  {!day.active && isMissing && (
                    <span className="w-1.5 h-1.5 rounded-full bg-[#F7CBCA]" title="Missing report" />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-4 text-[11px] text-[#5D6B6B] pt-1 border-t border-[#D5E5E5] font-mono">
        <div className="flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-[#5D6B6B]" />
          <span>Attendance Recorded</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-[#B0D7D8]" />
          <span>Photo Evidence Attached</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-[#DDD3D3]" />
          <span>Task Updates Submitted</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-[#F7CBCA]" />
          <span>Missing Weekday Report</span>
        </div>
      </div>
    </div>
  );
};
