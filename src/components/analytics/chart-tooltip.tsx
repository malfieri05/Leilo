"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { resolveTooltipPosition, type TooltipPlacement } from "@/components/analytics/chart-tooltip-layout";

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
  ariaLive = "polite",
}: {
  model: ChartTooltipModel;
  anchorX: number | null;
  anchorY: number | null;
  ariaLive?: "polite" | "off";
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
    const width = card?.offsetWidth ?? 220;
    const height = card?.offsetHeight ?? 96;
    const next = resolveTooltipPosition({
      anchorX,
      anchorY,
      tooltipWidth: width,
      tooltipHeight: height,
    });
    setCoords((prev) => {
      if (prev.ready && prev.left === next.left && prev.top === next.top && prev.placement === next.placement) {
        return prev;
      }
      return { ...next, ready: true };
    });
  }, [open, anchorX, anchorY, model.title, model.total, model.totalComparison, model.series]);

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
          backgroundColor: "#ffffff",
          opacity: 1,
        }}
      >
        <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">{model.title}</p>
        {model.total ? (
          <p className="mt-1 font-display text-lg tabular-nums leading-none text-heading">
            {model.total}
            {model.totalComparison ? (
              <span className={`ml-2 align-middle text-xs font-semibold ${comparisonClass(model.totalComparison)}`}>
                {model.totalComparison}
              </span>
            ) : null}
          </p>
        ) : null}
        {model.series && model.series.length > 0 ? (
          <ul className="mt-2.5 space-y-1.5 border-t border-line/80 pt-2">
            {model.series.map((row) => (
              <li key={row.id} className="flex items-baseline justify-between gap-4 text-xs">
                <span className="flex min-w-0 items-center gap-1.5">
                  <span
                    className={`inline-block h-2 w-2 shrink-0 rounded-full ${row.swatchClass ?? ""}`}
                    style={row.color ? { backgroundColor: row.color } : undefined}
                    aria-hidden
                  />
                  <span className="truncate font-medium text-heading">{row.label}</span>
                </span>
                <span className="shrink-0 text-right tabular-nums text-heading">
                  {row.value}
                  {row.comparison ? (
                    <span className={`ml-1.5 text-[10px] font-semibold ${comparisonClass(row.comparison)}`}>{row.comparison}</span>
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </>,
    document.body,
  );
}

function comparisonClass(label: string) {
  if (label.startsWith("+")) return "text-[#2f6b4f]";
  if (label.startsWith("-")) return "text-hibiscus";
  return "text-muted";
}