import React from 'react';
import { ActivityCalendarPoint } from '../../../types/analytics.ts';
import { CheckCircle2, AlertTriangle, Camera, Calendar } from 'lucide-react';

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
      <div className="w-full flex items-center justify-center text-xs text-[#8CA98C] bg-[#141C15]/40 rounded-lg border border-[#8CA98C]/15 py-8">
        No daily reporting activity recorded for this period.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Consistency Header Metric */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 rounded-lg bg-[#141C15] border border-[#8CA98C]/20">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-md bg-[#3E5A3F]/30 border border-[#8CA98C]/30 flex items-center justify-center text-[#A3D9A5]">
            <Calendar className="w-4 h-4" />
          </div>
          <div>
            <div className="text-[11px] text-[#8CA98C] font-semibold uppercase tracking-wider">
              Reporting Consistency Index
            </div>
            <div className="text-sm font-bold text-[#F5F2EB] flex items-center gap-2">
              <span>{consistencyScore}% of operational days recorded</span>
              <span className={`text-[11px] font-mono font-medium ${
                consistencyScore >= 80 ? 'text-[#A3D9A5]' : consistencyScore >= 50 ? 'text-[#B08D57]' : 'text-[#E07A5F]'
              }`}>
                ({consistencyScore >= 80 ? 'Optimal' : consistencyScore >= 50 ? 'Moderate' : 'Under-reported'})
              </span>
            </div>
          </div>
        </div>

        {missingDates.length > 0 && (
          <div className="flex items-center gap-1.5 text-xs text-[#B08D57] bg-[#B08D57]/10 px-2.5 py-1 rounded-md border border-[#B08D57]/30">
            <AlertTriangle className="w-3.5 h-3.5" />
            <span>{missingDates.length} operational weekday(s) without logged activity</span>
          </div>
        )}
      </div>

      {/* Activity Timeline Grid */}
      <div className="overflow-x-auto pb-2">
        <div className="flex items-center gap-1.5 min-w-max">
          {activity.map((day) => {
            const isMissing = missingDates.includes(day.date);
            const dateNumber = day.date.split('-')[2];

            let cellBg = 'bg-[#141C15] border-[#8CA98C]/15';
            if (day.active) {
              cellBg = day.evidenceUploaded 
                ? 'bg-[#3E5A3F]/40 border-[#A3D9A5]/40 text-[#F5F2EB]' 
                : 'bg-[#243625] border-[#8CA98C]/40 text-[#F5F2EB]';
            } else if (isMissing) {
              cellBg = 'bg-[#E07A5F]/10 border-[#E07A5F]/30 text-[#E07A5F]';
            }

            return (
              <div
                key={`act-${day.date}`}
                className={`flex flex-col items-center justify-between p-2 rounded-md border text-center transition-all w-11 h-20 ${cellBg}`}
                title={`${day.date} (${day.dayOfWeek}): ${
                  day.active
                    ? `${day.updatesCount} status transitions, ${day.attendanceLogged ? 'Attendance roll-call recorded' : 'No attendance'}, ${day.evidenceUploaded ? 'Photo proof uploaded' : ''}`
                    : isMissing
                    ? 'Missing operational reporting'
                    : 'Weekend / Inactive'
                }`}
              >
                <span className="text-[10px] text-[#8CA98C] font-mono uppercase">{day.dayOfWeek}</span>
                <span className="text-xs font-bold font-mono my-0.5">{dateNumber}</span>
                
                <div className="flex items-center justify-center gap-1 mt-auto">
                  {day.attendanceLogged && (
                    <span className="w-1.5 h-1.5 rounded-full bg-[#A3D9A5]" title="Attendance recorded" />
                  )}
                  {day.evidenceUploaded && (
                    <span className="w-1.5 h-1.5 rounded-full bg-[#B08D57]" title="Photo evidence submitted" />
                  )}
                  {day.updatesCount > 0 && !day.attendanceLogged && !day.evidenceUploaded && (
                    <span className="w-1.5 h-1.5 rounded-full bg-[#F5F2EB]" title="Task update recorded" />
                  )}
                  {!day.active && isMissing && (
                    <span className="w-1.5 h-1.5 rounded-full bg-[#E07A5F]" title="Missing report" />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-4 text-[11px] text-[#8CA98C] pt-1 border-t border-[#8CA98C]/15 font-mono">
        <div className="flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-[#A3D9A5]" />
          <span>Attendance Recorded</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-[#B08D57]" />
          <span>Photo Evidence Attached</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-[#F5F2EB]" />
          <span>Task Updates Submitted</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-[#E07A5F]" />
          <span>Missing Weekday Report</span>
        </div>
      </div>
    </div>
  );
};
