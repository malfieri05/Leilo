export function ChartCrosshair({
  x,
  top,
  bottom,
  markerY,
  secondaryMarkerY,
  color = "#2fa9e6",
  secondaryColor,
}: {
  x: number | null;
  top: number;
  bottom: number;
  markerY?: number | null;
  /** Prior-year (or second series) point on the same x. */
  secondaryMarkerY?: number | null;
  color?: string;
  /** Prior-year marker color. Falls back to `color`. */
  secondaryColor?: string;
}) {
  if (x == null) return null;
  return (
    <g pointerEvents="none" aria-hidden>
      <line
        x1={x}
        x2={x}
        y1={top}
        y2={bottom}
        stroke={color}
        strokeWidth={1.25}
        strokeDasharray="3 4"
        opacity={0.7}
        vectorEffect="non-scaling-stroke"
      />
      {secondaryMarkerY != null ? (
        <circle
          cx={x}
          cy={secondaryMarkerY}
          r={4}
          fill="var(--surface)"
          stroke={secondaryColor ?? color}
          strokeWidth={2}
          opacity={0.95}
        />
      ) : null}
      {markerY != null ? (
        <circle cx={x} cy={markerY} r={4} fill={color} stroke="var(--surface)" strokeWidth={2} />
      ) : null}
    </g>
  );
}