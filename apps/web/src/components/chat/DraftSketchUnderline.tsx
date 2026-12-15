// The second stroke keeps the first one's hue but is lighter and calmer (OKLCH relative color).
// `group/underline` hover and popup-open states come from the trigger that wraps this.
export function DraftSketchUnderline({
  className,
  color,
}: {
  className?: string;
  color?: string | null;
}) {
  return (
    <svg
      aria-hidden
      fill="none"
      viewBox="0 0 200 20"
      preserveAspectRatio="none"
      style={color ? { color } : undefined}
      className={`pointer-events-none absolute -left-[3%] top-[calc(100%-0.24em)] h-[0.5em] w-[106%] overflow-visible stroke-current ${className ?? ""}`}
    >
      <g strokeLinecap="round">
        <path
          d="M1 7 C 40 5, 90 9, 130 7 S 185 6, 199 6.5"
          strokeWidth={2.2}
          vectorEffect="non-scaling-stroke"
          className="transition-[stroke-width] duration-150 group-hover/underline:[stroke-width:3px] group-data-popup-open/underline:[stroke-width:3px]"
        />
        <path
          d="M6 15 C 50 13, 100 17, 150 14 S 190 14, 196 14"
          strokeWidth={1.4}
          vectorEffect="non-scaling-stroke"
          style={{ stroke: "oklch(from currentColor calc(l + 0.14) calc(c * 0.65) h)" }}
          className="transition-transform duration-150 group-hover/underline:translate-y-[1.5px] group-data-popup-open/underline:translate-y-[1.5px]"
        />
      </g>
    </svg>
  );
}
