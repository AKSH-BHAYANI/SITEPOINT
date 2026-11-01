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
      'inline-flex items-center justify-center font-medium transition-all select-none rounded-lg focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-[#B08D57] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0B0F0D] disabled:opacity-50 disabled:pointer-events-none cursor-pointer disabled:cursor-not-allowed';

    // Variant styles aligned with Forest & Earth Palette
    const variantStyles: Record<ButtonVariant, string> = {
      primary:
        'bg-[#B08D57] hover:bg-[#C4A066] active:bg-[#9B7946] text-[#0B0F0D] font-bold shadow-sm border border-[#D9C7A3]/40',
      secondary:
        'bg-[#3E5A3F] hover:bg-[#4C6E4D] active:bg-[#324933] text-[#F5F2EB] font-semibold border border-[#8CA98C]/30 shadow-xs',
      outline:
        'bg-[#1F2A1F]/60 hover:bg-[#3E5A3F]/50 active:bg-[#3E5A3F] text-[#D9C7A3] hover:text-[#F5F2EB] border border-[#8CA98C]/40 shadow-xs',
      ghost:
        'bg-transparent hover:bg-[#1F2A1F] active:bg-[#3E5A3F]/40 text-[#8CA98C] hover:text-[#F5F2EB]',
      danger:
        'bg-[#4A181A] hover:bg-[#602023] active:bg-[#3A1214] text-[#FCA5A5] font-medium shadow-xs border border-[#991B1B]/40',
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
