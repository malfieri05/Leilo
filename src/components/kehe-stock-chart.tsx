"use client";

import { useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  CHANNEL_COLORS,
  ChartCrosshair,
  ChartEmpty,
  ChartFrame,
  ChartTooltip,
  svgToClient,
  useChartFocus,
} from "@/components/analytics";
import { SlideToggle } from "@/components/slide-toggle";
import { stockDcLabel } from "@/lib/kehe-stock-labels";
import type { KeheStockCell } from "@/lib/sources/kehe-overview";
import type { StockHistorySeries } from "@/lib/sources/kehe-stock-history";

const HAND = CHANNEL_COLORS.kehe;
const PO = "#57c3ee";

export function KeheStockChart({ cells, history }: { cells: KeheStockCell[]; history: StockHistorySeries[] }) {
  const dcs = useMemo(() => {
    const names = new Map<string, string>();
    for (const cell of cells) names.set(cell.dcCode, stockDcLabel(cell.dcCode, cell.dcName));
    return [...names.entries()];
  }, [cells]);
  const [dc, setDc] = useState("all");
  const activeDc = dc === "all" || dcs.some(([code]) => code === dc) ? dc : "all";
  const shown = cells.filter((cell) => activeDc === "all" || cell.dcCode === activeDc);
  const historyStamps = new Set(history.flatMap((series) => series.points.map((point) => point.capturedAt)));
  const historyForDc = history.filter((series) => activeDc === "all" || series.dcCode === activeDc);
  const [skuId, setSkuId] = useState(historyForDc[0]?.id ?? "");
  const selected = historyForDc.find((series) => series.id === skuId) ?? historyForDc[0];

  if (shown.length === 0 && historyForDc.length === 0) return null;

  return (
    <div className="mb-6 flex flex-col gap-4">
      {dcs.length > 1 ? (
        <div className="max-w-full overflow-x-auto">
          <SlideToggle
            label="Distribution center"
            value={activeDc}
            options={[{ id: "all", label: "All DCs" }, ...dcs.map(([id, label]) => ({ id, label }))]}
            onChange={setDc}
          />
        </div>
      ) : null}
      <WeeksCoverage rows={shown} />
      {historyStamps.size > 1 && selected ? (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm font-medium text-heading">Weeks across stock pulls</p>
            <label className="text-sm text-muted">
              SKU{" "}
              <select
                value={selected.id}
                onChange={(event) => setSkuId(event.target.value)}
                className="ml-2 rounded-full border border-line bg-paper px-3 py-1 text-heading"
              >
                {historyForDc.map((series) => (
                  <option key={series.id} value={series.id}>
                    {series.label} · {stockDcLabel(series.dcCode, series.dcName)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <HistoryLines series={selected} />
        </div>
      ) : (
        <p className="text-xs text-muted">Sync stock status again to compare weeks on hand and weeks on PO over time.</p>
      )}
    </div>
  );
}

const SKUS_PER_ROW = 3;

function WeeksCoverage({ rows }: { rows: KeheStockCell[] }) {
  if (rows.length === 0) return <ChartEmpty message="No SKU rows in this DC." />;

  const byDc = new Map<string, { code: string; name: string; skus: KeheStockCell[] }>();
  for (const row of rows) {
    const group = byDc.get(row.dcCode) ?? { code: row.dcCode, name: stockDcLabel(row.dcCode, row.dcName), skus: [] };
    group.skus.push(row);
    byDc.set(row.dcCode, group);
  }

  const sections = [...byDc.values()]
    .map((section) => ({
      ...section,
      skus: [...section.skus].sort(
        (a, b) =>
          // A KEHE data error has no usable weeks, so it sorts last rather than as the lowest stock.
          Number(a.dataError) - Number(b.dataError) ||
          a.combinedWeeks - b.combinedWeeks ||
          (a.description || a.upc).localeCompare(b.description || b.upc),
      ),
    }))
    .sort((a, b) => a.name.localeCompare(b.name) || a.code.localeCompare(b.code));

  return (
    <div className="flex flex-col gap-4">
      <p className="text-xs text-muted">
        Each DC lists SKUs three across. The cell color uses combined weeks. Quantities and weeks sit on the right.
      </p>
      {sections.map((section) => (
        <section key={section.code} className="overflow-hidden rounded-xl border border-line/80">
          <header className="relative flex items-center justify-center gap-2 border-b border-line/80 bg-cream/40 px-3 py-1.5">
            <h3 className="text-[15px] font-semibold tracking-tight text-heading">
              {section.name}
            </h3>
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs tabular-nums text-muted">
              {section.skus.length} SKUs
            </span>
          </header>
          <ul className="divide-y divide-line/60">
            {chunk(section.skus, SKUS_PER_ROW).map((trio, rowIndex) => (
              <li key={`${section.code}-row-${rowIndex}`} className="grid grid-cols-1 sm:grid-cols-3">
                {trio.map((sku, index) => (
                  <SkuCell
                    key={`${sku.dcCode}-${sku.upc}`}
                    cell={sku}
                    className={index < trio.length - 1 ? "sm:border-r sm:border-line/60" : ""}
                  />
                ))}
                {trio.length < SKUS_PER_ROW
                  ? Array.from({ length: SKUS_PER_ROW - trio.length }, (_, empty) => (
                      <div key={`pad-${empty}`} className="hidden sm:block" aria-hidden />
                    ))
                  : null}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function SkuCell({ cell, className = "" }: { cell: KeheStockCell; className?: string }) {
  const label = cell.description || cell.upc;
  return (
    <div
      className={`flex min-w-0 items-center gap-2.5 px-2.5 py-2 ${flagFill(cell.flag)} ${className}`}
      title={`${label}: ${formatQty(cell.qtyOnHand)} on hand (${formatWeeks(cell.weeksOnHand)}), ${formatQty(cell.qtyOnPo)} on PO (${formatWeeks(cell.weeksOnPo)})`}
    >
      <div className="min-w-0 flex-1">
        <p className="truncate text-xs font-medium leading-tight">{label}</p>
      </div>
      <div className="shrink-0 text-right text-[15px] leading-snug tabular-nums">
        <p>
          <span className="font-semibold opacity-80">OH</span> <span>{formatQty(cell.qtyOnHand)}</span>
          <span className="mx-1.5 opacity-40">·</span>
          <span className="font-semibold opacity-80">Wks OH</span>{" "}
          <span>{cell.dataError ? "data error" : cell.noMovement ? "no movement" : formatWeeksValue(cell.weeksOnHand)}</span>
        </p>
        <p className="mt-0.5">
          <span className="font-semibold opacity-80">PO</span> <span>{formatQty(cell.qtyOnPo)}</span>
          <span className="mx-1.5 opacity-40">·</span>
          <span className="font-semibold opacity-80">Wks PO</span>{" "}
          <span>{cell.dataError ? "ignored" : formatWeeksValue(cell.weeksOnPo)}</span>
        </p>
      </div>
    </div>
  );
}

function chunk<T>(items: T[], size: number): T[][] {
  const rows: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    rows.push(items.slice(index, index + size));
  }
  return rows;
}

function flagFill(flag: KeheStockCell["flag"]) {
  if (flag === "red") return "bg-[#e68a8a] text-[#0f172a]";
  if (flag === "orange") return "bg-[#e89b5e] text-[#0f172a]";
  if (flag === "yellow") return "bg-[#f2d98a] text-[#0f172a]";
  if (flag === "green") return "bg-[#9cc57a] text-[#0f172a]";
  return "bg-[#94a3b8] text-[#0f172a]";
}

function HistoryLines({ series }: { series: StockHistorySeries }) {
  const svgRef = useRef<SVGSVGElement>(null);
  const focus = useChartFocus(series.points.length);
  const width = 720;
  const height = 180;
  const plot = { left: 36, right: 12, top: 12, bottom: 28 };
  const max = Math.max(...series.points.flatMap((point) => [point.weeksOnHand, point.weeksOnPo]), 1);
  const innerW = width - plot.left - plot.right;
  const innerH = height - plot.top - plot.bottom;
  const x = (index: number) =>
    plot.left + (series.points.length === 1 ? innerW / 2 : (innerW * index) / (series.points.length - 1));
  const y = (value: number) => plot.top + innerH - (value / max) * innerH;
  const path = (key: "weeksOnHand" | "weeksOnPo") =>
    series.points.map((point, index) => `${index === 0 ? "M" : "L"} ${x(index)} ${y(point[key])}`).join(" ");

  const [anchor, setAnchor] = useState<{ x: number; y: number } | null>(null);
  useLayoutEffect(() => {
    if (focus.activeIndex == null) {
      setAnchor(null);
      return;
    }
    const point = series.points[focus.activeIndex];
    if (!point) {
      setAnchor(null);
      return;
    }
    const top = Math.min(y(point.weeksOnHand), y(point.weeksOnPo));
    const next = svgToClient(svgRef.current, x(focus.activeIndex), top);
    setAnchor((prev) => (prev && next && prev.x === next.x && prev.y === next.y ? prev : next));
  }, [focus.activeIndex, series.points]);

  const active = focus.activeIndex != null ? series.points[focus.activeIndex] : null;
  const slot = series.points.length > 1 ? innerW / (series.points.length - 1) : innerW;

  return (
    <ChartFrame ref={focus.containerRef} tabIndex={0} onMouseLeave={focus.onContainerLeave} onKeyDown={focus.onKeyDown}>
      <svg
        ref={svgRef}
        viewBox={`0 0 ${width} ${height}`}
        className="h-auto w-full"
        role="img"
        aria-label={`${series.label} weeks over stock pulls`}
      >
        <path d={path("weeksOnHand")} fill="none" stroke={HAND} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
        <path d={path("weeksOnPo")} fill="none" stroke={PO} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
        {focus.activeIndex != null && active ? (
          <ChartCrosshair
            x={x(focus.activeIndex)}
            top={plot.top}
            bottom={plot.top + innerH}
            markerY={Math.min(y(active.weeksOnHand), y(active.weeksOnPo))}
            color={HAND}
          />
        ) : null}
        {series.points.map((point, index) => (
          <g key={point.capturedAt} className="cursor-pointer" onPointerEnter={() => focus.focusBucket(index, "pointer")}>
            <rect x={x(index) - slot / 2} y={plot.top} width={slot} height={innerH} fill="transparent" />
            <circle cx={x(index)} cy={y(point.weeksOnHand)} r={3.5} fill={HAND} />
            <circle cx={x(index)} cy={y(point.weeksOnPo)} r={3.5} fill={PO} />
            <text x={x(index)} y={height - 8} textAnchor="middle" className="fill-muted text-xs">
              {point.capturedAt.slice(5, 10)}
            </text>
          </g>
        ))}
      </svg>
      <ChartTooltip
        model={{
          open: Boolean(active),
          title: active ? active.capturedAt.slice(0, 10) : "",
          series: active
            ? [
                { id: "hand", label: "Weeks on hand", color: HAND, value: formatWeeks(active.weeksOnHand) },
                { id: "po", label: "Weeks on PO", color: PO, value: formatWeeks(active.weeksOnPo) },
              ]
            : [],
        }}
        anchorX={anchor?.x ?? null}
        anchorY={anchor?.y ?? null}
      />
    </ChartFrame>
  );
}

function formatQty(value: number) {
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(value);
}

function formatWeeksValue(value: number) {
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 }).format(value);
}

function formatWeeks(value: number) {
  const weeks = formatWeeksValue(value);
  return `${weeks} ${weeks === "1" ? "wk" : "wks"}`;
}
