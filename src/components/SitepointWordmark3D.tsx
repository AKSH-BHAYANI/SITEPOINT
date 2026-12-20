import React from 'react';
import { motion, useReducedMotion } from 'motion/react';

export interface SitepointWordmark3DProps {
  size?: 'sm' | 'md' | 'lg';
  tone?: 'dark' | 'auto';
  className?: string;
}

const LETTERS = ['S', 'I', 'T', 'E', 'P', 'O', 'I', 'N', 'T'] as const;

export const SitepointWordmark3D: React.FC<SitepointWordmark3DProps> = ({
  size = 'md',
  tone = 'dark',
  className = '',
}) => {
  const prefersReducedMotion = useReducedMotion();

  const textSizeClass =
    size === 'lg'
      ? 'text-[22px] sm:text-[26px] tracking-[0.06em]'
      : size === 'sm'
      ? 'text-[14px] tracking-[0.05em]'
      : 'text-[17px] tracking-[0.055em]';

  const depthShadow =
    size === 'lg'
      ? '0 1px 0 #7C2D12, 0 2px 0 #9A3412, 0 3px 0 #C2410C, 0 4px 0 #431407, 0 8px 18px rgba(249,115,22,0.28)'
      : '0 1px 0 #9A3412, 0 2px 0 #431407, 0 4px 10px rgba(249,115,22,0.24)';

  const primaryDepthShadow =
    tone === 'auto'
      ? undefined
      : size === 'lg'
      ? '0 1px 0 #52525B, 0 2px 0 #3F3F46, 0 3px 0 #27272A, 0 4px 0 #18181B, 0 8px 16px rgba(0,0,0,0.65)'
      : '0 1px 0 #3F3F46, 0 2px 0 #27272A, 0 4px 8px rgba(0,0,0,0.6)';

  return (
    <span
      className={`group/wm inline-flex items-baseline select-none font-extrabold leading-none ${textSizeClass} ${className}`}
      style={{ perspective: '420px' }}
      aria-label="SITEPOINT"
    >
      <span
        className="inline-flex items-baseline transition-transform duration-300 ease-out group-hover/wm:[transform:rotateX(10deg)_translateY(-0.5px)]"
        style={{ transformStyle: 'preserve-3d' }}
      >
        {LETTERS.map((char, idx) => {
          const isHangingI = idx === 1;
          const isHangingT = idx === 8;
          const isAccentLetter = idx >= 4;

          if (isHangingI) {
            return (
              <motion.span
                key={`sp-${idx}`}
                className="relative inline-flex flex-col items-center origin-top mx-[0.02em]"
                animate={
                  prefersReducedMotion
                    ? undefined
                    : { rotate: [-4.5, 3.8, -4.5] }
                }
                transition={
                  prefersReducedMotion
                    ? undefined
                    : {
                        duration: 3.8,
                        repeat: Infinity,
                        ease: 'easeInOut',
                      }
                }
                whileHover={
                  prefersReducedMotion ? undefined : { rotate: 11, transition: { duration: 0.2 } }
                }
                style={{
                  transformOrigin: '50% -11px',
                  transformStyle: 'preserve-3d',
                }}
              >
                {/* Thin overhead crane rigging cable */}
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute left-1/2 -translate-x-1/2 -top-[12px] w-[1.5px] h-[12px] bg-gradient-to-b from-[#71717A]/30 via-[#FB923C]/90 to-[#F97316]"
                />
                {/* Tiny rigging shackle / hook */}
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute left-1/2 -translate-x-1/2 -top-[2px] w-[5px] h-[3.5px] rounded-[1px] bg-[#F97316] shadow-[0_0_6px_rgba(249,115,22,0.85)]"
                />
                <span
                  className="relative inline-block translate-y-[2.5px] text-[#F97316] dark:text-[#FB923C] transition-colors duration-200 group-hover/wm:text-[#FDBA74]"
                  style={{ textShadow: depthShadow }}
                >
                  {char}
                </span>
              </motion.span>
            );
          }

          if (isHangingT) {
            return (
              <motion.span
                key={`sp-${idx}`}
                className="relative inline-flex flex-col items-center origin-top ml-[0.03em]"
                animate={
                  prefersReducedMotion
                    ? undefined
                    : { rotate: [7, -6.5, 7], y: [3, 1.5, 3] }
                }
                transition={
                  prefersReducedMotion
                    ? undefined
                    : {
                        duration: 4.4,
                        repeat: Infinity,
                        ease: 'easeInOut',
                      }
                }
                whileHover={
                  prefersReducedMotion ? undefined : { rotate: -14, y: 4, transition: { duration: 0.2 } }
                }
                style={{
                  transformOrigin: '50% -13px',
                  transformStyle: 'preserve-3d',
                }}
              >
                {/* Thin steel hoist cable */}
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute left-1/2 -translate-x-1/2 -top-[14px] w-[1.5px] h-[14px] bg-gradient-to-b from-[#71717A]/20 via-[#A1A1AA]/85 to-[#F97316]"
                />
                {/* Orange crane hook block */}
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute left-1/2 -translate-x-1/2 -top-[2.5px] w-[6px] h-[4px] rounded-[1px] bg-[#F97316] shadow-[0_0_8px_rgba(249,115,22,0.9)]"
                />
                <span
                  className="relative inline-block text-[#F97316] transition-colors duration-200 group-hover/wm:text-[#FDBA74]"
                  style={{ textShadow: depthShadow }}
                >
                  {char}
                </span>
              </motion.span>
            );
          }

          const primaryColorClass =
            tone === 'auto'
              ? 'text-[#18181B] dark:text-[#F4F4F5] group-hover/wm:text-[#09090B] dark:group-hover/wm:text-white'
              : 'text-[#F4F4F5] group-hover/wm:text-white';

          return (
            <span
              key={`sp-${idx}`}
              className={`inline-block transition-all duration-200 ${
                isAccentLetter
                  ? 'text-[#EA580C] dark:text-[#FB923C] group-hover/wm:text-[#F97316] dark:group-hover/wm:text-[#FDBA74]'
                  : primaryColorClass
              }`}
              style={{
                textShadow: isAccentLetter ? depthShadow : primaryDepthShadow,
                transform: 'translateZ(2px)',
              }}
            >
              {char}
            </span>
          );
        })}
      </span>
    </span>
  );
};
