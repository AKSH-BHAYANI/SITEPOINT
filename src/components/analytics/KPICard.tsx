import React from 'react';

export interface KPICardProps {
  label: string;
  value: string | number;
  subtext?: string;
  icon?: React.ReactNode;
  variant?: 'default' | 'success' | 'warning' | 'danger' | 'amber' | 'aqua' | 'mint' | 'warmgrey';
  trendText?: string;
}

export const KPICard: React.FC<KPICardProps> = ({
  label,
  value,
  subtext,
  icon,
  variant = 'default',
  trendText,
}) => {
  const variantStyles = {
    default: {
      cardBg: 'bg-white',
      border: 'border-[#EAECEF] hover:border-[#F97316]',
      iconBg: 'bg-[#F6F7F9]',
      iconColor: 'text-[#6B7280]',
      valueColor: 'text-[#111827]',
      dotColor: 'bg-[#6B7280]',
    },
    success: {
      cardBg: 'bg-[#EFF7F7]',
      border: 'border-[#A7F3D0] hover:border-[#10B981]',
      iconBg: 'bg-white',
      iconColor: 'text-[#15803D] dark:text-emerald-400',
      valueColor: 'text-[#111827]',
      dotColor: 'bg-[#16A34A]',
    },
    warning: {
      cardBg: 'bg-[#F7F5F5]',
      border: 'border-[#EAECEF] hover:border-[#F97316]',
      iconBg: 'bg-white',
      iconColor: 'text-[#6B7280]',
      valueColor: 'text-[#111827]',
      dotColor: 'bg-[#6B7280]',
    },
    danger: {
      cardBg: 'bg-[#FEF2F2]',
      border: 'border-[#FECACA] hover:border-[#FECACA]',
      iconBg: 'bg-white',
      iconColor: 'text-[#B91C1C]',
      valueColor: 'text-[#111827]',
      dotColor: 'bg-[#DC2626]',
    },
    amber: {
      cardBg: 'bg-[#F7F5F5]',
      border: 'border-[#EAECEF] hover:border-[#F97316]',
      iconBg: 'bg-white',
      iconColor: 'text-[#6B7280]',
      valueColor: 'text-[#111827]',
      dotColor: 'bg-[#6B7280]',
    },
    aqua: {
      cardBg: 'bg-[#F0F8F8]',
      border: 'border-[#FED7AA] hover:border-[#F97316]',
      iconBg: 'bg-white',
      iconColor: 'text-[#F97316] dark:text-orange-400',
      valueColor: 'text-[#111827]',
      dotColor: 'bg-[#F97316]',
    },
    mint: {
      cardBg: 'bg-[#EFF7F7]',
      border: 'border-[#A7F3D0] hover:border-[#10B981]',
      iconBg: 'bg-white',
      iconColor: 'text-[#15803D] dark:text-emerald-400',
      valueColor: 'text-[#111827]',
      dotColor: 'bg-[#16A34A]',
    },
    warmgrey: {
      cardBg: 'bg-[#F7F5F5]',
      border: 'border-[#EAECEF] hover:border-[#F97316]',
      iconBg: 'bg-white',
      iconColor: 'text-[#6B7280]',
      valueColor: 'text-[#111827]',
      dotColor: 'bg-[#6B7280]',
    },
  };

  const currentStyle = variantStyles[variant] || variantStyles.default;

  return (
    <div className={`p-4 sm:p-5 rounded-lg ${currentStyle.cardBg} border ${currentStyle.border} shadow-xs flex flex-col justify-between transition-all duration-200 hover:-translate-y-0.5 hover:shadow-sm group`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center space-x-1.5">
            <span className={`w-2 h-2 rounded-full ${currentStyle.dotColor}`} />
            <span className="text-[11px] font-bold text-[#6B7280] uppercase tracking-wider truncate block">
              {label}
            </span>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className={`text-2xl sm:text-3xl font-semibold tabular-nums tracking-tight ${currentStyle.valueColor}`}>
              {value}
            </span>
            {trendText && (
              <span className="text-[11px] text-[#6B7280] font-medium">
                {trendText}
              </span>
            )}
          </div>
        </div>

        {icon && (
          <div className={`w-9 h-9 rounded-lg ${currentStyle.iconBg} border border-[#EAECEF] flex items-center justify-center ${currentStyle.iconColor} shrink-0 shadow-2xs transition-transform duration-200 group-hover:scale-105`}>
            {icon}
          </div>
        )}
      </div>

      {subtext && (
        <div className="mt-3 pt-2.5 border-t border-[#EAECEF]/60 dark:border-[#1F2937] text-[11px] text-[#6B7280] leading-snug">
          {subtext}
        </div>
      )}
    </div>
  );
};
