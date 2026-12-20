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
    // Base styles: accessible focus ring, transition, flex centering
    const baseStyles =
      'inline-flex items-center justify-center font-medium transition-all duration-150 active:scale-[0.97] select-none rounded-lg focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-[#4F46E5] focus-visible:ring-offset-2 focus-visible:ring-offset-white disabled:opacity-50 disabled:pointer-events-none cursor-pointer disabled:cursor-not-allowed';

    // Variant styles aligned with Executive Slate & Indigo ERP palette
    const variantStyles: Record<ButtonVariant, string> = {
      primary:
        'bg-[#4F46E5] hover:bg-[#4338CA] active:bg-[#3730A3] text-white font-medium shadow-2xs border border-transparent',
      secondary:
        'bg-[#F3F4F6] hover:bg-[#E5E7EB] active:bg-[#D1D5DB] text-[#111827] font-medium border border-[#E5E7EB]',
      outline:
        'bg-white hover:bg-[#F9FAFB] active:bg-[#F3F4F6] text-[#111827] font-medium border border-[#E5E7EB] shadow-2xs',
      ghost:
        'bg-transparent hover:bg-[#F3F4F6] active:bg-[#E5E7EB] text-[#4B5563] hover:text-[#111827]',
      danger:
        'bg-[#FEF2F2] hover:bg-[#FEE2E2] active:bg-[#FECACA] text-[#DC2626] font-medium border border-[#FECACA]',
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
