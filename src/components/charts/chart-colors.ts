import type { FlowStep } from "@/lib/charts/model";

/** Waterfall colors. New, reactivated and lost stay apart for color-blind readers in light and dark mode. */
export const FLOW_COLORS: Record<FlowStep, string> = {
  start: "#7d8ba3",
  end: "#7d8ba3",
  added: "#2a93d5",
  back: "#7f9c2f",
  lost: "#d1476a",
};

/** One-hue ramp, low to high. Defined per theme in globals.css. */
export const SEQUENCE = Array.from({ length: 8 }, (_, index) => `var(--seq-${index + 1})`);

/** The first `count` steps, so a short scale never reaches the near-black end. */
export function sequence(count: number) {
  return count <= 1 ? [SEQUENCE[2]] : SEQUENCE.slice(0, count);
}
