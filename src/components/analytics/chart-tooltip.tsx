"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  resolveTooltipPosition,
  type TooltipAlign,
  type TooltipPlacement,
} from "@/components/analytics/chart-tooltip-layout";

const TOOLTIP_Z = 10050;

export type ChartTooltipSeriesRow = {
  id: string;
  label: string;
  value: string;
  color?: string;
  swatchClass?: string;
  comparison?: string | null;
};

export type ChartTooltipModel = {
  open: boolean;
  title: string;
  total?: string;
  totalComparison?: string | null;
  series?: ChartTooltipSeriesRow[];
};

export function ChartTooltip({
  model,
  anchorX,
  anchorY,
  align = "center",
  flipY = null,
  ariaLive = "polite",
  borderColor = null,
}: {
  model: ChartTooltipModel;
  anchorX: number | null;
  anchorY: number | null;
  /** `end` keeps the card on the list when a donut sits to the right of the row. */
  align?: TooltipAlign;
  flipY?: number | null;
  ariaLive?: "polite" | "off";
  /** Replaces the default border. SKU mix cards pass the hovered slice color. */
  borderColor?: string | null;
}) {
  const tooltipId = useId();
  const liveId = `${tooltipId}-live`;
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [mounted, setMounted] = useState(false);
  const [coords, setCoords] = useState<{ left: number; top: number; placement: TooltipPlacement; ready: boolean }>({
    left: 0,
    top: 0,
    placement: "above",
    ready: false,
  });

  const open = model.open && anchorX != null && anchorY != null;

  useEffect(() => {
    setMounted(true);
  }, []);

  useLayoutEffect(() => {
    if (!open || anchorX == null || anchorY == null) {
      setCoords((prev) => (prev.ready ? { ...prev, ready: false } : prev));
      return;
    }
    const card = cardRef.current;
    if (!card) return;

    const place = () => {
      const next = resolveTooltipPosition({
        anchorX,
        anchorY,
        tooltipWidth: card.offsetWidth,
        tooltipHeight: card.offsetHeight,
        align,
        flipY: flipY ?? undefined,
      });
      setCoords((prev) => {
        if (prev.ready && prev.left === next.left && prev.top === next.top && prev.placement === next.placement) {
          return prev;
        }
        return { ...next, ready: true };
      });
    };

    place();
    const observer = new ResizeObserver(place);
    observer.observe(card);
    return () => observer.disconnect();
  }, [open, anchorX, anchorY, align, flipY, model.title, model.total, model.totalComparison, model.series]);

  const liveText =
    open && model.title
      ? [
          model.title,
          model.total,
          model.totalComparison,
          ...(model.series?.map((row) => `${row.label} ${row.value}${row.comparison ? ` ${row.comparison}` : ""}`) ?? []),
        ]
          .filter(Boolean)
          .join(". ")
      : "";

  const live = (
    <span id={liveId} className="sr-only" aria-live={ariaLive}>
      {liveText}
    </span>
  );

  if (!mounted || !open) return live;

  return createPortal(
    <>
      {live}
      <div
        ref={cardRef}
        id={tooltipId}
        role="tooltip"
        className="chart-analytics-tooltip pointer-events-none fixed isolate text-left opacity-100"
        style={{
          left: coords.left,
          top: coords.top,
          zIndex: TOOLTIP_Z,
          visibility: coords.ready ? "visible" : "hidden",
          backgroundColor: "var(--paper)",
          opacity: 1,
          borderColor: borderColor ?? undefined,
        }}
      >
        <p className="text-[15px] font-semibold uppercase tracking-[0.08em] text-muted">{model.title}</p>
        {model.total ? (
          <p className="mt-[5px] whitespace-nowrap font-display text-[24px] tabular-nums leading-none text-heading">
            {model.total}
            {model.totalComparison && !(model.series && model.series.length > 0) ? (
              <span className={`ml-[11px] align-middle text-base font-semibold ${comparisonClass(model.totalComparison)}`}>
                {model.totalComparison}
              </span>
            ) : null}
          </p>
        ) : null}
        {model.series && model.series.length > 0 ? (
          <ul className="mt-[14px] space-y-2 border-t border-line/80 pt-[11px]">
            {model.series.map((row) => (
              <li key={row.id} className="flex items-baseline justify-between gap-[22px] text-base">
                <span className="flex min-w-0 items-center gap-2">
                  <span
                    className={`inline-block size-[11px] shrink-0 rounded-full ${row.swatchClass ?? ""}`}
                    style={row.color ? { backgroundColor: row.color } : undefined}
                    aria-hidden
                  />
                  <span className="truncate font-medium text-heading">{row.label}</span>
                </span>
                <span className="shrink-0 text-right tabular-nums text-heading">
                  {row.value}
                  {row.comparison ? (
                    <span className={`ml-2 text-sm font-semibold ${comparisonClass(row.comparison)}`}>{row.comparison}</span>
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
        ) : null}
        {model.totalComparison && model.series && model.series.length > 0 ? (
          <p
            className={`mt-2 border-t border-line/80 pt-2 text-xs font-semibold ${comparisonClass(model.totalComparison)}`}
          >
            {model.totalComparison}
          </p>
        ) : null}
      </div>
    </>,
    document.body,
  );
}

function comparisonClass(label: string) {
  if (label.startsWith("+")) return "text-up";
  if (label.startsWith("-")) return "text-hibiscus";
  return "text-muted";
}