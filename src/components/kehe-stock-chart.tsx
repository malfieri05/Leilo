"use client";

import { useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  CHANNEL_COLORS,
  ChartCrosshair,
  ChartEmpty,
  ChartFrame,
  ChartLegend,
  ChartTooltip,
  svgToClient,
  useChartFocus,
} from "@/components/analytics";
import { SlideToggle } from "@/components/slide-toggle";
import type { KeheStockCell } from "@/lib/sources/kehe-overview";
import type { StockHistorySeries } from "@/lib/sources/kehe-stock-history";

const HAND = CHANNEL_COLORS.kehe;
const PO = CHANNEL_COLORS.dsd;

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
      <GroupedWeeksChart rows={shown} />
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

function GroupedWeeksChart({ rows }: { rows: KeheStockCell[] }) {
  const svgRef = useRef<SVGSVGElement>(null);
  const focus = useChartFocus(rows.length);
  const width = 720;
  const height = 220;
  const plot = { left: 36, right: 12, top: 16, bottom: 64 };
  const max = Math.max(...rows.flatMap((row) => [row.weeksOnHand, row.weeksOnPo]), 1);
  const innerW = width - plot.left - plot.right;
  const innerH = height - plot.top - plot.bottom;
  const slot = rows.length > 0 ? innerW / rows.length : innerW;
  const baseline = plot.top + innerH;

  const columns = useMemo(() => rows.map((row, index) => {
    const center = plot.left + slot * index + slot / 2;
    const barW = Math.min(14, slot * 0.28);
    const handH = (row.weeksOnHand / max) * innerH;
    const poH = (row.weeksOnPo / max) * innerH;
    return {
      center,
      barW,
      handH,
      poH,
      topY: baseline - Math.max(handH, poH),
      hitX: plot.left + slot * index,
      hitWidth: slot,
      label: (row.description || row.upc).slice(0, 14),
      row,
    };
  }), [baseline, innerH, max, plot.left, rows, slot]);

  const [anchor, setAnchor] = useState<{ x: number; y: number } | null>(null);
  useLayoutEffect(() => {
    if (focus.activeIndex == null) {
      setAnchor(null);
      return;
    }
    const col = columns[focus.activeIndex];
    if (!col) {
      setAnchor(null);
      return;
    }
    const next = svgToClient(svgRef.current, col.center, col.topY);
    setAnchor((prev) => (prev && next && prev.x === next.x && prev.y === next.y ? prev : next));
  }, [columns, focus.activeIndex]);

  if (rows.length === 0) return <ChartEmpty message="No SKU rows in this DC." />;

  const active = focus.activeIndex != null ? columns[focus.activeIndex] : null;

  return (
    <div>
      <p className="mb-2 text-xs text-muted">Latest pull. Each SKU shows weeks on hand and weeks on PO. Inventory units are in the caption.</p>
      <ChartLegend
        items={[
          { id: "hand", label: "Weeks on hand", color: HAND },
          { id: "po", label: "Weeks on PO", color: PO },
        ]}
      />
      <ChartFrame
        className="mt-3"
        ref={focus.containerRef}
        tabIndex={0}
        onMouseLeave={focus.onContainerLeave}
        onKeyDown={focus.onKeyDown}
      >
        <svg ref={svgRef} viewBox={`0 0 ${width} ${height}`} className="h-auto w-full" role="img" aria-label="KEHE weeks on hand and on PO">
          {focus.activeIndex != null ? (
            <ChartCrosshair
              x={active?.center ?? null}
              top={plot.top}
              bottom={baseline}
              markerY={active?.topY ?? null}
              color={HAND}
            />
          ) : null}
          {columns.map((col, index) => {
            const isActive = focus.activeIndex === index;
            const idle = focus.activeIndex == null;
            const opacity = idle ? 0.95 : isActive ? 1 : 0.38;
            return (
              <g
                key={`${col.row.dcCode}-${col.row.upc}`}
                className="cursor-pointer"
                onPointerEnter={() => focus.focusBucket(index, "pointer")}
                onFocus={() => focus.focusBucket(index, "keyboard")}
                tabIndex={0}
                role="button"
                aria-label={`${col.row.description || col.row.upc}, ${col.row.weeksOnHand} weeks on hand, ${col.row.weeksOnPo} weeks on PO`}
              >
                <rect x={col.hitX} y={plot.top} width={col.hitWidth} height={innerH} fill="transparent" />
                <rect
                  x={col.center - col.barW - 1}
                  y={baseline - col.handH}
                  width={col.barW}
                  height={col.handH}
                  rx={2}
                  fill={HAND}
                  opacity={opacity}
                />
                <rect
                  x={col.center + 1}
                  y={baseline - col.poH}
                  width={col.barW}
                  height={col.poH}
                  rx={2}
                  fill={PO}
                  opacity={opacity}
                />
                <text
                  x={col.center}
                  y={height - 28}
                  textAnchor="middle"
                  className="fill-muted text-[9px]"
                  transform={`rotate(-35 ${col.center} ${height - 28})`}
                >
                  {col.label}
                </text>
              </g>
            );
          })}
        </svg>
        <ChartTooltip
          model={{
            open: Boolean(active),
            title: active ? active.row.description || active.row.upc : "",
            series: active
              ? [
                  { id: "hand", label: "Weeks on hand", color: HAND, value: formatWeeks(active.row.weeksOnHand) },
                  { id: "po", label: "Weeks on PO", color: PO, value: formatWeeks(active.row.weeksOnPo) },
                  { id: "qty", label: "Units", value: `${formatQty(active.row.qtyOnHand)} on hand · ${formatQty(active.row.qtyOnPo)} on PO` },
                ]
              : [],
          }}
          anchorX={anchor?.x ?? null}
          anchorY={anchor?.y ?? null}
        />
      </ChartFrame>
      <ul className="mt-3 divide-y divide-line text-xs text-muted">
        {rows.map((row) => (
          <li key={`${row.dcCode}-${row.upc}-qty`} className="flex justify-between gap-3 py-1.5">
            <span className="font-medium text-heading">{row.description || row.upc}</span>
            <span>
              {formatQty(row.qtyOnHand)} on hand · {formatQty(row.qtyOnPo)} on PO
            </span>
          </li>
        ))}
      </ul>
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
          <g
            key={point.capturedAt}
            className="cursor-pointer"
            onPointerEnter={() => focus.focusBucket(index, "pointer")}
            onFocus={() => focus.focusBucket(index, "keyboard")}
            tabIndex={0}
            role="button"
            aria-label={`${point.capturedAt}, ${point.weeksOnHand} weeks on hand, ${point.weeksOnPo} weeks on PO`}
          >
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
  return `${new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 }).format(value)} wks`;
}