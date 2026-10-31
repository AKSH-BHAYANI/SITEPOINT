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
  const baseStyles = 'inline-flex items-center font-semibold rounded-md border select-none';

  const variantStyles: Record<BadgeVariant, { badge: string; dot: string }> = {
    slate: {
      badge: 'bg-slate-100 text-slate-700 border-slate-200/80',
      dot: 'bg-slate-500',
    },
    amber: {
      badge: 'bg-amber-50 text-amber-800 border-amber-200',
      dot: 'bg-amber-500',
    },
    sky: {
      badge: 'bg-sky-50 text-sky-800 border-sky-200',
      dot: 'bg-sky-500',
    },
    emerald: {
      badge: 'bg-emerald-50 text-emerald-800 border-emerald-200',
      dot: 'bg-emerald-500',
    },
    rose: {
      badge: 'bg-rose-50 text-rose-800 border-rose-200',
      dot: 'bg-rose-500',
    },
    violet: {
      badge: 'bg-violet-50 text-violet-800 border-violet-200',
      dot: 'bg-violet-500',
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
          className={`w-1.5 h-1.5 rounded-full shrink-0 ${currentVariant.dot}`}
          aria-hidden="true"
        />
      )}
      {icon && <span className="shrink-0">{icon}</span>}
      <span>{children}</span>
    </span>
  );
};
