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
      border: 'border-[#D5E5E5] hover:border-[#B0D7D8]',
      iconBg: 'bg-[#F1F7F7]',
      iconColor: 'text-[#5D6B6B]',
      valueColor: 'text-[#2C3636]',
      dotColor: 'bg-[#5D6B6B]',
    },
    success: {
      cardBg: 'bg-[#EFF7F7]',
      border: 'border-[#D5E5E5] hover:border-[#B0D7D8]',
      iconBg: 'bg-white',
      iconColor: 'text-[#2C6352]',
      valueColor: 'text-[#2C3636]',
      dotColor: 'bg-[#3D7463]',
    },
    warning: {
      cardBg: 'bg-[#F7F5F5]',
      border: 'border-[#D5E5E5] hover:border-[#DDD3D3]',
      iconBg: 'bg-white',
      iconColor: 'text-[#5D6B6B]',
      valueColor: 'text-[#2C3636]',
      dotColor: 'bg-[#5D6B6B]',
    },
    danger: {
      cardBg: 'bg-[#FCF1F1]',
      border: 'border-[#F7CBCA] hover:border-[#F7CBCA]',
      iconBg: 'bg-white',
      iconColor: 'text-[#C84B31]',
      valueColor: 'text-[#2C3636]',
      dotColor: 'bg-[#E07A5F]',
    },
    amber: {
      cardBg: 'bg-[#F7F5F5]',
      border: 'border-[#D5E5E5] hover:border-[#DDD3D3]',
      iconBg: 'bg-white',
      iconColor: 'text-[#5D6B6B]',
      valueColor: 'text-[#2C3636]',
      dotColor: 'bg-[#5D6B6B]',
    },
    aqua: {
      cardBg: 'bg-[#F0F8F8]',
      border: 'border-[#D5E5E5] hover:border-[#B0D7D8]',
      iconBg: 'bg-white',
      iconColor: 'text-[#3D6E70]',
      valueColor: 'text-[#2C3636]',
      dotColor: 'bg-[#B0D7D8]',
    },
    mint: {
      cardBg: 'bg-[#EFF7F7]',
      border: 'border-[#D5E5E5] hover:border-[#B0D7D8]',
      iconBg: 'bg-white',
      iconColor: 'text-[#2C6352]',
      valueColor: 'text-[#2C3636]',
      dotColor: 'bg-[#3D7463]',
    },
    warmgrey: {
      cardBg: 'bg-[#F7F5F5]',
      border: 'border-[#D5E5E5] hover:border-[#DDD3D3]',
      iconBg: 'bg-white',
      iconColor: 'text-[#5D6B6B]',
      valueColor: 'text-[#2C3636]',
      dotColor: 'bg-[#5D6B6B]',
    },
  };

  const currentStyle = variantStyles[variant] || variantStyles.default;

  return (
    <div className={`p-4 sm:p-5 rounded-2xl ${currentStyle.cardBg} border ${currentStyle.border} shadow-xs flex flex-col justify-between transition-all group`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center space-x-1.5">
            <span className={`w-2 h-2 rounded-full ${currentStyle.dotColor}`} />
            <span className="text-[11px] font-bold text-[#5D6B6B] uppercase tracking-wider truncate block">
              {label}
            </span>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className={`text-2xl sm:text-3xl font-black tracking-tight ${currentStyle.valueColor}`}>
              {value}
            </span>
            {trendText && (
              <span className="text-[11px] text-[#5D6B6B] font-medium">
                {trendText}
              </span>
            )}
          </div>
        </div>

        {icon && (
          <div className={`w-9 h-9 rounded-xl ${currentStyle.iconBg} border border-[#D5E5E5] flex items-center justify-center ${currentStyle.iconColor} shrink-0 shadow-2xs`}>
            {icon}
          </div>
        )}
      </div>

      {subtext && (
        <div className="mt-3 pt-2.5 border-t border-[#D5E5E5]/60 text-[11px] text-[#5D6B6B] leading-snug">
          {subtext}
        </div>
      )}
    </div>
  );
};
