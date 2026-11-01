import React, { useState } from 'react';

export interface BarSeries {
  key: string;
  label: string;
  color: string;
}

export interface SvgBarChartProps {
  data: Array<{
    label: string;
    sublabel?: string;
    [key: string]: any;
  }>;
  series: BarSeries[];
  height?: number;
  stacked?: boolean;
  horizontal?: boolean;
  yAxisLabel?: string;
  emptyMessage?: string;
  onBarClick?: (item: any) => void;
}

export const SvgBarChart: React.FC<SvgBarChartProps> = ({
  data,
  series,
  height = 240,
  stacked = false,
  yAxisLabel,
  emptyMessage = 'No comparative data recorded',
  onBarClick,
}) => {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  if (!data || data.length === 0) {
    return (
      <div 
        className="w-full flex items-center justify-center text-xs text-[#8CA98C] bg-[#141C15]/40 rounded-lg border border-[#8CA98C]/15"
        style={{ height }}
      >
        {emptyMessage}
      </div>
    );
  }

  // Calculate maximum value
  let maxValue = 0;
  if (stacked) {
    data.forEach((d) => {
      let sum = 0;
      series.forEach((s) => {
        sum += Number(d[s.key]) || 0;
      });
      if (sum > maxValue) maxValue = sum;
    });
  } else {
    data.forEach((d) => {
      series.forEach((s) => {
        const val = Number(d[s.key]) || 0;
        if (val > maxValue) maxValue = val;
      });
    });
  }

  const yMax = maxValue > 0 ? Math.ceil(maxValue * 1.15) : 10;
  const padding = { top: 20, right: 20, bottom: 42, left: 44 };
  const width = 640;
  const chartWidth = width - padding.left - padding.right;
  const chartHeight = height - padding.top - padding.bottom;

  const tickCount = 4;
  const yTicks = Array.from({ length: tickCount + 1 }, (_, i) => Math.round((yMax / tickCount) * i));

  const groupWidth = chartWidth / data.length;
  const barPadding = groupWidth * 0.25;
  const effectiveBarArea = groupWidth - barPadding;
  const individualBarWidth = stacked ? effectiveBarArea : effectiveBarArea / series.length;

  return (
    <div className="w-full relative">
      <div className="flex items-center justify-between mb-2">
        <div className="text-[11px] text-[#8CA98C] font-mono">
          {yAxisLabel && <span>{yAxisLabel}</span>}
        </div>
        <div className="flex items-center gap-4 text-xs">
          {series.map((s) => (
            <div key={s.key} className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs" style={{ backgroundColor: s.color }} />
              <span className="text-[#8CA98C] text-[11px] font-medium">{s.label}</span>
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
          {/* Horizontal Grid lines */}
          {yTicks.map((tickVal, i) => {
            const y = padding.top + chartHeight - (tickVal / yMax) * chartHeight;
            return (
              <g key={`bar-ytick-${i}`}>
                <line
                  x1={padding.left}
                  y1={y}
                  x2={width - padding.right}
                  y2={y}
                  stroke="#8CA98C"
                  strokeOpacity="0.12"
                  strokeDasharray="2 2"
                />
                <text
                  x={padding.left - 8}
                  y={y + 3.5}
                  textAnchor="end"
                  className="fill-[#8CA98C]/70 text-[10px] font-mono"
                >
                  {tickVal}
                </text>
              </g>
            );
          })}

          {/* Render Bars */}
          {data.map((item, groupIdx) => {
            const groupX = padding.left + groupIdx * groupWidth + barPadding / 2;

            if (stacked) {
              let currentYOffset = 0;
              return (
                <g 
                  key={`group-${groupIdx}`}
                  className="cursor-pointer"
                  onMouseEnter={() => setHoveredIndex(groupIdx)}
                  onMouseLeave={() => setHoveredIndex(null)}
                  onClick={() => onBarClick && onBarClick(item)}
                >
                  {series.map((s) => {
                    const val = Number(item[s.key]) || 0;
                    if (val === 0) return null;
                    const barH = (val / yMax) * chartHeight;
                    const y = padding.top + chartHeight - currentYOffset - barH;
                    currentYOffset += barH;

                    return (
                      <rect
                        key={`stacked-${groupIdx}-${s.key}`}
                        x={groupX}
                        y={y}
                        width={effectiveBarArea}
                        height={Math.max(2, barH)}
                        fill={s.color}
                        rx="1"
                        className="transition-opacity hover:opacity-85"
                      />
                    );
                  })}
                </g>
              );
            }

            // Grouped bars
            return (
              <g 
                key={`group-${groupIdx}`}
                className="cursor-pointer"
                onMouseEnter={() => setHoveredIndex(groupIdx)}
                onMouseLeave={() => setHoveredIndex(null)}
                onClick={() => onBarClick && onBarClick(item)}
              >
                {series.map((s, seriesIdx) => {
                  const val = Number(item[s.key]) || 0;
                  const barH = (val / yMax) * chartHeight;
                  const x = groupX + seriesIdx * individualBarWidth;
                  const y = padding.top + chartHeight - barH;

                  return (
                    <rect
                      key={`bar-${groupIdx}-${s.key}`}
                      x={x}
                      y={y}
                      width={Math.max(2, individualBarWidth - 2)}
                      height={Math.max(val > 0 ? 3 : 0, barH)}
                      fill={s.color}
                      rx="2"
                      className="transition-opacity hover:opacity-85"
                    />
                  );
                })}
              </g>
            );
          })}

          {/* X Axis Labels */}
          {data.map((item, groupIdx) => {
            const groupX = padding.left + groupIdx * groupWidth + groupWidth / 2;
            const isHovered = hoveredIndex === groupIdx;

            return (
              <g key={`label-${groupIdx}`}>
                <text
                  x={groupX}
                  y={height - 22}
                  textAnchor="middle"
                  className={`text-[10px] font-mono transition-colors ${
                    isHovered ? 'fill-[#F5F2EB] font-bold' : 'fill-[#8CA98C]'
                  }`}
                >
                  {item.label.length > 10 ? `${item.label.slice(0, 9)}…` : item.label}
                </text>
                {item.sublabel && (
                  <text
                    x={groupX}
                    y={height - 8}
                    textAnchor="middle"
                    className="fill-[#8CA98C]/60 text-[9px] font-mono"
                  >
                    {item.sublabel}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>

      {/* Floating Tooltip */}
      {hoveredIndex !== null && data[hoveredIndex] && (
        <div 
          className="absolute z-10 pointer-events-none bg-[#0B0F0D] border border-[#8CA98C]/40 rounded-md p-2.5 shadow-xl text-xs"
          style={{
            top: 10,
            left: `${Math.min(85, Math.max(15, ((hoveredIndex + 0.5) / data.length) * 100))}%`,
            transform: 'translateX(-50%)',
          }}
        >
          <div className="text-[11px] font-bold text-[#F5F2EB] border-b border-[#8CA98C]/20 pb-1 mb-1.5">
            {data[hoveredIndex].label}
          </div>
          {series.map((s) => (
            <div key={`tip-bar-${s.key}`} className="flex items-center justify-between gap-4 text-[11px] py-0.5">
              <span className="text-[#8CA98C] flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-xs" style={{ backgroundColor: s.color }} />
                {s.label}:
              </span>
              <span className="font-bold text-[#F5F2EB] font-mono">
                {data[hoveredIndex][s.key] ?? 0}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
