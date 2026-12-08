interface StrawHatIndicatorProps {
  x: number;
  y: number;
  visible: boolean;
}

/**
 * Compute coordinates relative to the menu stack container so the straw hat
 * perches cleanly on the upper-left corner of the active option without clipping.
 */
export function computeStrawHatOffset(
  stackRect: Pick<DOMRect, 'left' | 'top'>,
  targetRect: Pick<DOMRect, 'left' | 'top' | 'width'>
): { x: number; y: number; visible: boolean } {
  if (targetRect.width <= 0) {
    return { x: 0, y: 0, visible: false };
  }
  return {
    x: Math.round(targetRect.left - stackRect.left - 11),
    y: Math.round(targetRect.top - stackRect.top - 17),
    visible: true,
  };
}

export function StrawHatIndicator({ x, y, visible }: StrawHatIndicatorProps) {
  return (
    <div
      aria-hidden="true"
      data-testid="straw-hat-indicator"
      style={{
        transform: `translate3d(${x}px, ${y}px, 0)`,
        opacity: visible ? 1 : 0,
      }}
      className="pointer-events-none select-none absolute top-0 left-0 z-20 transition-[transform,opacity] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none will-change-transform"
    >
      <svg
        viewBox="0 0 64 42"
        className="w-[46px] h-[30px] -rotate-12 drop-shadow-[0_4px_6px_rgba(2,8,16,0.78)]"
      >
        {/* Brim underside shadow */}
        <ellipse
          cx="32"
          cy="29.5"
          rx="28.5"
          ry="8"
          fill="#92400e"
          stroke="#451a03"
          strokeWidth="2.2"
        />
        {/* Wide woven straw brim */}
        <ellipse
          cx="32"
          cy="27.5"
          rx="28.5"
          ry="7.5"
          fill="#facc15"
          stroke="#451a03"
          strokeWidth="2.2"
        />
        {/* Subtle inner brim weave highlight */}
        <ellipse
          cx="32"
          cy="27"
          rx="23.5"
          ry="4.8"
          fill="none"
          stroke="#fef08a"
          strokeWidth="1.2"
          opacity="0.85"
        />
        {/* Straw crown dome */}
        <path
          d="M17 25.5 C17 12.5, 23 6.5, 32 6.5 C41 6.5, 47 12.5, 47 25.5 Z"
          fill="#fde047"
          stroke="#451a03"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
        {/* Top crown highlight */}
        <path
          d="M22.5 15 C25 10.2, 31 9, 36.5 10.5"
          fill="none"
          stroke="#fef9c3"
          strokeWidth="2"
          strokeLinecap="round"
          opacity="0.9"
        />
        {/* Signature red ribbon band */}
        <path
          d="M17.2 21.2 Q32 24.4 46.8 21.2 L47.1 25.8 Q32 29 16.9 25.8 Z"
          fill="#dc2626"
          stroke="#451a03"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        {/* Ribbon bottom fold accent */}
        <path
          d="M18.2 24.6 Q32 27.6 45.8 24.6"
          fill="none"
          stroke="#991b1b"
          strokeWidth="1.4"
          strokeLinecap="round"
        />
      </svg>
    </div>
  );
}
