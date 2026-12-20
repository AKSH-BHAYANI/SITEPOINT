import React, { useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';

/**
 * Interactive construction-beacon spotlight headline.
 * Tracks pointer position to cast a warm amber sheen across the letterforms
 * with crisp baseline rules on hover—zero extra boxes or layout shift.
 */
export const HeroHeadlineSpotlight: React.FC = () => {
  const containerRef = useRef<HTMLDivElement>(null);
  const prefersReducedMotion = useReducedMotion();
  const [pointer, setPointer] = useState<{ x: number; y: number; active: boolean }>({
    x: 0,
    y: 0,
    active: false,
  });
  const [hoveredLine, setHoveredLine] = useState<1 | 2 | null>(null);

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (prefersReducedMotion || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    setPointer({
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
      active: true,
    });
  };

  const handleMouseLeave = () => {
    setPointer((prev) => ({ ...prev, active: false }));
    setHoveredLine(null);
  };

  const spotlightStyle: React.CSSProperties = {
    WebkitMaskImage: `radial-gradient(240px circle at ${pointer.x}px ${pointer.y}px, rgba(0,0,0,1) 0%, rgba(0,0,0,0.45) 42%, rgba(0,0,0,0) 75%)`,
    maskImage: `radial-gradient(240px circle at ${pointer.x}px ${pointer.y}px, rgba(0,0,0,1) 0%, rgba(0,0,0,0.45) 42%, rgba(0,0,0,0) 75%)`,
  };

  return (
    <motion.div
      ref={containerRef}
      initial={{ opacity: 0, y: 18 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, delay: 0.06, ease: [0.16, 1, 0.3, 1] }}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      className="relative select-text cursor-default"
    >
      {/* Subtle ambient glow following cursor behind the headline */}
      {!prefersReducedMotion && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -inset-6 rounded-3xl transition-opacity duration-300"
          style={{
            opacity: pointer.active ? 1 : 0,
            background: `radial-gradient(280px circle at ${pointer.x + 24}px ${pointer.y + 24}px, rgba(249,115,22,0.16), transparent 68%)`,
          }}
        />
      )}

      <h1
        className="relative text-[clamp(2.75rem,5.4vw,4.6rem)] font-semibold tracking-[-0.04em] leading-[1.03] text-white drop-shadow-[0_12px_40px_rgba(0,0,0,0.85)]"
      >
        {/* Line 1: Run Every Site. */}
        <span
          className="relative inline-block transition-transform duration-300 ease-out"
          style={{
            transform: !prefersReducedMotion && hoveredLine === 1 ? 'translateX(6px)' : 'translateX(0)',
          }}
          onMouseEnter={() => setHoveredLine(1)}
          onMouseLeave={() => setHoveredLine(null)}
        >
          <span>Run Every Site.</span>
          <span
            aria-hidden="true"
            className="pointer-events-none absolute left-0 right-0 -bottom-1 h-[2.5px] rounded-full bg-gradient-to-r from-[#EA580C] via-[#F97316] to-[#FDBA74] origin-left transition-transform duration-300 ease-out shadow-[0_0_12px_rgba(249,115,22,0.75)]"
            style={{
              transform: hoveredLine === 1 ? 'scaleX(1)' : 'scaleX(0)',
            }}
          />
        </span>

        <br />

        {/* Line 2: Zero Guesswork. */}
        <span
          className="relative inline-block mt-1 transition-transform duration-300 ease-out"
          style={{
            transform: !prefersReducedMotion && hoveredLine === 2 ? 'translateX(6px)' : 'translateX(0)',
          }}
          onMouseEnter={() => setHoveredLine(2)}
          onMouseLeave={() => setHoveredLine(null)}
        >
          <span className="bg-gradient-to-r from-[#FB923C] via-[#F97316] to-[#FDBA74] bg-clip-text text-transparent transition-all duration-300">
            Zero Guesswork.
          </span>
          <span
            aria-hidden="true"
            className="pointer-events-none absolute left-0 right-0 -bottom-1 h-[2.5px] rounded-full bg-gradient-to-r from-[#FDBA74] via-[#F97316] to-[#EA580C] origin-left transition-transform duration-300 ease-out shadow-[0_0_14px_rgba(249,115,22,0.8)]"
            style={{
              transform: hoveredLine === 2 ? 'scaleX(1)' : 'scaleX(0)',
            }}
          />
        </span>

        {/* Pointer-tracked molten amber sheen clipped across both lines */}
        {!prefersReducedMotion && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 text-[clamp(2.75rem,5.4vw,4.6rem)] font-semibold tracking-[-0.04em] leading-[1.03] transition-opacity duration-250"
            style={{
              opacity: pointer.active ? 0.92 : 0,
              ...spotlightStyle,
            }}
          >
            <span className="inline-block text-[#FDBA74]">Run Every Site.</span>
            <br />
            <span className="inline-block mt-1 text-[#FFF7ED]">Zero Guesswork.</span>
          </span>
        )}
      </h1>
    </motion.div>
  );
};
