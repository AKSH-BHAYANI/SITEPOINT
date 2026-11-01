import React from 'react';

export type BadgeVariant = 'slate' | 'amber' | 'sky' | 'emerald' | 'rose' | 'violet';
export type BadgeSize = 'sm' | 'md';

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
  size?: BadgeSize;
  dot?: boolean;
  icon?: React.ReactNode;
}

export const Badge: React.FC<BadgeProps> = ({
  children,
  variant = 'slate',
  size = 'sm',
  dot = false,
  icon,
  className = '',
  ...props
}) => {
  const baseStyles = 'inline-flex items-center font-semibold rounded-lg border select-none transition-colors';

  const variantStyles: Record<BadgeVariant, { badge: string; dot: string }> = {
    slate: {
      badge: 'bg-[#F1F7F7] text-[#5D6B6B] border-[#D5E5E5]',
      dot: 'bg-[#5D6B6B]',
    },
    amber: {
      badge: 'bg-[#FFF9EE] text-[#9A7338] border-[#E8DEC8]',
      dot: 'bg-[#B08D57]',
    },
    sky: {
      badge: 'bg-[#E8F4F4] text-[#3D6E70] border-[#B0D7D8]',
      dot: 'bg-[#4A7C7D]',
    },
    emerald: {
      badge: 'bg-[#EAF5F2] text-[#2C6352] border-[#B0D7D8]',
      dot: 'bg-[#3D7463]',
    },
    rose: {
      badge: 'bg-[#FCF1F1] text-[#C84B31] border-[#F7CBCA]',
      dot: 'bg-[#E07A5F]',
    },
    violet: {
      badge: 'bg-[#F4F1F7] text-[#584D63] border-[#DDD3D3]',
      dot: 'bg-[#695D75]',
    },
  };

  const sizeStyles: Record<BadgeSize, string> = {
    sm: 'text-[10px] uppercase tracking-wider px-2 py-0.5 gap-1.5',
    md: 'text-xs px-2.5 py-1 gap-1.5',
  };

  const currentVariant = variantStyles[variant] || variantStyles.slate;

  return (
    <span
      className={`${baseStyles} ${currentVariant.badge} ${sizeStyles[size]} ${className}`}
      {...props}
    >
      {dot && (
        <span
          className={`w-1.5 h-1.5 rounded-full ${currentVariant.dot} shrink-0`}
          aria-hidden="true"
        />
      )}
      {icon && <span className="shrink-0">{icon}</span>}
      {children}
    </span>
  );
};
