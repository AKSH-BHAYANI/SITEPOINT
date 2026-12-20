import React, { useRef, useState } from 'react';
import {
  motion,
  useMotionValue,
  useSpring,
  useTransform,
  useMotionTemplate,
  useReducedMotion,
} from 'motion/react';

/**
 * Classy, single-layer specular typography hover for the hero headline.
 * Casts a smooth, spring-interpolated warm sunlight gleam directly through the
 * real letterforms via background-clip: text—no underlines, no duplicate
 * text layers, no boxes, and zero layout shift.
 */
export const HeroHeadlineSpotlight: React.FC = () => {
  const line1Ref = useRef<HTMLSpanElement>(null);
  const line2Ref = useRef<HTMLSpanElement>(null);
  const prefersReducedMotion = useReducedMotion();
  const [isHovered, setIsHovered] = useState(false);

  const l1x = useMotionValue(160);
  const l1y = useMotionValue(36);
  const l2x = useMotionValue(160);
  const l2y = useMotionValue(36);

  const sL1x = useSpring(l1x, { stiffness: 190, damping: 28, mass: 0.38 });
  const sL1y = useSpring(l1y, { stiffness: 190, damping: 28, mass: 0.38 });
  const sL2x = useSpring(l2x, { stiffness: 190, damping: 28, mass: 0.38 });
  const sL2y = useSpring(l2y, { stiffness: 190, damping: 28, mass: 0.38 });

  const sheen = useMotionValue(0);
  const smoothSheen = useSpring(sheen, { stiffness: 150, damping: 26 });
  const sheenMid = useTransform(smoothSheen, (v) => v * 0.55);
  const sheenAmberMid = useTransform(smoothSheen, (v) => v * 0.72);

  const line1Background = useMotionTemplate`radial-gradient(200px circle at ${sL1x}px ${sL1y}px, rgba(254, 215, 170, ${smoothSheen}) 0%, rgba(251, 146, 60, ${sheenMid}) 30%, rgba(255, 255, 255, 0) 68%), linear-gradient(180deg, #FFFFFF 0%, #E4E4E7 100%)`;

  const line2Background = useMotionTemplate`radial-gradient(210px circle at ${sL2x}px ${sL2y}px, rgba(255, 247, 237, ${smoothSheen}) 0%, rgba(253, 186, 116, ${sheenAmberMid}) 30%, rgba(249, 115, 22, 0) 66%), linear-gradient(110deg, #FDBA74 0%, #F97316 50%, #EA580C 100%)`;

  const updatePointer = (e: React.MouseEvent<HTMLHeadingElement>, instant = false) => {
    if (line1Ref.current) {
      const r1 = line1Ref.current.getBoundingClientRect();
      const x = e.clientX - r1.left;
      const y = e.clientY - r1.top;
      if (instant) {
        l1x.jump(x);
        l1y.jump(y);
      } else {
        l1x.set(x);
        l1y.set(y);
      }
    }
    if (line2Ref.current) {
      const r2 = line2Ref.current.getBoundingClientRect();
      const x = e.clientX - r2.left;
      const y = e.clientY - r2.top;
      if (instant) {
        l2x.jump(x);
        l2y.jump(y);
      } else {
        l2x.set(x);
        l2y.set(y);
      }
    }
  };

  const handleMouseEnter = (e: React.MouseEvent<HTMLHeadingElement>) => {
    if (prefersReducedMotion) return;
    updatePointer(e, true);
    sheen.set(1);
    setIsHovered(true);
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLHeadingElement>) => {
    if (prefersReducedMotion) return;
    updatePointer(e, false);
  };

  const handleMouseLeave = () => {
    sheen.set(0);
    setIsHovered(false);
  };

  if (prefersReducedMotion) {
    return (
      <motion.h1
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, delay: 0.06, ease: [0.16, 1, 0.3, 1] }}
        className="text-[clamp(2.75rem,5.4vw,4.6rem)] font-semibold tracking-[-0.04em] leading-[1.04] text-white drop-shadow-[0_12px_36px_rgba(0,0,0,0.85)]"
      >
        <span>Run Every Site.</span>
        <br />
        <span className="bg-gradient-to-r from-[#FDBA74] via-[#F97316] to-[#EA580C] bg-clip-text text-transparent">
          Zero Guesswork.
        </span>
      </motion.h1>
    );
  }

  return (
    <motion.h1
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, delay: 0.06, ease: [0.16, 1, 0.3, 1] }}
      onMouseMove={handleMouseMove}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      className="relative select-text cursor-default text-[clamp(2.75rem,5.4vw,4.6rem)] font-semibold tracking-[-0.04em] leading-[1.04] transition-[filter] duration-500 ease-out"
      style={{
        filter: isHovered
          ? 'drop-shadow(0 12px 32px rgba(0, 0, 0, 0.85)) drop-shadow(0 0 22px rgba(249, 115, 22, 0.16))'
          : 'drop-shadow(0 12px 36px rgba(0, 0, 0, 0.85))',
      }}
    >
      <motion.span
        ref={line1Ref}
        className="inline-block bg-clip-text text-transparent pb-1 -mb-1"
        style={{
          backgroundImage: line1Background,
          WebkitBackgroundClip: 'text',
        }}
      >
        Run Every Site.
      </motion.span>
      <br />
      <motion.span
        ref={line2Ref}
        className="inline-block mt-0.5 bg-clip-text text-transparent pb-1 -mb-1"
        style={{
          backgroundImage: line2Background,
          WebkitBackgroundClip: 'text',
        }}
      >
        Zero Guesswork.
      </motion.span>
    </motion.h1>
  );
};
