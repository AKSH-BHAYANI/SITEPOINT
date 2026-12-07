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
      badge: 'bg-[#F3F4F6] text-[#4B5563] border-[#E5E7EB]',
      dot: 'bg-[#6B7280]',
    },
    amber: {
      badge: 'bg-[#FFFBEB] text-[#D97706] border-[#FDE68A]',
      dot: 'bg-[#F59E0B]',
    },
    sky: {
      badge: 'bg-[#EEF2FF] text-[#4F46E5] border-[#C7D2FE]',
      dot: 'bg-[#4F46E5]',
    },
    emerald: {
      badge: 'bg-[#ECFDF5] text-[#059669] border-[#A7F3D0]',
      dot: 'bg-[#10B981]',
    },
    rose: {
      badge: 'bg-[#FEF2F2] text-[#DC2626] border-[#FECACA]',
      dot: 'bg-[#EF4444]',
    },
    violet: {
      badge: 'bg-[#F5F3FF] text-[#6D28D9] border-[#DDD6FE]',
      dot: 'bg-[#7C3AED]',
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
