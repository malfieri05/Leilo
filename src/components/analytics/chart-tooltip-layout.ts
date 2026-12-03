export type TooltipPlacement = "above" | "below";

/**
 * Places the tooltip relative to a data-point anchor (not the cursor).
 * Prefers above the point, centered; flips below and clamps to the viewport.
 */
export function resolveTooltipPosition(input: {
  anchorX: number;
  anchorY: number;
  tooltipWidth: number;
  tooltipHeight: number;
  padding?: number;
  gap?: number;
  viewportWidth?: number;
  viewportHeight?: number;
}): { left: number; top: number; placement: TooltipPlacement } {
  const padding = input.padding ?? 12;
  const gap = input.gap ?? 12;
  const vw = input.viewportWidth ?? (typeof window !== "undefined" ? window.innerWidth : 1280);
  const vh = input.viewportHeight ?? (typeof window !== "undefined" ? window.innerHeight : 800);
  const width = Math.min(input.tooltipWidth, vw - padding * 2);
  const height = Math.min(input.tooltipHeight, vh - padding * 2);

  let placement: TooltipPlacement = "above";
  let top = input.anchorY - height - gap;
  if (top < padding) {
    placement = "below";
    top = input.anchorY + gap;
  }

  let left = input.anchorX - width / 2;
  left = Math.min(Math.max(padding, left), vw - width - padding);
  top = Math.min(Math.max(padding, top), vh - height - padding);

  return { left, top, placement };
}