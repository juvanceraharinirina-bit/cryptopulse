import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';

export const EASE_SETTLE: [number, number, number, number] = [0.16, 1, 0.3, 1];

interface ClickRipple {
  id: number;
  x: number;
  y: number;
}

/**
 * Global GPU-composited tactile click pulse rendered on pointerdown.
 * Respects prefers-reduced-motion automatically.
 */
export const ClickFeedbackOverlay: React.FC = () => {
  const prefersReduced = useReducedMotion();
  const [ripples, setRipples] = useState<ClickRipple[]>([]);
  const nextId = useRef(1);

  useEffect(() => {
    if (prefersReduced) return;

    function handlePointerDown(e: PointerEvent): void {
      if (e.button !== 0) return;
      const id = nextId.current++;
      setRipples((prev) => [...prev.slice(-4), { id, x: e.clientX, y: e.clientY }]);
      window.setTimeout(() => {
        setRipples((prev) => prev.filter((r) => r.id !== id));
      }, 360);
    }

    window.addEventListener('pointerdown', handlePointerDown, { passive: true });
    return () => window.removeEventListener('pointerdown', handlePointerDown);
  }, [prefersReduced]);

  if (prefersReduced) return null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[9999] overflow-hidden"
    >
      <AnimatePresence>
        {ripples.map((r) => (
          <motion.span
            key={r.id}
            initial={{ opacity: 0.55, scale: 0.2 }}
            animate={{ opacity: 0, scale: 1.5 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.32, ease: EASE_SETTLE }}
            style={{
              left: r.x - 14,
              top: r.y - 14,
            }}
            className="absolute w-7 h-7 rounded-full border border-blue-500/60 bg-blue-500/10 dark:border-blue-400/60 dark:bg-blue-400/10"
          />
        ))}
      </AnimatePresence>
    </div>
  );
};

interface AnimatedThreeDotsProps {
  variant?: 'wave' | 'morph';
  size?: 'sm' | 'md';
  open?: boolean;
  hovered?: boolean;
  className?: string;
  dotClassName?: string;
}

/**
 * Pro animated three-dot indicator / interactive trigger.
 * - "wave": Staggered wave pulse for real loading, fetching, or live sync states.
 * - "morph": Interactive three dots that spread/rotate smoothly on hover & active open state.
 */
export const AnimatedThreeDots: React.FC<AnimatedThreeDotsProps> = ({
  variant = 'wave',
  size = 'sm',
  open = false,
  hovered = false,
  className = '',
  dotClassName = '',
}) => {
  const prefersReduced = useReducedMotion();
  const dotSize = size === 'sm' ? 'w-1 h-1' : 'w-1.5 h-1.5';
  const defaultColor = 'bg-current';

  if (variant === 'morph') {
    return (
      <motion.span
        aria-hidden="true"
        animate={{ rotate: open ? 90 : 0 }}
        transition={{ duration: 0.2, ease: EASE_SETTLE }}
        className={`inline-flex items-center justify-center gap-[3px] ${className}`}
      >
        {[0, 1, 2].map((idx) => (
          <motion.span
            key={idx}
            animate={
              prefersReduced
                ? undefined
                : open
                  ? {
                      scale: idx === 1 ? 1.25 : 0.9,
                      opacity: 1,
                    }
                  : hovered
                    ? {
                        y: [0, -2.5, 0],
                        scale: [1, 1.2, 1],
                      }
                    : { y: 0, scale: 1 }
            }
            transition={{
              duration: 0.32,
              delay: hovered && !open ? idx * 0.055 : 0,
              ease: EASE_SETTLE,
            }}
            className={`${dotSize} rounded-full ${dotClassName || defaultColor}`}
          />
        ))}
      </motion.span>
    );
  }

  return (
    <span
      aria-hidden="true"
      className={`inline-flex items-center justify-center gap-[3px] ${className}`}
    >
      {[0, 1, 2].map((idx) => (
        <motion.span
          key={idx}
          animate={
            prefersReduced
              ? { opacity: 0.7 }
              : {
                  y: [0, -3.5, 0],
                  opacity: [0.35, 1, 0.35],
                  scale: [0.85, 1.18, 0.85],
                }
          }
          transition={{
            duration: 0.9,
            repeat: Infinity,
            delay: idx * 0.14,
            ease: 'easeInOut',
          }}
          className={`${dotSize} rounded-full ${dotClassName || defaultColor}`}
        />
      ))}
    </span>
  );
};

export interface ThreeDotMenuItem {
  label: string;
  icon?: React.ReactNode;
  onClick: () => void;
  tone?: 'default' | 'accent' | 'danger';
}

interface ThreeDotActionMenuProps {
  items: ThreeDotMenuItem[];
  ariaLabel?: string;
  align?: 'left' | 'right';
  size?: 'sm' | 'md';
  buttonClassName?: string;
}

/**
 * Interactive animated three-dot ("•••") dropdown menu trigger.
 */
export const ThreeDotActionMenu: React.FC<ThreeDotActionMenuProps> = ({
  items,
  ariaLabel = 'More actions',
  align = 'right',
  size = 'sm',
  buttonClassName = '',
}) => {
  const [open, setOpen] = useState(false);
  const [hovered, setHovered] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function handleOutside(e: MouseEvent): void {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function handleEsc(e: KeyboardEvent): void {
      if (e.key === 'Escape') setOpen(false);
    }
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative inline-flex">
      <motion.button
        type="button"
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-haspopup="menu"
        whileTap={{ scale: 0.92 }}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        className={
          buttonClassName ||
          `inline-flex items-center justify-center rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60 ${
            size === 'sm' ? 'w-7 h-7' : 'w-10 h-10 rounded-xl'
          } ${
            open
              ? 'bg-blue-500/15 text-blue-600 dark:text-blue-400'
              : 'text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#151B27]'
          }`
        }
      >
        <AnimatedThreeDots variant="morph" size={size} open={open} hovered={hovered} />
      </motion.button>

      <AnimatePresence>
        {open && (
          <motion.div
            role="menu"
            initial={{ opacity: 0, y: 6, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 4, scale: 0.97 }}
            transition={{ duration: 0.16, ease: EASE_SETTLE }}
            className={`absolute top-full mt-1.5 w-48 rounded-xl bg-white dark:bg-[#151B27] border border-slate-200 dark:border-slate-800 shadow-2xl p-1.5 z-50 ${
              align === 'right' ? 'right-0 origin-top-right' : 'left-0 origin-top-left'
            }`}
          >
            {items.map((item, idx) => (
              <motion.button
                key={item.label}
                type="button"
                role="menuitem"
                initial={{ opacity: 0, x: -4 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.14, delay: idx * 0.03, ease: EASE_SETTLE }}
                whileTap={{ scale: 0.98 }}
                onClick={(e) => {
                  e.stopPropagation();
                  setOpen(false);
                  item.onClick();
                }}
                className={`w-full px-2.5 py-2 text-xs text-left rounded-lg flex items-center gap-2 transition-colors ${
                  item.tone === 'danger'
                    ? 'text-rose-500 hover:bg-rose-500/10'
                    : item.tone === 'accent'
                      ? 'text-blue-600 dark:text-blue-400 hover:bg-blue-500/10 font-medium'
                      : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                }`}
              >
                {item.icon && <span className="shrink-0">{item.icon}</span>}
                <span className="truncate">{item.label}</span>
              </motion.button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

interface MotionSectionProps {
  delay?: number;
  className?: string;
  children: React.ReactNode;
}

/**
 * Standardized smooth entrance wrapper for internal dashboard panels & sections.
 */
export const MotionSection: React.FC<MotionSectionProps> = ({
  delay = 0,
  className = '',
  children,
}) => {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, delay, ease: EASE_SETTLE }}
      className={className}
    >
      {children}
    </motion.div>
  );
};
