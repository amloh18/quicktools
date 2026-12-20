import React from 'react';

export type MascotState = 'idle' | 'downloading' | 'thinking' | 'writing' | 'error';

interface MascotIconProps {
  state: MascotState;
  progress?: number;
  size?: number;
  className?: string;
}

/**
 * Animated Pip MascotIcon matching the QuickDoc sidebar Pip character and animations.
 */
export function MascotIcon({ state, progress = 0, size = 38, className = '' }: MascotIconProps) {
  const clamped = Math.max(0, Math.min(100, progress));
  const bgStyle: React.CSSProperties =
    state === 'downloading'
      ? {
          width: size,
          height: size,
          background: `conic-gradient(var(--ax-accent) ${clamped}%, var(--ax-surface-3) 0)`,
        }
      : { width: size, height: size };

  const stateClass =
    state === 'thinking'
      ? 'animate-pulse bg-[var(--ax-warn-soft)] border-[var(--ax-warn-line)]'
      : state === 'writing'
        ? 'bg-[var(--ax-accent-soft)] border-[var(--ax-accent-line)]'
        : state === 'error'
          ? 'bg-[var(--ax-bad-soft)] border-[var(--ax-bad-line)]'
          : 'bg-[var(--ax-surface)] border-[var(--ax-line-strong)]';

  return (
    <span
      role="img"
      aria-label={`Pip AI mascot (${state})`}
      data-state={state}
      style={bgStyle}
      className={`pet relative inline-grid place-items-center rounded-full border shrink-0 transition-transform ${state === 'writing' ? 'is-happy' : ''} ${stateClass} ${className}`}
    >
      {state === 'downloading' && (
        <span className="absolute inset-[3.5px] rounded-full bg-[var(--ax-surface)]" aria-hidden="true" />
      )}
      <svg
        viewBox="0 0 64 64"
        fill="none"
        width={Math.round(size * 0.72)}
        height={Math.round(size * 0.72)}
        aria-hidden="true"
        className="pet-svg relative z-10 overflow-visible"
      >
        <g className="pet-body">
          <path className="pet-antenna" d="M32 10V4.5" />
          <circle className="pet-bulb" cx="32" cy="3.6" r="2.6" />
          <path
            className="pet-shell"
            d="M32 8c11.6 0 19.5 7.2 19.5 18v12.5c0 7.6-5.6 12.5-13 12.5H25.5c-7.4 0-13-4.9-13-12.5V26C12.5 15.2 20.4 8 32 8Z"
          />
          <path
            className="pet-belly"
            d="M22 42.5c0-4.4 4.5-7.5 10-7.5s10 3.1 10 7.5c0 4-3.4 6.5-9.6 6.5S22 47.4 22 42.5Z"
          />
          <g className="pet-eyes">
            <ellipse className="pet-eye pet-eye-l" cx="25.4" cy="27.5" rx="2.5" ry="3" />
            <ellipse className="pet-eye pet-eye-r" cx="38.6" cy="27.5" rx="2.5" ry="3" />
            <circle className="pet-glint pet-glint-l" cx="26.4" cy="26.4" r=".8" />
            <circle className="pet-glint pet-glint-r" cx="39.6" cy="26.4" r=".8" />
          </g>
          <path className="pet-mouth" d="M27.5 34.5c1.6 1.8 7.4 1.8 9 0" />
          <ellipse className="pet-cheek pet-cheek-l" cx="20.5" cy="33" rx="2.6" ry="1.5" />
          <ellipse className="pet-cheek pet-cheek-r" cx="43.5" cy="33" rx="2.6" ry="1.5" />
          <path className="pet-foot" d="M24 51v3.5M40 51v3.5" />
        </g>
      </svg>
    </span>
  );
}

export default MascotIcon;
