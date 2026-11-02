import React from 'react';

export type BrandLogoVariant = 'horizontal' | 'circular' | 'badge';

export interface BrandLogoProps {
  variant?: BrandLogoVariant;
  className?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' | 'custom';
  alt?: string;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({
  variant = 'horizontal',
  className = '',
  size = 'md',
  alt = 'SITEPOINT 2.0',
}) => {
  if (variant === 'circular') {
    const sizeClasses = {
      xs: 'w-6 h-6',
      sm: 'w-8 h-8',
      md: 'w-10 h-10',
      lg: 'w-16 h-16',
      xl: 'w-24 h-24',
      custom: '',
    }[size];

    return (
      <img
        src="/assets/logos/sitepoint-circular.png"
        alt={alt}
        className={`object-contain rounded-full select-none shrink-0 ${sizeClasses} ${className}`}
        loading="eager"
      />
    );
  }

  if (variant === 'badge') {
    return (
      <div className={`inline-flex items-center space-x-2 select-none ${className}`}>
        <img
          src="/assets/logos/sitepoint-circular.png"
          alt={alt}
          className="w-7 h-7 object-contain rounded-full shrink-0 shadow-2xs"
          loading="eager"
        />
        <img
          src="/assets/logos/sitepoint-horizontal.png"
          alt={alt}
          className="h-6 w-auto max-w-[130px] object-contain shrink-0"
          loading="eager"
        />
      </div>
    );
  }

  // Default: 'horizontal' wordmark
  const sizeClasses = {
    xs: 'h-5 max-w-[100px]',
    sm: 'h-7 max-w-[130px]',
    md: 'h-8 max-w-[160px]',
    lg: 'h-10 max-w-[200px]',
    xl: 'h-14 max-w-[260px]',
    custom: '',
  }[size];

  return (
    <img
      src="/assets/logos/sitepoint-horizontal.png"
      alt={alt}
      className={`w-auto object-contain select-none shrink-0 ${sizeClasses} ${className}`}
      loading="eager"
    />
  );
};
