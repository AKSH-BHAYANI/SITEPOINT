import React, { useRef } from 'react';
import { motion, useScroll, useSpring, useTransform, useReducedMotion } from 'motion/react';

export type ScrollSlideDirection = 'left' | 'right' | 'up-left' | 'right-up' | 'scale';

export interface ScrollSectionStageProps {
  id: string;
  direction?: ScrollSlideDirection;
  className?: string;
  accentSweep?: boolean;
  children: React.ReactNode;
}

/**
 * Wraps a full landing-page section so the entire section smoothly slides
 * onto the viewport as you scroll or click a header nav link.
 * Keeps `id` and `scroll-mt-16` on the static outer `<section>` so anchor
 * navigation always lands accurately with zero horizontal overflow.
 */
export const ScrollSectionStage: React.FC<ScrollSectionStageProps> = ({
  id,
  direction = 'left',
  className = '',
  accentSweep = true,
  children,
}) => {
  const sectionRef = useRef<HTMLElement>(null);
  const prefersReducedMotion = useReducedMotion();

  const { scrollYProgress } = useScroll({
    target: sectionRef,
    offset: ['start 98%', 'start 42%'],
  });

  const smoothProgress = useSpring(scrollYProgress, {
    stiffness: 135,
    damping: 26,
    mass: 0.4,
    restDelta: 0.001,
  });

  const xFrom =
    direction === 'left'
      ? -96
      : direction === 'right'
      ? 96
      : direction === 'up-left'
      ? -60
      : direction === 'right-up'
      ? 80
      : 0;

  const yFrom =
    direction === 'up-left'
      ? 54
      : direction === 'right-up'
      ? 44
      : direction === 'scale'
      ? 46
      : 20;

  const rotateYFrom =
    direction === 'left'
      ? 3.4
      : direction === 'right'
      ? -3.4
      : direction === 'right-up'
      ? -2.4
      : 0;

  const rotateXFrom = direction === 'up-left' ? 3.2 : direction === 'scale' ? 2.6 : 0;
  const scaleFrom = direction === 'scale' ? 0.942 : 0.96;

  const x = useTransform(smoothProgress, [0, 1], [xFrom, 0]);
  const y = useTransform(smoothProgress, [0, 1], [yFrom, 0]);
  const rotateY = useTransform(smoothProgress, [0, 1], [rotateYFrom, 0]);
  const rotateX = useTransform(smoothProgress, [0, 1], [rotateXFrom, 0]);
  const scale = useTransform(smoothProgress, [0, 1], [scaleFrom, 1]);
  const opacity = useTransform(smoothProgress, [0, 0.22, 0.92, 1], [0.12, 0.65, 1, 1]);
  const sweepScaleX = useTransform(smoothProgress, [0, 1], [0, 1]);

  if (prefersReducedMotion) {
    return (
      <section ref={sectionRef} id={id} className={`relative scroll-mt-16 overflow-x-clip ${className}`}>
        {children}
      </section>
    );
  }

  return (
    <section
      ref={sectionRef}
      id={id}
      className={`relative scroll-mt-16 overflow-x-clip ${className}`}
      style={{ perspective: '1400px' }}
    >
      {/* Scroll-linked amber top architectural beam */}
      {accentSweep && (
        <motion.div
          aria-hidden="true"
          style={{
            scaleX: sweepScaleX,
            transformOrigin:
              direction === 'right' || direction === 'right-up' ? 'right center' : 'left center',
          }}
          className="pointer-events-none absolute inset-x-0 top-0 h-[2px] z-20 bg-gradient-to-r from-[#EA580C]/0 via-[#F97316] to-[#FDBA74]/85 shadow-[0_0_14px_rgba(249,115,22,0.55)]"
        />
      )}

      <motion.div
        style={{
          x,
          y,
          rotateY,
          rotateX,
          scale,
          opacity,
          transformStyle: 'preserve-3d',
          willChange: 'transform, opacity',
        }}
      >
        {children}
      </motion.div>
    </section>
  );
};
