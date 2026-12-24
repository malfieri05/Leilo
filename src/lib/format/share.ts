/** "12.3%" from a fraction, "<0.1%" for a sliver, or a dash when there is no share. */
export function formatShare(value: number | null | undefined) {
  if (value == null || !Number.isFinite(value)) return "—";
  const percent = value * 100;
  if (percent > 0 && percent < 0.1) return "<0.1%";
  return `${percent.toFixed(1)}%`;
}
