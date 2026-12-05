export function ChartCrosshair({
  x,
  top,
  bottom,
  markerY,
  color = "#57c3ee",
}: {
  x: number | null;
  top: number;
  bottom: number;
  markerY?: number | null;
  color?: string;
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
      {markerY != null ? (
        <circle cx={x} cy={markerY} r={4} fill={color} stroke="var(--paper)" strokeWidth={1.5} />
      ) : null}
    </g>
  );
}