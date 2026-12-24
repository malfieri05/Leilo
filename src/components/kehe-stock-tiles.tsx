"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { compareStockSkus, shortStockSkuName, stockDcLabel } from "@/lib/kehe-stock-labels";
import { flavorColor } from "@/lib/flavor-color";
import type { KeheStockCell } from "@/lib/sources/kehe-overview";
import type { StockFlag } from "@/lib/sources/kehe-stock-flags";

const WEEK_CAP = 20;
const GUIDES = [
  { weeks: 3, className: "border-[#e68a8a]" },
  { weeks: 5, className: "border-[#e89b5e]" },
  { weeks: 7, className: "border-[#d9b84a]" },
] as const;

export function KeheStockTiles({ cells }: { cells: KeheStockCell[] }) {
  const skuCells = cells.filter((cell) => cell.upc);
  const skus = skuCatalog(skuCells);
  const dcs = dcTiles(skuCells);

  if (skus.length === 0 || dcs.length === 0) {
    return <p className="text-sm text-muted">No SKU stock rows in the latest pull.</p>;
  }

  return (
    <div className="flex flex-col gap-3">
      <CoverageLegend />
      <p className="text-xs text-muted">
        Dotted lines mark 3, 5, and 7 weeks. Bars are capped at 20. Weeks on hand and weeks on PO stay fully visible on
        each row.
      </p>
      <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
        {dcs.map((dc) => {
          const atRisk = skus.filter((sku) => {
            const cell = dc.byUpc.get(sku.upc);
            return cell?.flag === "red" || cell?.flag === "orange";
          }).length;
          return (
            <section key={dc.code} className="rounded-xl border border-line/80 bg-paper px-3 py-3">
              <header className="mb-2 flex items-center justify-between gap-2">
                <h3 className="min-w-0 text-sm font-semibold text-heading">{dc.label}</h3>
                <p
                  className={`rounded-full px-2.5 py-1 text-base font-bold leading-none text-[#0f172a] ${
                    atRisk > 0 ? "bg-[#e89b5e]" : "bg-[#9cc57a]"
                  }`}
                >
                  {atRisk > 0 ? `${atRisk} at risk` : "ok"}
                </p>
              </header>
              <div className="mb-1 grid grid-cols-[6.6rem_minmax(0,1fr)] items-end gap-1.5">
                <span />
                <div className="relative h-4">
                  {GUIDES.map((guide) => (
                    <span
                      key={guide.weeks}
                      className="absolute -translate-x-1/2 text-[10px] font-semibold tabular-nums text-heading"
                      style={{ left: `${(guide.weeks / WEEK_CAP) * 100}%` }}
                    >
                      {guide.weeks}
                    </span>
                  ))}
                </div>
              </div>
              <ul className="flex flex-col gap-1.5">
                {skus.map((sku) => (
                  <li
                    key={sku.upc}
                    className="grid grid-cols-[6.6rem_minmax(0,1fr)] items-center gap-1.5"
                  >
                    <span
                      className={`truncate text-[11px] font-semibold ${sku.nameColor ? "flavor-name" : "text-muted"}`}
                      style={sku.nameColor ? { color: sku.nameColor } : undefined}
                      title={sku.label}
                    >
                      {sku.short}
                    </span>
                    <CoverageBar cell={dc.byUpc.get(sku.upc)} label={sku.label} dcLabel={dc.label} />
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}

function CoverageLegend() {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-2 text-xs text-muted">
      <li className="flex items-center gap-2">
        <span className="inline-block h-3 w-3 rounded-full bg-[#64748b]" />
        On hand, solid left
      </li>
      <li className="flex items-center gap-2">
        <span className="inline-block h-3 w-3 rounded-full bg-[#cbd5e1]" />
        On PO, light right
      </li>
      <li className="flex items-center gap-2">
        <span className="inline-block h-3 w-3 rounded-full bg-[#e68a8a]" />
        Under 3 combined
      </li>
      <li className="flex items-center gap-2">
        <span className="inline-block h-3 w-3 rounded-full bg-[#e89b5e]" />
        Under 5
      </li>
      <li className="flex items-center gap-2">
        <span className="inline-block h-3 w-3 rounded-full bg-[#f2d98a]" />
        Under 7
      </li>
      <li className="flex items-center gap-2">
        <span className="inline-block h-3 w-3 rounded-full border border-dashed border-heading/70" />
        No movement
      </li>
      <li className="flex items-center gap-2">
        <span className="inline-block h-3 w-3 rounded-full border border-dotted border-hibiscus" />
        KEHE data error
      </li>
    </ul>
  );
}

function CoverageBar({
  cell,
  label,
  dcLabel,
}: {
  cell: KeheStockCell | undefined;
  label: string;
  dcLabel: string;
}) {
  const trackRef = useRef<HTMLSpanElement>(null);
  const [trackWidth, setTrackWidth] = useState(0);

  useLayoutEffect(() => {
    const el = trackRef.current;
    if (!el) {
      setTrackWidth(0);
      return;
    }
    const update = () => setTrackWidth(el.clientWidth);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [cell]);

  if (!cell) {
    return (
      <span
        className="relative block h-5 rounded-sm border border-dashed border-muted/50"
        title={`${dcLabel} · ${label}: inactive at this DC`}
      />
    );
  }

  if (cell.noMovement) {
    return (
      <span
        className="flex min-w-0 items-center gap-2"
        title={`${dcLabel} · ${label}: No movement. ${formatQty(cell.qtyOnHand)} units on hand, 0 weeks on hand and 0 weeks on PO.`}
      >
        <span className="h-5 w-9 shrink-0 rounded-sm border border-dashed border-heading/60" aria-hidden />
        <span className="truncate text-[11px] text-muted">No movement · {formatQty(cell.qtyOnHand)} units</span>
      </span>
    );
  }
  if (cell.dataError) {
    return (
      <span
        className="flex min-w-0 items-center gap-2"
        title={`${dcLabel} · ${label}: KEHE data error. Weeks on Hand equals Quantity On Hand (${formatQty(cell.qtyOnHand)}), so KEHE's weeks are ignored.`}
      >
        <span className="h-5 w-9 shrink-0 rounded-sm border border-dotted border-hibiscus" aria-hidden />
        <span className="truncate text-[11px] text-muted">KEHE data error · {formatQty(cell.qtyOnHand)} units</span>
      </span>
    );
  }

  const handWidth = Math.max(0, Math.min(cell.weeksOnHand, WEEK_CAP) / WEEK_CAP) * 100;
  const poWidth = Math.max(0, Math.min(cell.weeksOnPo, Math.max(0, WEEK_CAP - cell.weeksOnHand)) / WEEK_CAP) * 100;
  const stackWidth = Math.min(100, handWidth + poWidth);
  const ohText = cell.weeksOnHand > 0 ? `${formatWeeks(cell.weeksOnHand)} OH` : "";
  const poText = cell.weeksOnPo > 0 ? `${formatWeeks(cell.weeksOnPo)} PO` : "";
  const ohInside = ohText !== "" && labelFits(ohText, handWidth, trackWidth, cell.weeksOnHand);
  const poInside = poText !== "" && labelFits(poText, poWidth, trackWidth, cell.weeksOnPo);
  const outside = [ohInside ? "" : ohText, poInside ? "" : poText].filter(Boolean);
  const outsideText = outside.join(" · ");
  const outsideNeed = outsideText ? labelWidthPx(outsideText) : 0;
  const roomAfter = trackWidth > 0 ? trackWidth * (1 - stackWidth / 100) : 0;
  const outsideAfterBar = outsideText !== "" && (trackWidth === 0 || roomAfter >= outsideNeed + 6);

  return (
    <span
      ref={trackRef}
      className="relative block h-5 rounded-sm bg-heading/[0.06]"
      title={`${dcLabel} · ${label}: ${formatWeeks(cell.weeksOnHand)} weeks on hand, ${formatWeeks(cell.weeksOnPo)} weeks on PO.`}
    >
      <span className="absolute inset-0 overflow-hidden rounded-sm">
        <span className={`absolute inset-y-0 left-0 ${barFill(cell.flag)}`} style={{ width: `${handWidth}%` }} />
        <span
          className={`absolute inset-y-0 ${barFill(cell.flag)} opacity-45`}
          style={{ left: `${handWidth}%`, width: `${poWidth}%` }}
        />
        {GUIDES.map((guide) => (
          <span
            key={guide.weeks}
            className={`absolute inset-y-[-3px] z-20 border-l-2 border-dotted ${guide.className}`}
            style={{ left: `${(guide.weeks / WEEK_CAP) * 100}%` }}
            aria-hidden
          />
        ))}
      </span>
      {ohInside ? (
        <span
          className={`absolute inset-y-0 left-1 z-10 flex items-center whitespace-nowrap text-[10px] font-semibold tabular-nums ${labelOnFill()}`}
        >
          {ohText}
        </span>
      ) : null}
      {poInside ? (
        <span
          className="absolute inset-y-0 z-10 flex items-center whitespace-nowrap pl-1 text-[10px] font-semibold tabular-nums text-heading"
          style={{ left: `${handWidth}%` }}
        >
          {poText}
        </span>
      ) : null}
      {outsideText ? (
        <span
          className="absolute inset-y-0 z-10 flex items-center whitespace-nowrap text-[10px] font-semibold tabular-nums text-heading"
          style={
            outsideAfterBar
              ? { left: `calc(${stackWidth}% + 4px)` }
              : { right: 4 }
          }
        >
          {outsideText}
        </span>
      ) : null}
    </span>
  );
}

function labelFits(text: string, segmentPct: number, trackWidth: number, weeks: number) {
  if (trackWidth <= 0) return weeks >= 2.5;
  return (segmentPct / 100) * trackWidth >= labelWidthPx(text) + 6;
}

function labelWidthPx(text: string) {
  return text.length * 6.6 + 4;
}

function labelOnFill() {
  return "text-[#0f172a]";
}

function skuCatalog(cells: KeheStockCell[]) {
  const byUpc = new Map<string, { upc: string; label: string; short: string; nameColor: string | null }>();
  for (const cell of cells) {
    if (byUpc.has(cell.upc)) continue;
    const label = cell.description || cell.upc;
    const short = shortStockSkuName(label);
    byUpc.set(cell.upc, { upc: cell.upc, label, short, nameColor: stockSkuNameColor(short, label) });
  }
  return [...byUpc.values()].sort((a, b) => compareStockSkus(a.short, b.short) || a.short.localeCompare(b.short));
}

function dcTiles(cells: KeheStockCell[]) {
  const groups = new Map<string, { code: string; label: string; byUpc: Map<string, KeheStockCell> }>();
  for (const cell of cells) {
    const group = groups.get(cell.dcCode) ?? {
      code: cell.dcCode,
      label: stockDcLabel(cell.dcCode, cell.dcName),
      byUpc: new Map<string, KeheStockCell>(),
    };
    group.byUpc.set(cell.upc, cell);
    groups.set(cell.dcCode, group);
  }
  return [...groups.values()].sort((a, b) => a.label.localeCompare(b.label));
}

function stockSkuNameColor(short: string, label: string) {
  const color =
    flavorColor(short) ??
    flavorColor(label.replace(/rasp/gi, "raspberry").replace(/hbscs/gi, "hibiscus").replace(/\borng\b/gi, "orange").replace(/\blm\b/gi, "lime"));
  const resolved = color ?? (short === "Relax Lemon Pkt" ? flavorColor("lemon lime") : null);
  if (!resolved) return null;
  return `color-mix(in srgb, ${resolved} 72%, var(--heading))`;
}

function barFill(flag: StockFlag) {
  if (flag === "red") return "bg-[#e68a8a]";
  if (flag === "orange") return "bg-[#e89b5e]";
  if (flag === "yellow") return "bg-[#f2d98a]";
  if (flag === "green") return "bg-[#9cc57a]";
  return "bg-[#64748b]";
}

function formatWeeks(value: number) {
  if (!Number.isFinite(value)) return "—";
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

function formatQty(value: number) {
  if (!Number.isFinite(value)) return "—";
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(value);
}
