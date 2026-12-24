"use client";

import { useMemo, useState } from "react";
import { compareStockSkus, shortStockSkuName, stockDcLabel } from "@/lib/kehe-stock-labels";
import type { KeheStockCell } from "@/lib/sources/kehe-overview";

const HAND = "#2fa9e6";
const PO = "#a9dcf3";

export function KeheStockWeeksChart({
  cells,
  mode,
}: {
  cells: KeheStockCell[];
  mode: "dc" | "sku";
}) {
  const skuCells = cells.filter((cell) => cell.upc);
  const skus = useMemo(() => catalogSkus(skuCells), [skuCells]);
  const dcs = useMemo(() => catalogDcs(skuCells), [skuCells]);
  const [sku, setSku] = useState(skus[0]?.upc ?? "");
  const [dc, setDc] = useState(dcs[0]?.code ?? "");
  const activeSku = skus.some((item) => item.upc === sku) ? sku : (skus[0]?.upc ?? "");
  const activeDc = dcs.some((item) => item.code === dc) ? dc : (dcs[0]?.code ?? "");

  const rows =
    mode === "sku"
      ? dcs.map((item) => ({
          key: item.code,
          label: item.label,
          cell: skuCells.find((cell) => cell.dcCode === item.code && cell.upc === activeSku),
        }))
      : skus.map((item) => ({
          key: item.upc,
          label: item.short,
          cell: skuCells.find((cell) => cell.dcCode === activeDc && cell.upc === item.upc),
        }));

  const maxWeeks = Math.max(30, ...rows.map((row) => row.cell?.combinedWeeks ?? 0));
  const axisMax = Math.ceil(maxWeeks / 5) * 5;
  const ticks = Array.from({ length: axisMax / 5 + 1 }, (_, index) => index * 5);

  return (
    <div className="flex flex-col gap-3">
      <label className="flex flex-wrap items-center gap-2 text-sm text-muted">
        {mode === "sku" ? "SKU" : "DC"}
        <select
          value={mode === "sku" ? activeSku : activeDc}
          onChange={(event) => (mode === "sku" ? setSku(event.target.value) : setDc(event.target.value))}
          className="rounded-full border border-line bg-paper px-3 py-1 text-heading"
        >
          {mode === "sku"
            ? skus.map((item) => (
                <option key={item.upc} value={item.upc}>
                  {item.short}
                </option>
              ))
            : dcs.map((item) => (
                <option key={item.code} value={item.code}>
                  {item.label}
                </option>
              ))}
        </select>
      </label>
      <ul className="flex flex-wrap gap-4 text-xs text-muted">
        <li className="flex items-center gap-2">
          <span className="inline-block h-3 w-3 rounded-full" style={{ background: HAND }} />
          Weeks on hand
        </li>
        <li className="flex items-center gap-2">
          <span className="inline-block h-3 w-3 rounded-full" style={{ background: PO }} />
          Weeks on PO
        </li>
      </ul>
      <div className="flex flex-col gap-2">
        {rows.map((row) => {
          const ignored = row.cell?.dataError === true;
          const hand = ignored ? 0 : (row.cell?.weeksOnHand ?? 0);
          const po = ignored ? 0 : (row.cell?.weeksOnPo ?? 0);
          return (
            <div key={row.key} className="grid grid-cols-[9.5rem_minmax(0,1fr)] items-center gap-2 sm:grid-cols-[11.5rem_minmax(0,1fr)]">
              <span className="truncate text-right text-xs text-muted" title={row.label}>
                {row.label}
              </span>
              <div
                className="relative h-5"
                title={
                  ignored
                    ? `${row.label}: KEHE data error. Weeks on Hand equals Quantity On Hand, so KEHE's weeks are ignored.`
                    : row.cell?.noMovement
                      ? `${row.label}: No movement. Units on hand with 0 weeks on hand and 0 weeks on PO.`
                      : row.cell
                        ? `${row.label}: ${formatWeeks(hand)} weeks on hand, ${formatWeeks(po)} weeks on PO`
                    : `${row.label}: inactive`
                }
              >
                {ticks.map((tick) => (
                  <span
                    key={tick}
                    className="absolute inset-y-0 border-l border-[color:var(--gridline)]"
                    style={{ left: `${(tick / axisMax) * 100}%` }}
                    aria-hidden
                  />
                ))}
                {ignored || row.cell?.noMovement ? (
                  <span className="absolute inset-y-0 left-1 flex items-center text-[11px] font-semibold text-muted">
                    {ignored ? "KEHE data error" : "No movement"}
                  </span>
                ) : row.cell ? (
                  <span className="absolute inset-x-0 inset-y-1 flex overflow-hidden rounded-r-md">
                    <span style={{ width: `${(hand / axisMax) * 100}%`, background: HAND }} className="h-full" />
                    <span style={{ width: `${(po / axisMax) * 100}%`, background: PO }} className="h-full" />
                  </span>
                ) : null}
              </div>
            </div>
          );
        })}
        <div className="grid grid-cols-[9.5rem_minmax(0,1fr)] gap-2 sm:grid-cols-[11.5rem_minmax(0,1fr)]">
          <span />
          <div className="relative h-5 text-xs tabular-nums text-muted">
            {ticks.map((tick) => (
              <span key={tick} className="absolute -translate-x-1/2" style={{ left: `${(tick / axisMax) * 100}%` }}>
                {tick}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function catalogSkus(cells: KeheStockCell[]) {
  const byUpc = new Map<string, { upc: string; short: string }>();
  for (const cell of cells) {
    if (byUpc.has(cell.upc)) continue;
    byUpc.set(cell.upc, { upc: cell.upc, short: shortStockSkuName(cell.description || cell.upc) });
  }
  return [...byUpc.values()].sort((a, b) => compareStockSkus(a.short, b.short) || a.short.localeCompare(b.short));
}

function catalogDcs(cells: KeheStockCell[]) {
  const byCode = new Map<string, { code: string; label: string }>();
  for (const cell of cells) {
    if (byCode.has(cell.dcCode)) continue;
    byCode.set(cell.dcCode, { code: cell.dcCode, label: stockDcLabel(cell.dcCode, cell.dcName) });
  }
  return [...byCode.values()].sort((a, b) => a.label.localeCompare(b.label));
}

function formatWeeks(value: number) {
  if (!Number.isFinite(value)) return "—";
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}
