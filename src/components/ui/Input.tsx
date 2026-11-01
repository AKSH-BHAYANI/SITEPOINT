import React from 'react';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  helperText?: string;
  error?: string;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  (
    {
      label,
      helperText,
      error,
      leftIcon,
      rightIcon,
      id,
      className = '',
      disabled = false,
      required = false,
      ...props
    },
    ref
  ) => {
    const inputId = id || (label ? label.toLowerCase().replace(/\s+/g, '-') : undefined);

    return (
      <div className="w-full space-y-1.5">
        {label && (
          <label
            htmlFor={inputId}
            className="block text-xs font-semibold text-[#D9C7A3] select-none"
          >
            {label}
            {required && <span className="text-[#E07A5F] ml-0.5">*</span>}
          </label>
        )}

        <div className="relative rounded-lg shadow-2xs">
          {leftIcon && (
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#8CA98C]">
              {leftIcon}
            </div>
          )}

          <input
            ref={ref}
            id={inputId}
            disabled={disabled}
            required={required}
            className={`block w-full rounded-lg border text-xs transition-colors bg-[#141C15] text-[#F5F2EB] placeholder:text-[#8CA98C]/60 disabled:bg-[#1F2A1F]/50 disabled:text-[#8CA98C]/60 disabled:cursor-not-allowed ${
              leftIcon ? 'pl-9' : 'pl-3'
            } ${rightIcon ? 'pr-9' : 'pr-3'} py-2 ${
              error
                ? 'border-[#991B1B] focus:border-[#EF4444] focus:ring-1 focus:ring-[#EF4444]'
                : 'border-[#8CA98C]/30 hover:border-[#8CA98C]/60 focus:border-[#B08D57] focus:ring-1 focus:ring-[#B08D57]'
            } focus:outline-hidden ${className}`}
            {...props}
          />

          {rightIcon && (
            <div className="absolute inset-y-0 right-0 pr-3 flex items-center pointer-events-none text-[#8CA98C]">
              {rightIcon}
            </div>
          )}
        </div>

        {error && (
          <p className="text-[11px] font-medium text-[#FCA5A5] flex items-center gap-1">
            <span>{error}</span>
          </p>
        )}

        {!error && helperText && (
          <p className="text-[11px] text-[#8CA98C] leading-normal">{helperText}</p>
        )}
      </div>
    );
  }
);

Input.displayName = 'Input';
