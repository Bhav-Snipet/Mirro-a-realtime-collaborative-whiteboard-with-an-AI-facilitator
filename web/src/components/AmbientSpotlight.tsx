import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';

/**
 * Architect's Illuminated Drafting Table ambient background.
 * Subtle radial spotlight follows the mouse cursor, lighting up the dot-matrix grid beneath it.
 */
export function AmbientSpotlight({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ x: -500, y: -500 });

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const onMove = (e: MouseEvent) => {
      const rect = el.getBoundingClientRect();
      setPos({ x: e.clientX - rect.left, y: e.clientY - rect.top });
    };
    el.addEventListener('mousemove', onMove, { passive: true });
    return () => el.removeEventListener('mousemove', onMove);
  }, []);

  return (
    <div ref={containerRef} className={`relative overflow-hidden bg-[#070B14] ${className}`}>
      {/* Base faint drafting dots */}
      <div
        className="pointer-events-none absolute inset-0 opacity-40"
        style={{
          backgroundImage: 'radial-gradient(rgba(148, 163, 184, 0.28) 1px, transparent 1px)',
          backgroundSize: '26px 26px',
        }}
      />
      {/* Ambient nebula glows */}
      <div className="pointer-events-none absolute -top-32 -left-32 h-[420px] w-[420px] rounded-full bg-indigo-600/20 blur-[120px]" />
      <div className="pointer-events-none absolute -bottom-32 -right-32 h-[420px] w-[420px] rounded-full bg-cyan-500/15 blur-[120px]" />
      {/* Mouse-reactive spotlight illuminating dots */}
      <div
        className="pointer-events-none absolute inset-0 transition-opacity duration-300"
        style={{
          background: `radial-gradient(360px circle at ${pos.x}px ${pos.y}px, rgba(99, 102, 241, 0.20), transparent 68%)`,
        }}
      />
      <motion.div
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage: 'radial-gradient(rgba(167, 139, 250, 0.72) 1.2px, transparent 1.2px)',
          backgroundSize: '26px 26px',
          WebkitMaskImage: `radial-gradient(220px circle at ${pos.x}px ${pos.y}px, #000 0%, transparent 100%)`,
          maskImage: `radial-gradient(220px circle at ${pos.x}px ${pos.y}px, #000 0%, transparent 100%)`,
        }}
      />
      <div className="relative z-10">{children}</div>
    </div>
  );
}

