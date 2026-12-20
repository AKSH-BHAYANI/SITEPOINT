import React, { useState } from 'react';

export interface LineChartSeries {
  key: string;
  label: string;
  color: string;
}

export interface SvgLineChartProps {
  data: Array<Record<string, any>>;
  series: LineChartSeries[];
  height?: number;
  yAxisLabel?: string;
  emptyMessage?: string;
  areaFill?: boolean;
}

export const SvgLineChart: React.FC<SvgLineChartProps> = ({
  data,
  series,
  height = 200,
  yAxisLabel,
  emptyMessage = 'No trend data recorded for this period',
  areaFill = true,
}) => {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  if (!data || data.length === 0) {
    return (
      <div 
        className="w-full flex items-center justify-center text-xs text-[#6B7280] bg-[#F6F7F9] rounded-lg border border-[#EAECEF]"
        style={{ height }}
      >
        {emptyMessage}
      </div>
    );
  }

  // Calculate scales
  let maxValue = 0;
  series.forEach((s) => {
    data.forEach((d) => {
      const v = Number(d[s.key]) || 0;
      if (v > maxValue) maxValue = v;
    });
  });

  const yMax = maxValue > 0 ? Math.ceil(maxValue * 1.15) : 10;
  const padding = { top: 20, right: 24, bottom: 32, left: 44 };
  const width = 640; // SVG internal coordinate space (viewBox handles responsiveness)
  const chartWidth = width - padding.left - padding.right;
  const chartHeight = height - padding.top - padding.bottom;

  const getX = (index: number) => {
    if (data.length <= 1) return padding.left + chartWidth / 2;
    return padding.left + (index / (data.length - 1)) * chartWidth;
  };

  const getY = (val: number) => {
    return padding.top + chartHeight - (val / yMax) * chartHeight;
  };

  // Build grid ticks
  const tickCount = 4;
  const yTicks = Array.from({ length: tickCount + 1 }, (_, i) => Math.round((yMax / tickCount) * i));

  // Build step downsamplers for x-axis if data has many points
  const xSkip = data.length > 14 ? Math.ceil(data.length / 7) : 1;

  return (
    <div className="w-full relative font-sans">
      <div className="flex items-center justify-between mb-2">
        <div className="text-[11px] text-[#6B7280] font-mono">
          {yAxisLabel && <span>{yAxisLabel}</span>}
        </div>
        <div className="flex items-center gap-4 text-xs">
          {series.map((s) => (
            <div key={s.key} className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: s.color }} />
              <span className="text-[#6B7280] text-[11px] font-semibold">{s.label}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="w-full overflow-hidden">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-auto overflow-visible select-none"
          preserveAspectRatio="none"
          style={{ maxHeight: height }}
        >
          <defs>
            {series.map((s) => (
              <linearGradient key={`grad-${s.key}`} id={`grad-${s.key}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={s.color} stopOpacity="0.25" />
                <stop offset="100%" stopColor={s.color} stopOpacity="0.0" />
              </linearGradient>
            ))}
          </defs>

          {/* Horizontal Grid lines */}
          {yTicks.map((tickVal, i) => {
            const y = getY(tickVal);
            return (
              <g key={`ytick-${i}`}>
                <line
                  x1={padding.left}
                  y1={y}
                  x2={width - padding.right}
                  y2={y}
                  stroke="var(--border-subtle)"
                  strokeOpacity="0.8"
                  strokeDasharray="2 2"
                />
                <text
                  x={padding.left - 8}
                  y={y + 3.5}
                  textAnchor="end"
                  className="fill-[#6B7280] text-[10px] font-mono"
                >
                  {tickVal}
                </text>
              </g>
            );
          })}

          {/* Area Fills */}
          {areaFill && series.map((s) => {
            const points = data.map((d, i) => `${getX(i)},${getY(Number(d[s.key]) || 0)}`).join(' ');
            const areaPath = `M ${getX(0)},${padding.top + chartHeight} L ${points} L ${getX(data.length - 1)},${padding.top + chartHeight} Z`;
            return (
              <path
                key={`area-${s.key}`}
                d={areaPath}
                fill={`url(#grad-${s.key})`}
                className="transition-opacity duration-200"
              />
            );
          })}

          {/* Lines */}
          {series.map((s) => {
            const pathData = data.reduce((acc, d, i) => {
              const x = getX(i);
              const y = getY(Number(d[s.key]) || 0);
              return i === 0 ? `M ${x},${y}` : `${acc} L ${x},${y}`;
            }, '');

            return (
              <path
                key={`line-${s.key}`}
                d={pathData}
                fill="none"
                stroke={s.color}
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            );
          })}

          {/* Hover Column Indicator & Data Points */}
          {hoveredIndex !== null && hoveredIndex >= 0 && hoveredIndex < data.length && (
            <g>
              <line
                x1={getX(hoveredIndex)}
                y1={padding.top}
                x2={getX(hoveredIndex)}
                y2={padding.top + chartHeight}
                stroke="#6B7280"
                strokeOpacity="0.5"
                strokeDasharray="3 3"
              />
              {series.map((s) => {
                const val = Number(data[hoveredIndex][s.key]) || 0;
                return (
                  <circle
                    key={`point-${s.key}`}
                    cx={getX(hoveredIndex)}
                    cy={getY(val)}
                    r="4.5"
                    fill={s.color}
                    stroke="var(--surface-primary)"
                    strokeWidth="2"
                  />
                );
              })}
            </g>
          )}

          {/* Transparent Hover Hit Areas */}
          {data.map((_, idx) => {
            const x = getX(idx);
            const w = chartWidth / data.length;
            return (
              <rect
                key={`hit-${idx}`}
                x={x - w / 2}
                y={padding.top}
                width={w}
                height={chartHeight}
                fill="transparent"
                className="cursor-pointer"
                onMouseEnter={() => setHoveredIndex(idx)}
                onMouseLeave={() => setHoveredIndex(null)}
              />
            );
          })}

          {/* X Axis Labels */}
          {data.map((d, idx) => {
            if (idx % xSkip !== 0 && idx !== data.length - 1) return null;
            const x = getX(idx);
            return (
              <text
                key={`xlabel-${idx}`}
                x={x}
                y={height - 10}
                textAnchor="middle"
                className="fill-[#6B7280] text-[10px] font-mono"
              >
                {d.label}
              </text>
            );
          })}
        </svg>
      </div>

      {/* Floating Tooltip */}
      {hoveredIndex !== null && data[hoveredIndex] && (
        <div 
          className="absolute z-10 pointer-events-none bg-white border border-[#EAECEF] rounded-lg p-2.5 shadow-lg text-xs"
          style={{
            top: 10,
            left: `${Math.min(85, Math.max(15, ((hoveredIndex + 0.5) / data.length) * 100))}%`,
            transform: 'translateX(-50%)',
          }}
        >
          <div className="text-[10px] text-[#6B7280] font-mono border-b border-[#EAECEF] pb-1 mb-1 font-bold">
            {data[hoveredIndex].date || data[hoveredIndex].label}
          </div>
          {series.map((s) => (
            <div key={`tip-${s.key}`} className="flex items-center justify-between gap-3 text-[11px]">
              <span className="text-[#6B7280] flex items-center gap-1 font-medium">
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: s.color }} />
                {s.label}:
              </span>
              <span className="font-bold text-[#111827] font-mono">
                {data[hoveredIndex][s.key] ?? 0}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
