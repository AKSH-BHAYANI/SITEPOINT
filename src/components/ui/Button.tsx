import React from 'react';
import { Loader2 } from 'lucide-react';

export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  icon?: React.ReactNode;
  iconPosition?: 'left' | 'right';
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      children,
      variant = 'secondary',
      size = 'md',
      loading = false,
      disabled = false,
      icon,
      iconPosition = 'left',
      className = '',
      type = 'button',
      ...props
    },
    ref
  ) => {
    // Base styles: accessible amber focus ring, smooth orange hover transition, tactile press
    const baseStyles =
      'inline-flex items-center justify-center font-medium transition-all duration-200 active:scale-[0.975] select-none rounded-lg focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-[#F97316] focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:focus-visible:ring-offset-[#09090B] disabled:opacity-50 disabled:pointer-events-none cursor-pointer disabled:cursor-not-allowed';

    // Variant styles aligned with SITEPOINT Obsidian & Amber palette
    const variantStyles: Record<ButtonVariant, string> = {
      primary:
        'bg-[#F97316] hover:bg-[#EA580C] active:bg-[#C2410C] text-white font-semibold border border-[#FB923C]/40 shadow-[0_6px_18px_-6px_rgba(249,115,22,0.55)] hover:shadow-[0_10px_26px_-6px_rgba(249,115,22,0.72)]',
      secondary:
        'bg-[#F3F4F6] hover:bg-[#FFF7ED] active:bg-[#FFEDD5] text-[#111827] hover:text-[#EA580C] font-medium border border-[#E5E7EB] hover:border-[#F97316]',
      outline:
        'bg-white hover:bg-[#FFF7ED] active:bg-[#FFEDD5] text-[#111827] hover:text-[#EA580C] font-medium border border-[#E5E7EB] hover:border-[#F97316] shadow-2xs',
      ghost:
        'bg-transparent hover:bg-[#FFF7ED] active:bg-[#FFEDD5] text-[#4B5563] hover:text-[#EA580C]',
      danger:
        'sp-btn-danger bg-[#FEF2F2] hover:bg-[#FEE2E2] active:bg-[#FECACA] text-[#DC2626] font-medium border border-[#FECACA] hover:border-[#EF4444]',
    };

    // Size styles
    const sizeStyles: Record<ButtonSize, string> = {
      sm: 'text-xs px-2.5 py-1.5 gap-1.5',
      md: 'text-xs px-3.5 py-2 gap-2',
      lg: 'text-sm px-4 py-2.5 gap-2.5',
    };

    return (
      <button
        ref={ref}
        type={type}
        disabled={disabled || loading}
        className={`${baseStyles} ${variantStyles[variant]} ${sizeStyles[size]} ${className}`}
        {...props}
      >
        {loading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
        {!loading && icon && iconPosition === 'left' && <span className="shrink-0">{icon}</span>}
        {children && <span>{children}</span>}
        {!loading && icon && iconPosition === 'right' && <span className="shrink-0">{icon}</span>}
      </button>
    );
  }
);

Button.displayName = 'Button';
