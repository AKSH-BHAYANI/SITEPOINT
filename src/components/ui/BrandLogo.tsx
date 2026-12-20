import React from 'react';
import { SitepointWordmark3D } from '../SitepointWordmark3D.tsx';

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
  alt = 'SITEPOINT',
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
        src="/assets/logos/sitepoint-circular.png?v=2"
        alt={alt}
        className={`object-contain rounded-full select-none shrink-0 ${sizeClasses} ${className}`}
        loading="eager"
      />
    );
  }

  const wordmarkSize = size === 'lg' || size === 'xl' ? 'lg' : size === 'xs' || size === 'sm' ? 'sm' : 'md';

  if (variant === 'badge') {
    return (
      <div className={`inline-flex items-center gap-2.5 select-none ${className}`}>
        <img
          src="/assets/logos/sitepoint-circular.png?v=2"
          alt={alt}
          className="w-7 h-7 object-contain rounded-full shrink-0 shadow-2xs"
          loading="eager"
        />
        <SitepointWordmark3D size={wordmarkSize} tone="auto" />
      </div>
    );
  }

  return <SitepointWordmark3D size={wordmarkSize} tone="auto" className={className} />;
};
