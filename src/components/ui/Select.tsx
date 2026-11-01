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

          <select
            ref={ref}
            id={selectId}
            disabled={disabled}
            required={required}
            style={{
              appearance: 'none',
              WebkitAppearance: 'none',
              MozAppearance: 'none',
            }}
            className={`block w-full appearance-none rounded-xl border text-xs transition-colors bg-[#F1F7F7] focus:bg-white text-[#2C3636] disabled:bg-[#DDD3D3]/30 disabled:text-[#5D6B6B]/60 disabled:cursor-not-allowed ${
              leftIcon ? 'pl-9' : 'pl-3.5'
            } pr-9 py-2.5 ${
              error
                ? 'border-[#F7CBCA] focus:border-[#C84B31] focus:ring-1 focus:ring-[#C84B31]'
                : 'border-[#D5E5E5] hover:border-[#B0D7D8] focus:border-[#5D6B6B] focus:ring-1 focus:ring-[#5D6B6B]'
            } focus:outline-hidden ${className}`}
            {...props}
          >
            {options
              ? options.map((opt) => (
                  <option key={opt.value} value={opt.value} disabled={opt.disabled} className="bg-white text-[#2C3636]">
                    {opt.label}
                  </option>
                ))
              : children}
          </select>

          <div className="absolute inset-y-0 right-0 pr-3 flex items-center pointer-events-none text-[#5D6B6B]">
            <ChevronDown className="w-4 h-4" />
          </div>
        </div>

        {error ? (
          <p className="text-[11px] text-[#C84B31] font-medium">{error}</p>
        ) : helperText ? (
          <p className="text-[11px] text-[#5D6B6B] leading-normal">{helperText}</p>
        ) : null}
      </div>
    );
  }
);

Select.displayName = 'Select';
