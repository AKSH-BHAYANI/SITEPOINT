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
  const baseStyles = 'inline-flex items-center font-medium rounded-md border select-none transition-colors';

  const variantStyles: Record<BadgeVariant, { badge: string; dot: string }> = {
    slate: {
      badge: 'bg-[#F1F5F9] text-[#475569] border-[#E2E8F0]',
      dot: 'bg-[#64748B]',
    },
    amber: {
      badge: 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]',
      dot: 'bg-[#D97706]',
    },
    sky: {
      badge: 'bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]',
      dot: 'bg-[#2563EB]',
    },
    emerald: {
      badge: 'bg-[#F0FDF4] text-[#15803D] border-[#BBF7D0]',
      dot: 'bg-[#16A34A]',
    },
    rose: {
      badge: 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]',
      dot: 'bg-[#DC2626]',
    },
    violet: {
      badge: 'bg-[#F8FAFC] text-[#334155] border-[#CBD5E1]',
      dot: 'bg-[#475569]',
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
