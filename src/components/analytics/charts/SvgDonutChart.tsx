import React, { useState } from 'react';

export interface DonutSegment {
  label: string;
  value: number;
  color: string;
  sublabel?: string;
}

export interface SvgDonutChartProps {
  segments: DonutSegment[];
  size?: number;
  strokeWidth?: number;
  centerLabel?: string;
  centerValue?: string | number;
  emptyMessage?: string;
}

export const SvgDonutChart: React.FC<SvgDonutChartProps> = ({
  segments,
  size = 200,
  strokeWidth = 26,
  centerLabel = 'Total',
  centerValue,
  emptyMessage = 'No distribution data',
}) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const total = segments.reduce((acc, s) => acc + (Number(s.value) || 0), 0);

  if (total === 0) {
    return (
      <div 
        className="w-full flex items-center justify-center text-xs text-[#6B7280] bg-[#F6F7F9] rounded-lg border border-[#EAECEF] py-8 font-sans"
      >
        {emptyMessage}
      </div>
    );
  }

  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  let accumulatedAngle = 0;

  return (
    <div className="flex flex-col sm:flex-row items-center justify-center gap-6 font-sans">
      <div className="relative" style={{ width: size, height: size }}>
        <svg
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          className="transform -rotate-90 select-none"
        >
          {/* Background circle track */}
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="var(--surface-secondary)"
            strokeWidth={strokeWidth}
          />

          {/* Slices */}
          {segments.map((seg, idx) => {
            const val = Number(seg.value) || 0;
            if (val === 0) return null;
            const slicePct = val / total;
            const strokeDasharray = `${slicePct * circumference} ${circumference}`;
            const strokeDashoffset = -accumulatedAngle * circumference;
            accumulatedAngle += slicePct;

            const isHovered = hoveredIdx === idx;

            return (
              <circle
                key={`donut-slice-${idx}`}
                cx={size / 2}
                cy={size / 2}
                r={radius}
                fill="none"
                stroke={seg.color}
                strokeWidth={isHovered ? strokeWidth + 4 : strokeWidth}
                strokeDasharray={strokeDasharray}
                strokeDashoffset={strokeDashoffset}
                className="transition-all duration-200 cursor-pointer"
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
              />
            );
          })}
        </svg>

        {/* Center label */}
        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none text-center">
          <span className="text-[10px] text-[#6B7280] uppercase tracking-wider font-bold">
            {hoveredIdx !== null ? segments[hoveredIdx].label : centerLabel}
          </span>
          <span className="text-xl font-semibold tabular-nums text-[#111827] font-mono tracking-tight">
            {hoveredIdx !== null ? segments[hoveredIdx].value : centerValue ?? total}
          </span>
          {hoveredIdx !== null && (
            <span className="text-[10px] text-[#6B7280] font-mono font-bold">
              {Math.round(((segments[hoveredIdx].value || 0) / total) * 1000) / 10}%
            </span>
          )}
        </div>
      </div>

      {/* Legend */}
      <div className="flex flex-col gap-1.5 min-w-[140px]">
        {segments.map((seg, idx) => {
          const val = Number(seg.value) || 0;
          const pct = Math.round((val / total) * 1000) / 10;
          const isHovered = hoveredIdx === idx;

          return (
            <div
              key={`legend-${idx}`}
              className={`flex items-center justify-between text-xs px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer ${
                isHovered ? 'bg-[#F6F7F9] shadow-2xs font-bold' : 'hover:bg-[#F6F7F9]/60'
              }`}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
            >
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: seg.color }} />
                <span className="text-[#111827] font-semibold text-[11px]">{seg.label}</span>
              </div>
              <div className="flex items-center gap-2 font-mono text-[11px]">
                <span className="text-[#111827] font-bold">{val}</span>
                <span className="text-[#6B7280] text-[10px]">{pct}%</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
