"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { InfoTip } from "@/components/info-tip";
import { PageNote } from "@/components/page-note";
import { Panel } from "@/components/panel";
import type { SkuOverview } from "@/lib/sources/sku-overview";
import { FORMAT_LABELS, filledColumns, matchesSku, sortSkus, type SkuCell, type SkuColumn, type SkuSort } from "@/lib/sources/sku-table";
import { restoredView, saveView } from "@/lib/view-restore";

const formats = [
  { id: "all", label: "All packs" },
  { id: "single", label: FORMAT_LABELS.single },
  { id: "four-pack", label: FORMAT_LABELS["four-pack"] },
  { id: "stick", label: FORMAT_LABELS.stick },
] as const;

const SKU_VIEW = "sku-filters";

type SkuFilters = { category: string; format: (typeof formats)[number]["id"]; search: string; sort?: SkuSort | null };

const CASE_MATH =
  "A 4-pack case is 24 cans and a single-can case is 12. When a sales file has no dollars, KEHE counts $2.66 a can and DSD counts $2.99 a can or $1.50 a stick. This table shows the prices on the price list.";

const FIELD = "h-8 rounded-[10px] border border-line bg-paper px-2.5 text-xs";

export function SkusView({
  report,
  initialSearch = "",
}: {
  report: Extract<SkuOverview, { state: "ready" }>;
  /** From ?q= (global search opens a SKU this way). */
  initialSearch?: string;
}) {
  // Back returns to the same filters; a search from the URL wins.
  const [saved] = useState(() => restoredView<SkuFilters>(SKU_VIEW));
  const [category, setCategory] = useState(saved?.category ?? "all");
  const [format, setFormat] = useState<(typeof formats)[number]["id"]>(saved?.format ?? "all");
  const [search, setSearch] = useState(initialSearch || saved?.search || "");
  const [sort, setSort] = useState<SkuSort | null>(saved?.sort ?? null);
  useEffect(() => saveView<SkuFilters>(SKU_VIEW, { category, format, search, sort }), [category, format, search, sort]);

  const columns = useMemo(() => filledColumns(report.rows), [report.rows]);
  const rows = useMemo(
    () =>
      sortSkus(
        report.rows.filter(
          (row) =>
            (category === "all" || row.category === category) && (format === "all" || row.format === format) && matchesSku(row, search),
        ),
        sort,
      ),
    [report.rows, category, format, search, sort],
  );

  const toggle = (column: SkuColumn) =>
    setSort((current) => {
      const first = column.kind === "text" ? "asc" : "desc";
      if (current?.key !== column.key) return { key: column.key, dir: first };
      return { key: column.key, dir: current.dir === "asc" ? "desc" : "asc" };
    });

  const total = report.rows.length;
  return (
    <>
      <PageNote>
        {report.effectiveDate ? `Pricelist effective ${report.effectiveDate}. ` : "No effective date on the latest file. "}
        Upload a new CSV on <Link href="/sources">Sources</Link>.{" "}
        {report.sheetLink ? (
          <a href={report.sheetLink}>Open the master sheet</a>
        ) : (
          "The Google Sheet id is not set, so this tab reads the uploaded file."
        )}
      </PageNote>

      <Panel title="SKU list" infoTip={CASE_MATH} action={rows.length === total ? `${total} SKUs` : `${rows.length} of ${total} SKUs`}>
        <div className="mb-3 flex flex-wrap gap-2">
          <input
            type="search"
            aria-label="Search SKUs"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search name, UPC, GTIN or KEHE number"
            className={`${FIELD} min-w-48 max-w-sm flex-1`}
          />
          <select aria-label="Type" value={category} onChange={(event) => setCategory(event.target.value)} className={FIELD}>
            <option value="all">All types</option>
            {report.summary.byCategory.map((item) => (
              <option key={item.category} value={item.category}>
                {item.category} ({item.count})
              </option>
            ))}
          </select>
          <select
            aria-label="Pack"
            value={format}
            onChange={(event) => setFormat(event.target.value as (typeof formats)[number]["id"])}
            className={FIELD}
          >
            {formats.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </select>
        </div>
        {rows.length === 0 ? (
          <p className="text-sm text-muted">{total === 0 ? "Upload the master pricelist on Sources." : "No SKUs match those filters."}</p>
        ) : (
          <div className="ark-scroll-panel sku-sheet" tabIndex={0} role="region" aria-label="SKU list, scrolls sideways">
            <table>
              <thead>
                <tr>
                  {columns.map((column) => {
                    const active = sort?.key === column.key;
                    return (
                      <th
                        key={column.key}
                        scope="col"
                        className={column.kind === "text" ? "" : "num"}
                        aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}
                      >
                        <span className="inline-flex items-center gap-1">
                          <button type="button" className="hover:text-heading" title={`Sort by ${column.label}`} onClick={() => toggle(column)}>
                            {column.label}
                            {active ? (sort.dir === "asc" ? " ↑" : " ↓") : ""}
                          </button>
                          {column.tip ? <InfoTip text={column.tip} ariaLabel={`About ${column.label}`} /> : null}
                        </span>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.catalogKey}>
                    {columns.map((column, index) =>
                      index === 0 ? (
                        <th key={column.key} scope="row">
                          {column.value(row)}
                        </th>
                      ) : (
                        <td key={column.key} className={column.kind === "text" ? "" : "num"}>
                          {show(column, column.value(row))}
                        </td>
                      ),
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </>
  );
}

const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

function show(column: SkuColumn, value: SkuCell) {
  if (value == null) return <span className="text-muted">—</span>;
  return column.kind === "money" && typeof value === "number" ? dollars.format(value) : value;
}
