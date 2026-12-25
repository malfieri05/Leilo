"use client";

import { useMemo, useState } from "react";
import { compareStockSkus } from "@/lib/kehe-stock-labels";
import { AMBER_UP_TO_WEEKS, RED_UNDER_WEEKS } from "@/lib/supply/dc-movement";
import { dcBars, type DcBar, type DcSkuRow, type DcSupplyReport } from "@/lib/supply/dc-supply";
import { formatDcWeeks, formatShortDay as shortDay } from "@/lib/supply/dc-supply-format";

// Checked with the dataviz palette validator: light #0369a1 / #38bdf8 on white, dark #1b6ca3 / #3aa2d8 on #121a2c.
const ON_HAND = "bg-[#0369a1] dark:bg-[#1b6ca3]";
const ON_PO = "bg-[#38bdf8] dark:bg-[#3aa2d8]";
const RED_LINE = "#dc2626";
const AMBER_LINE = "#d97706";
const AXIS_CAP = 20;
/** Label, bar and value in one row from sm up; on a phone the value sits beside the label and the bar spans below. */
const ROW = "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1 sm:grid-cols-[10rem_minmax(0,1fr)_8.5rem]";
const TRACK_CELL = "col-span-2 sm:order-2 sm:col-span-1";
const VALUE_CELL = "text-right sm:order-3";

/** "Weeks of supply by DC": ARK weeks on hand stacked with weeks on PO, KEHE's own total as a marker. */
export function DcSupplyChart({ report }: { report: Pick<DcSupplyReport, "rows" | "dcTotals"> }) {
  const [upc, setUpc] = useState<string>("");
  const [openDc, setOpenDc] = useState<string | null>(null);
  const skus = useMemo(() => skuOptions(report.rows), [report.rows]);
  const bars = useMemo(() => dcBars(report, upc || null), [report, upc]);
  const axisMax = axisFor(bars.flatMap((bar) => [stackWeeks(bar), bar.keheTotalWeeks ?? 0]));
  const ticks = Array.from({ length: Math.floor(axisMax / 2) + 1 }, (_, index) => index * 2);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="flex items-center gap-2 text-sm text-muted">
          SKU
          <select
            value={upc}
            onChange={(event) => {
              setUpc(event.target.value);
              setOpenDc(null);
            }}
            className="rounded-full border border-line bg-paper px-3 py-1 text-heading"
          >
            <option value="">All SKUs</option>
            {skus.map((sku) => (
              <option key={sku.upc} value={sku.upc}>
                {sku.sku}
              </option>
            ))}
          </select>
        </label>
        <Legend />
      </div>
      <div className="flex flex-col gap-1" role="list" aria-label="Weeks of supply by DC">
        <AxisRow axisMax={axisMax} ticks={ticks} />
        {bars.map((bar) => {
          const open = openDc === bar.dcCode && !upc;
          return (
            <div key={bar.dcCode} role="listitem">
              <button
                type="button"
                onClick={() => setOpenDc(open ? null : bar.dcCode)}
                disabled={Boolean(upc)}
                aria-expanded={upc ? undefined : open}
                className={`${ROW} w-full rounded-md px-1 py-1 text-left enabled:hover:bg-heading/[0.04]`}
                title={barTitle(bar.dcLabel, bar)}
              >
                <span className="truncate text-xs font-semibold text-heading">
                  {upc ? null : <span className="mr-1 inline-block w-3 text-muted">{open ? "−" : "+"}</span>}
                  {bar.dcLabel}
                </span>
                <BarValue bar={bar} />
                <BarTrack bar={bar} axisMax={axisMax} ticks={ticks} />
              </button>
              {open ? <SkuBreakdown rows={report.rows.filter((row) => row.dcCode === bar.dcCode)} axisMax={axisMax} ticks={ticks} /> : null}
            </div>
          );
        })}
      </div>
      <p className="text-xs text-muted">
        {upc ? "Pick All SKUs to open a DC's SKUs." : "Click a DC to see its SKUs."} The red and amber lines use weeks on hand
        only: stock on PO does not hide a shortage. Bars past {axisMax} weeks are cut off; the number shows the full value.
      </p>
    </div>
  );
}

function SkuBreakdown({ rows, axisMax, ticks }: { rows: DcSkuRow[]; axisMax: number; ticks: number[] }) {
  const sorted = [...rows].sort((a, b) => compareStockSkus(a.sku, b.sku));
  return (
    <div className="mb-2 ml-4 flex flex-col gap-0.5 border-l border-line pl-2">
      {sorted.map((row) => {
        const bar: DcBar = {
          dcCode: row.dcCode,
          dcLabel: row.sku,
          onHand: row.onHand,
          onPo: row.onPo,
          weekly: row.weekly ?? 0,
          arkWeeksOnHand: row.arkWeeksOnHand,
          arkWeeksOnPo: row.arkWeeksOnPo,
          keheTotalWeeks: row.keheWeeksOnHand == null ? null : row.keheWeeksOnHand + (row.keheWeeksOnPo ?? 0),
          level: row.level,
          openPos: row.openPos.map((po) => ({ ...po, sku: row.sku })),
        };
        return (
          <div
            key={row.upc}
            className={`${ROW} py-0.5 sm:grid-cols-[9.5rem_minmax(0,1fr)_8.5rem]`}
            title={barTitle(`${row.dcLabel} · ${row.sku}`, bar, false)}
          >
            <span className="truncate text-[11px] text-muted">{row.sku}</span>
            <BarValue bar={bar} />
            <BarTrack bar={bar} axisMax={axisMax} ticks={ticks} compact />
          </div>
        );
      })}
    </div>
  );
}

function BarValue({ bar }: { bar: DcBar }) {
  const valueText =
    typeof bar.arkWeeksOnHand === "number"
      ? `${formatDcWeeks(bar.arkWeeksOnHand)} OH · ${formatDcWeeks(bar.arkWeeksOnPo)} PO`
      : formatDcWeeks(bar.arkWeeksOnHand);
  return <span className={`${VALUE_CELL} whitespace-nowrap text-[11px] tabular-nums ${levelText(bar.level)}`}>{valueText}</span>;
}

function BarTrack({ bar, axisMax, ticks, compact = false }: { bar: DcBar; axisMax: number; ticks: number[]; compact?: boolean }) {
  const hand = typeof bar.arkWeeksOnHand === "number" ? bar.arkWeeksOnHand : 0;
  const po = typeof bar.arkWeeksOnPo === "number" ? bar.arkWeeksOnPo : 0;
  const handPct = (Math.min(hand, axisMax) / axisMax) * 100;
  const poPct = (Math.min(po, Math.max(axisMax - hand, 0)) / axisMax) * 100;
  const marker = bar.keheTotalWeeks;
  return (
      <span className={`${TRACK_CELL} relative block ${compact ? "h-3.5" : "h-5"}`}>
        {ticks.map((tick) => (
          <span
            key={tick}
            className="absolute inset-y-0 border-l border-[color:var(--gridline)]"
            style={{ left: `${(tick / axisMax) * 100}%` }}
            aria-hidden
          />
        ))}
        <span className="absolute inset-y-0 left-0 flex overflow-hidden rounded-r" style={{ width: `${Math.min(handPct + poPct, 100)}%` }}>
          <span className={`h-full ${ON_HAND}`} style={{ width: `${handPct + poPct > 0 ? (handPct / (handPct + poPct)) * 100 : 0}%` }} />
          <span className={`h-full ${ON_PO}`} style={{ width: `${handPct + poPct > 0 ? (poPct / (handPct + poPct)) * 100 : 0}%` }} />
        </span>
        <RefLine weeks={RED_UNDER_WEEKS} axisMax={axisMax} color={RED_LINE} />
        <RefLine weeks={AMBER_UP_TO_WEEKS} axisMax={axisMax} color={AMBER_LINE} />
        {marker != null ? (
          <span
            className="absolute top-1/2 z-10 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rotate-45 border border-paper bg-heading"
            style={{ left: `${(Math.min(marker, axisMax) / axisMax) * 100}%` }}
            aria-hidden
          />
        ) : null}
      </span>
  );
}

function RefLine({ weeks, axisMax, color }: { weeks: number; axisMax: number; color: string }) {
  return (
    <span
      className="absolute inset-y-[-2px] z-10 border-l-2 border-dashed"
      style={{ left: `${(weeks / axisMax) * 100}%`, borderColor: color }}
      aria-hidden
    />
  );
}

function AxisRow({ axisMax, ticks }: { axisMax: number; ticks: number[] }) {
  return (
    <div className={`${ROW} px-1`} aria-hidden>
      <span className="text-[11px] text-muted">Weeks</span>
      <span className={`${VALUE_CELL} text-[10px] text-muted`}>ARK weeks</span>
        <span className={`${TRACK_CELL} relative h-4`}>
          {ticks.map((tick) => (
            <span
              key={tick}
              className="absolute -translate-x-1/2 text-[10px] tabular-nums text-muted"
              style={{ left: `${(tick / axisMax) * 100}%` }}
            >
              {tick}
            </span>
          ))}
        </span>
    </div>
  );
}

function Legend() {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-muted">
      <li className="flex items-center gap-1.5">
        <span className={`inline-block h-3 w-3 rounded-sm ${ON_HAND}`} />
        ARK weeks on hand
      </li>
      <li className="flex items-center gap-1.5">
        <span className={`inline-block h-3 w-3 rounded-sm ${ON_PO}`} />
        ARK weeks on PO
      </li>
      <li className="flex items-center gap-1.5">
        <span className="inline-block h-2.5 w-2.5 rotate-45 bg-heading" />
        KEHE total weeks
      </li>
      <li className="flex items-center gap-1.5">
        <span className="inline-block h-3 border-l-2 border-dashed" style={{ borderColor: RED_LINE }} />2 weeks
      </li>
      <li className="flex items-center gap-1.5">
        <span className="inline-block h-3 border-l-2 border-dashed" style={{ borderColor: AMBER_LINE }} />4 weeks
      </li>
    </ul>
  );
}

function skuOptions(rows: DcSkuRow[]) {
  const byUpc = new Map<string, string>();
  for (const row of rows) byUpc.set(row.upc, row.sku);
  return [...byUpc.entries()].map(([upc, sku]) => ({ upc, sku })).sort((a, b) => compareStockSkus(a.sku, b.sku));
}

function stackWeeks(bar: DcBar) {
  const hand = typeof bar.arkWeeksOnHand === "number" ? bar.arkWeeksOnHand : 0;
  const po = typeof bar.arkWeeksOnPo === "number" ? bar.arkWeeksOnPo : 0;
  return hand + po;
}

function axisFor(values: number[]) {
  const top = Math.max(8, ...values.filter(Number.isFinite));
  return Math.min(AXIS_CAP, Math.ceil(top / 2) * 2);
}

function levelText(level: DcBar["level"]) {
  if (level === "red") return "font-semibold text-hibiscus";
  if (level === "amber") return "font-semibold text-[#b45309] dark:text-[#f59e0b]";
  return "text-muted";
}

/** One entry per PO: its units (per SKU on a DC bar) and expected arrival window. */
function openPoText(openPos: NonNullable<DcBar["openPos"]>, showSku: boolean) {
  const byPo = new Map<string, typeof openPos>();
  for (const po of openPos) byPo.set(po.poName, [...(byPo.get(po.poName) ?? []), po]);
  return [...byPo.entries()]
    .map(([name, lines]) => {
      const units = showSku
        ? lines.map((line) => `${line.sku} ${Math.round(line.units).toLocaleString("en-US")}`).join(", ")
        : `${Math.round(lines[0]!.units).toLocaleString("en-US")} units`;
      return `${name} (${units}), expected ${shortDay(lines[0]!.from)} to ${shortDay(lines[0]!.to)}`;
    })
    .join("; ");
}

function barTitle(label: string, bar: DcBar, showSku = true) {
  const kehe = bar.keheTotalWeeks == null ? "no KEHE weeks (KEHE data error or no subtotal)" : `KEHE total ${formatDcWeeks(bar.keheTotalWeeks)}`;
  const open = bar.openPos?.length ? ` Open HubSpot POs: ${openPoText(bar.openPos, showSku)}.` : " No open HubSpot POs.";
  return `${label}: ${bar.onHand.toLocaleString("en-US")} on hand, ${bar.onPo.toLocaleString("en-US")} on PO, ARK ${Math.round(bar.weekly * 10) / 10} units a week. ARK weeks on hand ${formatDcWeeks(bar.arkWeeksOnHand)}, on PO ${formatDcWeeks(bar.arkWeeksOnPo)}; ${kehe}.${open}`;
}
