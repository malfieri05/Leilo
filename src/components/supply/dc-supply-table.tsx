"use client";

import { useMemo, useState } from "react";
import { InfoTip } from "@/components/info-tip";
import { compareStockSkus } from "@/lib/kehe-stock-labels";
import { DC_FLAG_LABELS, type DcFlag, type DcSkuRow } from "@/lib/supply/dc-supply";
import { formatDcWeeks, formatShortDay, formatWeekly } from "@/lib/supply/dc-supply-format";
import { DC_SUPPLY_TIPS } from "@/lib/supply/dc-supply-tips";

type SortKey =
  | "dc"
  | "sku"
  | "onHand"
  | "onPo"
  | "onSalesOrder"
  | "weekly"
  | "arkWeeksOnHand"
  | "arkWeeksOnPo"
  | "nextDelivery"
  | "keheWeeksOnHand"
  | "keheWeeksOnPo"
  | "difference"
  | "confidence"
  | "estimated";

const FLAG_ORDER: DcFlag[] = ["runs-out", "discontinuation", "no-movement-30", "no-movement", "data-error", "kehe-off"];

const COLUMNS: { key: SortKey; label: string; tip: string; numeric?: boolean }[] = [
  { key: "dc", label: "DC", tip: DC_SUPPLY_TIPS.dc },
  { key: "sku", label: "SKU", tip: DC_SUPPLY_TIPS.sku },
  { key: "onHand", label: "On hand", tip: DC_SUPPLY_TIPS.onHand, numeric: true },
  { key: "onPo", label: "On PO", tip: DC_SUPPLY_TIPS.onPo, numeric: true },
  { key: "onSalesOrder", label: "On sales order", tip: DC_SUPPLY_TIPS.onSalesOrder, numeric: true },
  { key: "weekly", label: "ARK weekly movement", tip: DC_SUPPLY_TIPS.weekly, numeric: true },
  { key: "arkWeeksOnHand", label: "ARK wks on hand", tip: DC_SUPPLY_TIPS.arkWeeksOnHand, numeric: true },
  { key: "arkWeeksOnPo", label: "ARK wks on PO", tip: DC_SUPPLY_TIPS.arkWeeksOnPo, numeric: true },
  { key: "nextDelivery", label: "Next delivery expected", tip: DC_SUPPLY_TIPS.nextDelivery },
  { key: "keheWeeksOnHand", label: "KEHE wks on hand", tip: DC_SUPPLY_TIPS.keheWeeksOnHand, numeric: true },
  { key: "keheWeeksOnPo", label: "KEHE wks on PO", tip: DC_SUPPLY_TIPS.keheWeeksOnPo, numeric: true },
  { key: "difference", label: "Difference", tip: DC_SUPPLY_TIPS.difference, numeric: true },
  { key: "confidence", label: "Confidence", tip: DC_SUPPLY_TIPS.confidence },
  { key: "estimated", label: "Estimated", tip: DC_SUPPLY_TIPS.estimated, numeric: true },
];

/** Every DC × SKU row of the newest report: sortable, filterable by DC, SKU and flag. */
export function DcSupplyTable({ rows, historyStart }: { rows: DcSkuRow[]; historyStart: string | null }) {
  const [dc, setDc] = useState("");
  const [sku, setSku] = useState("");
  const [flag, setFlag] = useState("");
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "arkWeeksOnHand", dir: 1 });

  const dcs = useMemo(() => uniqueSorted(rows.map((row) => [row.dcCode, row.dcLabel] as const), (a, b) => a[1].localeCompare(b[1])), [rows]);
  const skus = useMemo(() => uniqueSorted(rows.map((row) => [row.upc, row.sku] as const), (a, b) => compareStockSkus(a[1], b[1])), [rows]);
  const flags = useMemo(() => FLAG_ORDER.filter((value) => rows.some((row) => row.flags.includes(value))), [rows]);
  const shown = useMemo(() => {
    const filtered = rows.filter(
      (row) =>
        (!dc || row.dcCode === dc) &&
        (!sku || row.upc === sku) &&
        (!flag || (flag === "red" || flag === "amber" ? row.level === flag : row.flags.includes(flag as DcFlag))),
    );
    return [...filtered].sort((a, b) => compare(a, b, sort.key) * sort.dir || a.dcLabel.localeCompare(b.dcLabel) || compareStockSkus(a.sku, b.sku));
  }, [rows, dc, sku, flag, sort]);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3 text-sm text-muted">
        <Filter label="DC" value={dc} onChange={setDc} options={dcs.map(([value, label]) => ({ value, label }))} all="All DCs" />
        <Filter label="SKU" value={sku} onChange={setSku} options={skus.map(([value, label]) => ({ value, label }))} all="All SKUs" />
        <Filter
          label="Flag"
          value={flag}
          onChange={setFlag}
          all="All rows"
          options={[
            { value: "red", label: "Under 2 ARK wks on hand" },
            { value: "amber", label: "2 to 4 ARK wks on hand" },
            ...flags.map((value) => ({ value, label: DC_FLAG_LABELS[value] })),
          ]}
        />
        <span className="text-xs">
          {shown.length.toLocaleString("en-US")} of {rows.length.toLocaleString("en-US")} DC × SKU rows
        </span>
      </div>
      <div className="overflow-x-auto">
        <table className="data-table w-full min-w-[1320px] text-left text-sm">
          <thead>
            <tr>
              {COLUMNS.map((column) => (
                <th
                  key={column.key}
                  scope="col"
                  className={column.numeric ? "text-right" : undefined}
                  aria-sort={sort.key === column.key ? (sort.dir === 1 ? "ascending" : "descending") : "none"}
                >
                  <span className={`inline-flex items-center gap-1 ${column.numeric ? "justify-end" : ""}`}>
                    <button
                      type="button"
                      className="font-semibold hover:text-heading"
                      onClick={() =>
                        setSort((current) => ({ key: column.key, dir: current.key === column.key ? (current.dir === 1 ? -1 : 1) : 1 }))
                      }
                    >
                      {column.label}
                      {sort.key === column.key ? (sort.dir === 1 ? " ↑" : " ↓") : ""}
                    </button>
                    <InfoTip text={column.tip} ariaLabel={`About ${column.label}`} />
                  </span>
                </th>
              ))}
              <th scope="col">
                <span className="inline-flex items-center gap-1">
                  Flags
                  <InfoTip text={DC_SUPPLY_TIPS.flags} ariaLabel="About Flags" />
                </span>
              </th>
            </tr>
          </thead>
          <tbody>
            {shown.map((row) => (
              <tr key={`${row.dcCode}-${row.upc}`}>
                <td className="whitespace-nowrap text-heading">{row.dcLabel}</td>
                <td className="whitespace-nowrap">
                  <span className="block text-heading">{row.sku}</span>
                  <span className="block text-xs text-muted">UPC {row.upc}</span>
                </td>
                <td className="text-right tabular-nums">{row.onHand.toLocaleString("en-US")}</td>
                <td className="text-right tabular-nums">{row.onPo.toLocaleString("en-US")}</td>
                <td className="text-right tabular-nums">{row.onSalesOrder.toLocaleString("en-US")}</td>
                <td className="text-right tabular-nums">{formatWeekly(row.weekly)}</td>
                <td className="text-right">
                  <span className={`badge tabular-nums ${levelBadge(row.level)}`}>{formatDcWeeks(row.arkWeeksOnHand)}</span>
                </td>
                <td className="text-right tabular-nums">{formatDcWeeks(row.arkWeeksOnPo)}</td>
                <td className="whitespace-nowrap">
                  {row.nextDelivery ? (
                    <>
                      <span className={`block ${row.runsOutBeforeDelivery ? "font-semibold text-hibiscus" : "text-heading"}`}>
                        {formatWindow(row.nextDelivery.from, row.nextDelivery.to)}
                      </span>
                      <span className="block text-xs text-muted">
                        {row.nextDelivery.poName} · {Math.round(row.nextDelivery.units).toLocaleString("en-US")} units
                        {row.openPos.length > 1 ? ` · +${row.openPos.length - 1} more` : ""}
                      </span>
                    </>
                  ) : (
                    <span className="text-muted">None on order</span>
                  )}
                </td>
                <td className="text-right tabular-nums">{row.keheWeeksOnHand == null ? "Ignored" : formatDcWeeks(row.keheWeeksOnHand)}</td>
                <td className="text-right tabular-nums">{row.keheWeeksOnPo == null ? "Ignored" : formatDcWeeks(row.keheWeeksOnPo)}</td>
                <td className="text-right tabular-nums">{formatDifference(row.difference)}</td>
                <td title={`${row.validIntervals} measured intervals, ${row.estimatedIntervals} estimated, ${row.skippedIntervals} skipped`}>
                  {row.confidence}
                </td>
                <td className="text-right tabular-nums">{row.estimatedIntervals}</td>
                <td>
                  <span className="flex flex-wrap gap-1">
                    {row.flags.length === 0 ? <span className="text-muted">—</span> : null}
                    {orderedFlags(row).map((value) => (
                      <span key={value} className={`badge whitespace-nowrap ${flagBadge(value)}`} title={flagTitle(row, value, historyStart)}>
                        {flagText(row, value)}
                      </span>
                    ))}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Filter({
  label,
  value,
  onChange,
  options,
  all,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
  all: string;
}) {
  return (
    <label className="flex items-center gap-2">
      {label}
      <select value={value} onChange={(event) => onChange(event.target.value)} className="rounded-full border border-line bg-paper px-3 py-1 text-heading">
        <option value="">{all}</option>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function orderedFlags(row: DcSkuRow) {
  // "No movement" says the streak itself; the 30+ and 90+ labels replace it rather than repeat it.
  const shown = row.flags.filter((value) => {
    if (value === "no-movement") return !row.flags.includes("no-movement-30");
    if (value === "no-movement-30") return !row.flags.includes("discontinuation");
    return true;
  });
  return FLAG_ORDER.filter((value) => shown.includes(value));
}

function flagText(row: DcSkuRow, value: DcFlag) {
  if ((value === "no-movement" || value === "no-movement-30" || value === "discontinuation") && row.streak) {
    return `${DC_FLAG_LABELS[value]} · ${row.streak.atLeast ? "since at least" : "since"} ${formatShortDay(row.streak.since)}`;
  }
  return DC_FLAG_LABELS[value];
}

function flagTitle(row: DcSkuRow, value: DcFlag, historyStart: string | null) {
  if (value === "data-error") return "Weeks on Hand equals Quantity On Hand: KEHE copied the quantity, so KEHE's weeks are ignored.";
  if (value === "kehe-off") return "ARK and KEHE weeks on hand differ by more than 30%, with High or Medium confidence.";
  if (value === "runs-out" && row.nextDelivery) {
    return `ARK weeks on hand (${formatDcWeeks(row.arkWeeksOnHand)}) end before ${row.nextDelivery.poName} is expected (${formatWindow(row.nextDelivery.from, row.nextDelivery.to)}).`;
  }
  if (!row.streak) return DC_FLAG_LABELS[value];
  const start = row.streak.atLeast && historyStart ? ` History starts ${formatShortDay(historyStart)}, so it may be longer.` : "";
  return `No movement for ${row.streak.days} days, since ${formatShortDay(row.streak.since)}.${start}`;
}

function flagBadge(value: DcFlag) {
  if (value === "discontinuation" || value === "runs-out") return "badge-bad";
  if (value === "data-error" || value === "no-movement-30") return "badge-warning";
  return "badge-neutral";
}

function levelBadge(level: DcSkuRow["level"]) {
  if (level === "red") return "badge-bad";
  if (level === "amber") return "badge-warning";
  return "badge-neutral";
}

/** "Jan 6 to Jan 20", or one day. */
export function formatWindow(from: string, to: string) {
  return from === to ? formatShortDay(from) : `${formatShortDay(from)} to ${formatShortDay(to)}`;
}

function formatDifference(value: number | null) {
  if (value == null) return "—";
  const rounded = Math.round(value * 10) / 10;
  if (rounded === 0) return "0.0";
  return `${rounded > 0 ? "+" : "−"}${Math.abs(rounded).toFixed(1)}`;
}

const CONFIDENCE_RANK = { High: 0, Medium: 1, Low: 2 } as const;

function numeric(value: number | "no-movement" | null) {
  return typeof value === "number" ? value : Number.POSITIVE_INFINITY;
}

function compare(a: DcSkuRow, b: DcSkuRow, key: SortKey) {
  switch (key) {
    case "dc":
      return a.dcLabel.localeCompare(b.dcLabel);
    case "sku":
      return compareStockSkus(a.sku, b.sku);
    case "estimated":
      return a.estimatedIntervals - b.estimatedIntervals;
    case "nextDelivery":
      return (a.nextDelivery?.from ?? "9999").localeCompare(b.nextDelivery?.from ?? "9999");
    case "confidence":
      return CONFIDENCE_RANK[a.confidence] - CONFIDENCE_RANK[b.confidence];
    case "weekly":
      return (a.weekly ?? -1) - (b.weekly ?? -1);
    case "difference":
      return (a.difference ?? Number.POSITIVE_INFINITY) - (b.difference ?? Number.POSITIVE_INFINITY);
    case "keheWeeksOnHand":
    case "keheWeeksOnPo":
      return (a[key] ?? Number.POSITIVE_INFINITY) - (b[key] ?? Number.POSITIVE_INFINITY);
    case "arkWeeksOnHand":
    case "arkWeeksOnPo": {
      const left = numeric(a[key]);
      const right = numeric(b[key]);
      return left === right ? 0 : left - right;
    }
    default:
      return a[key] - b[key];
  }
}

function uniqueSorted<T extends readonly [string, string]>(items: T[], order: (a: T, b: T) => number) {
  const byKey = new Map<string, T>();
  for (const item of items) byKey.set(item[0], item);
  return [...byKey.values()].sort(order);
}
