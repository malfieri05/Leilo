"use client";

import { useMemo, useState } from "react";
import { SlideToggle } from "@/components/slide-toggle";
import type { KeheStockCell } from "@/lib/sources/kehe-overview";
import type { StockHistorySeries } from "@/lib/sources/kehe-stock-history";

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
  if (rows.length === 0) return <p className="text-sm text-muted">No SKU rows in this DC.</p>;
  const width = 720;
  const height = 220;
  const plot = { left: 36, right: 12, top: 16, bottom: 64 };
  const max = Math.max(...rows.flatMap((row) => [row.weeksOnHand, row.weeksOnPo]), 1);
  const innerW = width - plot.left - plot.right;
  const innerH = height - plot.top - plot.bottom;
  const slot = innerW / rows.length;
  return (
    <div>
      <p className="mb-2 text-xs text-muted">Latest pull. Each SKU shows weeks on hand and weeks on PO. Inventory units are in the caption.</p>
      <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full" role="img">
        {rows.map((row, index) => {
          const center = plot.left + slot * index + slot / 2;
          const barW = Math.min(14, slot * 0.28);
          const handH = (row.weeksOnHand / max) * innerH;
          const poH = (row.weeksOnPo / max) * innerH;
          const base = plot.top + innerH;
          const label = (row.description || row.upc).slice(0, 14);
          return (
            <g key={`${row.dcCode}-${row.upc}`}>
              <rect x={center - barW - 1} y={base - handH} width={barW} height={handH} className="fill-lagoon" />
              <rect x={center + 1} y={base - poH} width={barW} height={poH} className="fill-heading" />
              <text x={center} y={height - 28} textAnchor="middle" className="fill-muted text-[9px]" transform={`rotate(-35 ${center} ${height - 28})`}>
                {label}
              </text>
            </g>
          );
        })}
      </svg>
      <ul className="mt-2 flex flex-wrap gap-4 text-xs text-muted">
        <li className="flex items-center gap-2"><span className="inline-block h-2.5 w-2.5 rounded-full bg-lagoon" /> Weeks on hand</li>
        <li className="flex items-center gap-2"><span className="inline-block h-2.5 w-2.5 rounded-full bg-heading" /> Weeks on PO</li>
      </ul>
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
  const width = 720;
  const height = 180;
  const plot = { left: 36, right: 12, top: 12, bottom: 28 };
  const max = Math.max(...series.points.flatMap((point) => [point.weeksOnHand, point.weeksOnPo]), 1);
  const innerW = width - plot.left - plot.right;
  const innerH = height - plot.top - plot.bottom;
  const x = (index: number) => plot.left + (series.points.length === 1 ? innerW / 2 : (innerW * index) / (series.points.length - 1));
  const y = (value: number) => plot.top + innerH - (value / max) * innerH;
  const path = (key: "weeksOnHand" | "weeksOnPo") =>
    series.points.map((point, index) => `${index === 0 ? "M" : "L"} ${x(index)} ${y(point[key])}`).join(" ");
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full" role="img" aria-label={`${series.label} weeks over stock pulls`}>
      <path d={path("weeksOnHand")} fill="none" className="stroke-lagoon" strokeWidth={2} />
      <path d={path("weeksOnPo")} fill="none" className="stroke-heading" strokeWidth={2} />
      {series.points.map((point, index) => (
        <text key={point.capturedAt} x={x(index)} y={height - 8} textAnchor="middle" className="fill-muted text-[9px]">
          {point.capturedAt.slice(5, 10)}
        </text>
      ))}
    </svg>
  );
}

function formatQty(value: number) {
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(value);
}
