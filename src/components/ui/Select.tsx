import React from 'react';
import { ChevronDown } from 'lucide-react';

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  helperText?: string;
  error?: string;
  leftIcon?: React.ReactNode;
  options?: SelectOption[];
}

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  (
    {
      label,
      helperText,
      error,
      leftIcon,
      options,
      children,
      id,
      className = '',
      disabled = false,
      required = false,
      ...props
    },
    ref
  ) => {
    const selectId = id || (label ? label.toLowerCase().replace(/\s+/g, '-') : undefined);

    return (
      <div className="w-full space-y-1.5">
        {label && (
          <label
            htmlFor={selectId}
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

          <select
            ref={ref}
            id={selectId}
            disabled={disabled}
            required={required}
            className={`block w-full appearance-none rounded-lg border text-xs transition-colors bg-[#141C15] text-[#F5F2EB] disabled:bg-[#1F2A1F]/50 disabled:text-[#8CA98C]/60 disabled:cursor-not-allowed ${
              leftIcon ? 'pl-9' : 'pl-3'
            } pr-9 py-2 ${
              error
                ? 'border-[#991B1B] focus:border-[#EF4444] focus:ring-1 focus:ring-[#EF4444]'
                : 'border-[#8CA98C]/30 hover:border-[#8CA98C]/60 focus:border-[#B08D57] focus:ring-1 focus:ring-[#B08D57]'
            } focus:outline-hidden ${className}`}
            {...props}
          >
            {options
              ? options.map((opt) => (
                  <option key={opt.value} value={opt.value} disabled={opt.disabled} className="bg-[#1F2A1F] text-[#F5F2EB]">
                    {opt.label}
                  </option>
                ))
              : children}
          </select>

          <div className="absolute inset-y-0 right-0 pr-3 flex items-center pointer-events-none text-[#8CA98C]">
            <ChevronDown className="w-4 h-4" />
          </div>
        </div>

        {error ? (
          <p className="text-[11px] text-[#FCA5A5] font-medium">{error}</p>
        ) : helperText ? (
          <p className="text-[11px] text-[#8CA98C] leading-normal">{helperText}</p>
        ) : null}
      </div>
    );
  }
);

Select.displayName = 'Select';
