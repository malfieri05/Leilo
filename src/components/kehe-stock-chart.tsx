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
import type { KeheStockCell } from "@/lib/sources/kehe-overview";
import type { StockHistorySeries } from "@/lib/sources/kehe-stock-history";

const HAND = CHANNEL_COLORS.kehe;
const PO = "#57c3ee";

export function KeheStockChart({ cells, history }: { cells: KeheStockCell[]; history: StockHistorySeries[] }) {
  const dcs = useMemo(() => {
    const names = new Map<string, string>();
    for (const cell of cells) names.set(cell.dcCode, cell.dcName || cell.dcCode);
    return [...names.entries()];
  }, [cells]);
  const [dc, setDc] = useState("all");
  const activeDc = dc === "all" || dcs.some(([code]) => code === dc) ? dc : "all";
  const rows = cells.filter((cell) => cell.flag !== "none" && (activeDc === "all" || cell.dcCode === activeDc));
  const shown = (rows.length > 0 ? rows : cells.filter((cell) => activeDc === "all" || cell.dcCode === activeDc)).slice(0, 12);
  const historyStamps = new Set(history.flatMap((series) => series.points.map((point) => point.capturedAt)));
  const historyForDc = history.filter((series) => activeDc === "all" || series.dcCode === activeDc);
  const [skuId, setSkuId] = useState(historyForDc[0]?.id ?? "");
  const selected = historyForDc.find((series) => series.id === skuId) ?? historyForDc[0];

  if (shown.length === 0 && historyForDc.length === 0) return null;

  return (
    <div className="mb-6 flex flex-col gap-4">
      {dcs.length > 1 ? (
        <SlideToggle
          label="Distribution center"
          value={activeDc}
          options={[{ id: "all", label: "All DCs" }, ...dcs.map(([id, label]) => ({ id, label }))]}
          onChange={setDc}
        />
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
                className="ml-2 rounded-lg border border-line bg-paper px-2 py-1 text-heading"
              >
                {historyForDc.map((series) => (
                  <option key={series.id} value={series.id}>
                    {series.label} · {series.dcName}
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

function WeeksCoverage({ rows }: { rows: KeheStockCell[] }) {
  if (rows.length === 0) return <ChartEmpty message="No SKU rows in this DC." />;

  const ordered = [...rows].sort(
    (a, b) =>
      a.combinedWeeks - b.combinedWeeks ||
      (a.description || a.upc).localeCompare(b.description || b.upc) ||
      a.dcName.localeCompare(b.dcName),
  );
  const max = Math.max(...ordered.flatMap((row) => [row.weeksOnHand, row.weeksOnPo]), 1);

  return (
    <div>
      <p className="mb-2 text-xs text-muted">Latest pull. Shortest coverage is first.</p>
      <ul className="flex flex-col gap-3">
        {ordered.map((row) => (
          <li key={`${row.dcCode}-${row.upc}`} className="rounded-xl border border-line/80 bg-cream/25 px-3 py-3">
            <div className="flex items-start gap-4">
              <div className="w-36 shrink-0 border-r border-line/80 pr-3">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-muted">KEHE DC</p>
                <p className="text-sm font-semibold leading-snug text-heading">{row.dcName}</p>
                <p className="text-xs tabular-nums text-muted">DC {row.dcCode}</p>
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium text-heading" title={row.description || row.upc}>
                  {row.description || row.upc}
                </p>
                <div className="mt-2 grid gap-x-8 gap-y-2 sm:grid-cols-2">
                  <WeekMeter label="Weeks on hand" color={HAND} weeks={row.weeksOnHand} qty={row.qtyOnHand} max={max} />
                  <WeekMeter label="Weeks on PO" color={PO} weeks={row.weeksOnPo} qty={row.qtyOnPo} max={max} />
                </div>
              </div>
              <div
                className={`flex w-[4.5rem] shrink-0 flex-col items-center justify-center rounded-lg px-2 py-2 text-center ${stockTone(row.flag)}`}
                title="Weeks on hand plus weeks on PO"
              >
                <span className="text-[10px] font-semibold uppercase tracking-wide">Combined</span>
                <span className="text-lg font-semibold tabular-nums leading-tight">{formatWeeks(row.combinedWeeks)}</span>
              </div>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function stockTone(flag: KeheStockCell["flag"]) {
  if (flag === "red") return "bg-[#b42318] text-white";
  if (flag === "orange") return "bg-[#f5c061] text-slate";
  if (flag === "yellow") return "bg-[#f4eeda] text-slate";
  if (flag === "green") return "bg-[#2f6b4f] text-white";
  return "bg-paper text-heading ring-1 ring-line";
}

function WeekMeter({
  label,
  color,
  weeks,
  qty,
  max,
}: {
  label: string;
  color: string;
  weeks: number;
  qty: number;
  max: number;
}) {
  const width = Math.min(100, (weeks / max) * 100);
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3 text-xs">
        <span className="flex items-center gap-1.5 text-muted">
          <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: color }} aria-hidden />
          {label}
        </span>
        <span className="tabular-nums text-ink">
          {formatWeeks(weeks)} · {formatQty(qty)} units
        </span>
      </div>
      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-heading/[0.06]" aria-hidden>
        <div className="h-full rounded-full" style={{ width: `${width}%`, backgroundColor: color }} />
      </div>
    </div>
  );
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
        <path d={path("weeksOnHand")} fill="none" stroke={HAND} strokeWidth={2} />
        <path d={path("weeksOnPo")} fill="none" stroke={PO} strokeWidth={2} />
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
            <rect
              x={x(index) - slot / 2}
              y={plot.top}
              width={slot}
              height={innerH}
              fill="transparent"
            />
            <circle cx={x(index)} cy={y(point.weeksOnHand)} r={3.5} fill={HAND} />
            <circle cx={x(index)} cy={y(point.weeksOnPo)} r={3.5} fill={PO} />
            <text x={x(index)} y={height - 8} textAnchor="middle" className="fill-muted text-[9px]">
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

function formatWeeks(value: number) {
  const weeks = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 }).format(value);
  return `${weeks} ${weeks === "1" ? "wk" : "wks"}`;
}