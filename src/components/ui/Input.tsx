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
            className="block text-xs font-semibold text-[#2C3636] select-none"
          >
            {label}
            {required && <span className="text-[#C84B31] ml-0.5">*</span>}
          </label>
        )}

        <div className="relative rounded-xl shadow-2xs">
          {leftIcon && (
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#5D6B6B]">
              {leftIcon}
            </div>
          )}

          <input
            ref={ref}
            id={inputId}
            disabled={disabled}
            required={required}
            className={`block w-full rounded-xl border text-xs transition-colors bg-[#F1F7F7] focus:bg-white text-[#2C3636] placeholder:text-[#5D6B6B]/60 disabled:bg-[#DDD3D3]/30 disabled:text-[#5D6B6B]/60 disabled:cursor-not-allowed ${
              leftIcon ? 'pl-9' : 'pl-3.5'
            } ${rightIcon ? 'pr-9' : 'pr-3.5'} py-2.5 ${
              error
                ? 'border-[#F7CBCA] focus:border-[#C84B31] focus:ring-1 focus:ring-[#C84B31]'
                : 'border-[#D5E5E5] hover:border-[#B0D7D8] focus:border-[#5D6B6B] focus:ring-1 focus:ring-[#5D6B6B]'
            } focus:outline-hidden ${className}`}
            {...props}
          />

          {rightIcon && (
            <div className="absolute inset-y-0 right-0 pr-3 flex items-center pointer-events-none text-[#5D6B6B]">
              {rightIcon}
            </div>
          )}
        </div>

        {error && (
          <p className="text-[11px] font-medium text-[#C84B31] flex items-center gap-1">
            <span>{error}</span>
          </p>
        )}

        {!error && helperText && (
          <p className="text-[11px] text-[#5D6B6B] leading-normal">{helperText}</p>
        )}
      </div>
    );
  }
);

Input.displayName = 'Input';
