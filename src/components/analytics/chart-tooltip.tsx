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
  density = "default",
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
  /** Smaller type so a long DC or partner list stays readable. */
  density?: "default" | "compact";
}) {
  const compact = density === "compact";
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
        className={`chart-analytics-tooltip pointer-events-none fixed isolate text-left opacity-100${compact ? " chart-analytics-tooltip-compact" : ""}`}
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
        <p className={`font-semibold uppercase tracking-[0.08em] text-muted ${compact ? "text-[11px]" : "text-[15px]"}`}>{model.title}</p>
        {model.total ? (
          <p className={`whitespace-nowrap font-display tabular-nums leading-none text-heading ${compact ? "mt-1 text-[16px]" : "mt-[5px] text-[24px]"}`}>
            {model.total}
            {model.totalComparison && !(model.series && model.series.length > 0) ? (
              <span className={`ml-[11px] align-middle font-semibold ${compact ? "text-xs" : "text-base"} ${comparisonClass(model.totalComparison)}`}>
                {model.totalComparison}
              </span>
            ) : null}
          </p>
        ) : null}
        {model.series && model.series.length > 0 ? (
          <ul className={`border-t border-line/80 ${compact ? "mt-2 space-y-1 pt-2" : "mt-[14px] space-y-2 pt-[11px]"}`}>
            {model.series.map((row) => (
              <li key={row.id} className={`text-heading ${compact ? "flex flex-col gap-0.5 text-xs sm:grid sm:grid-cols-[minmax(0,1fr)_auto] sm:items-baseline sm:gap-x-3" : "flex items-baseline justify-between gap-[22px] text-base"}`}>
                <span className="flex min-w-0 items-center gap-2">
                  <span
                    className={`inline-block shrink-0 rounded-full ${compact ? "size-2" : "size-[11px]"} ${row.swatchClass ?? ""}`}
                    style={row.color ? { backgroundColor: row.color } : undefined}
                    aria-hidden
                  />
                  <span className={`font-medium text-heading ${compact ? "break-words" : "truncate"}`}>{row.label}</span>
                </span>
                <span className={`shrink-0 tabular-nums text-heading ${compact ? "pl-4 text-left sm:pl-0 sm:text-right" : "text-right"}`}>
                  {row.value}
                  {row.comparison ? (
                    <span className={`font-semibold ${compact ? "ml-1.5 text-[10px]" : "ml-2 text-sm"} ${comparisonClass(row.comparison)}`}>{row.comparison}</span>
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