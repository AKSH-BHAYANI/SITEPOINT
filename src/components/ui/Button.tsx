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
      'inline-flex items-center justify-center font-medium transition-all select-none rounded-xl focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-[#5D6B6B] focus-visible:ring-offset-2 focus-visible:ring-offset-white disabled:opacity-50 disabled:pointer-events-none cursor-pointer disabled:cursor-not-allowed';

    // Variant styles aligned with Pastel 6-Color Palette
    const variantStyles: Record<ButtonVariant, string> = {
      primary:
        'bg-[#5D6B6B] hover:bg-[#4E5B5B] active:bg-[#3D4747] text-white font-semibold shadow-xs border border-transparent',
      secondary:
        'bg-[#F1F7F7] hover:bg-[#E2EDED] active:bg-[#D5E5E5] text-[#2C3636] font-semibold border border-[#D5E5E5] shadow-2xs',
      outline:
        'bg-white hover:bg-[#F1F7F7] active:bg-[#E2EDED] text-[#2C3636] font-medium border border-[#D5E5E5] shadow-2xs',
      ghost:
        'bg-transparent hover:bg-[#F1F7F7] active:bg-[#E2EDED] text-[#5D6B6B] hover:text-[#2C3636]',
      danger:
        'bg-[#FCF1F1] hover:bg-[#F7CBCA] active:bg-[#F3B7B6] text-[#C84B31] font-semibold border border-[#F7CBCA]',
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
