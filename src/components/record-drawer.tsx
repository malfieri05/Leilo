"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { loadMetricRecordsAction } from "@/app/(dashboard)/metric-records-action";
import { channelChip, regionChip } from "@/components/sales-metric-scope";
import { BookmarkStar } from "@/components/bookmarks/bookmark-star";
import { DIRECTORY_STATUS_LABELS } from "@/lib/directory/types";
import { saveCsv } from "@/components/table-csv";
import { sheetsToCsv } from "@/lib/export/format";
import type { ExportColumn, ExportSheet } from "@/lib/export/types";
import { formatMoney } from "@/lib/format/money";
import { hubspotCompanyRecordUrl, hubspotOrderRecordUrl } from "@/lib/hubspot-record-url";
import type {
  CompanyRecord,
  DrawerRecord,
  DrawerResult,
  LocationRecord,
  MetricRecordsRequest,
  OrderRecord,
  SkuRecord,
} from "@/lib/metric-records-model";
import type { ChannelKey, RegionKey } from "@/lib/sources/sales-overview-model";

const PAGE_SIZE = 200;

const COMPANY_COLUMNS: { key: keyof CompanyRecord; header: string; kind: ExportColumn["kind"] }[] = [
  { key: "name", header: "Company name", kind: "text" },
  { key: "industryType", header: "Industry Type", kind: "text" },
  { key: "state", header: "State", kind: "text" },
  { key: "channel", header: "Channel", kind: "text" },
  { key: "lastOrderDate", header: "Last order date", kind: "date" },
  { key: "ytdRevenue", header: "YTD revenue", kind: "money" },
  { key: "owner", header: "Owner", kind: "text" },
];

const ORDER_COLUMNS: { key: keyof OrderRecord; header: string; kind: ExportColumn["kind"] }[] = [
  { key: "orderNumber", header: "Order #", kind: "text" },
  { key: "company", header: "Company", kind: "text" },
  { key: "date", header: "Date", kind: "date" },
  { key: "amount", header: "Amount", kind: "money" },
  { key: "channel", header: "Channel", kind: "text" },
];

const LOCATION_COLUMNS: { key: keyof LocationRecord; header: string; kind: ExportColumn["kind"] }[] = [
  { key: "name", header: "Location", kind: "text" },
  { key: "status", header: "Status", kind: "text" },
  { key: "state", header: "State", kind: "text" },
  { key: "lastOrderDate", header: "Last order date", kind: "date" },
  { key: "orders", header: "Orders in period", kind: "number" },
  { key: "revenue", header: "Revenue", kind: "money" },
  { key: "skus", header: "Can PODs", kind: "number" },
  { key: "mixPods", header: "Kava powder PODs", kind: "number" },
  { key: "extractPods", header: "Kava extract PODs", kind: "number" },
  { key: "flakesPods", header: "Kava flakes PODs", kind: "number" },
];

const SKU_COLUMNS: { key: keyof SkuRecord; header: string; kind: ExportColumn["kind"] }[] = [
  { key: "name", header: "Product", kind: "text" },
  { key: "sku", header: "SKU", kind: "text" },
  { key: "lastOrderDate", header: "Last order date", kind: "date" },
  { key: "locations", header: "Locations carrying it", kind: "number" },
  { key: "revenue", header: "Revenue", kind: "money" },
];

const COLUMNS: Record<DrawerRecord["kind"], { key: string; header: string; kind: ExportColumn["kind"] }[]> = {
  company: COMPANY_COLUMNS,
  order: ORDER_COLUMNS,
  location: LOCATION_COLUMNS,
  sku: SKU_COLUMNS,
};

const FIRST_SORT: Record<DrawerRecord["kind"], { key: string; dir: "asc" | "desc" }> = {
  company: { key: "name", dir: "asc" },
  order: { key: "date", dir: "desc" },
  location: { key: "revenue", dir: "desc" },
  sku: { key: "lastOrderDate", dir: "desc" },
};

const CANS_UNREPORTED = "Carries cans (flavors not reported)";

/** The value as it is shown, sorted, searched, and downloaded. */
function cellValue(row: DrawerRecord, key: string): string | number {
  if (row.kind === "location" && key === "status") {
    return row.status ? DIRECTORY_STATUS_LABELS[row.status] : row.hasOrdered ? "" : "Never ordered";
  }
  if (row.kind === "location" && key === "skus" && row.skus === 0 && row.cansUnreported) return CANS_UNREPORTED;
  const value = (row as unknown as Record<string, string | number | null>)[key];
  return value ?? "";
}

type DrawerSource =
  | {
      request: MetricRecordsRequest;
      tileValue: number;
      tileKind: "count" | "money";
      load?: undefined;
      summary?: undefined;
    }
  | {
      /** Loads the rows itself. */
      load: () => Promise<DrawerResult>;
      /** Line under the title. */
      summary: string;
      request?: undefined;
      tileValue?: undefined;
      tileKind?: undefined;
    };

/** Shows one list for as long as it is mounted. Give it a new `key` to show another. */
export function RecordDrawer({
  request,
  load,
  summary,
  revenueHeader,
  nameHeader,
  hideColumns,
  title,
  tileValue,
  tileKind,
  region,
  periodLabel,
  channel,
  bookmarkable = false,
  onClose,
}: DrawerSource & {
  title: string;
  /** Shows a star that bookmarks the page with this drawer open. Only for drawers kept with saveView. */
  bookmarkable?: boolean;
  /** Names the period on the Revenue column. */
  revenueHeader?: string;
  /** Renames the Location column, for a list of accounts. */
  nameHeader?: string;
  /** Column keys to leave out of the table and the download. */
  hideColumns?: string[];
  region: RegionKey;
  periodLabel: string;
  channel: ChannelKey;
  onClose: () => void;
}) {
  const [rows, setRows] = useState<DrawerRecord[]>([]);
  const [kind, setKind] = useState<DrawerRecord["kind"]>("company");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [sortKey, setSortKey] = useState<string>("name");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [page, setPage] = useState(0);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(() => {
    let cancelled = false;
    const rowsLoading: Promise<DrawerResult> = load ? load() : loadMetricRecordsAction(request);
    rowsLoading
      .then((result) => {
        if (cancelled) return;
        if (!result.ok) {
          setError(result.message);
          setRows([]);
          return;
        }
        setKind(result.kind);
        setRows(result.rows);
        setSortKey(FIRST_SORT[result.kind].key);
        setSortDir(FIRST_SORT[result.kind].dir);
        if (process.env.NODE_ENV === "development" && request) {
          if (tileKind === "count" && result.rows.length !== tileValue) {
            console.warn(
              `Record drawer count mismatch for ${request.metric}: tile ${tileValue}, rows ${result.rows.length}`,
            );
          }
          if (tileKind === "money") {
            const sum = result.rows.reduce((total, row) => total + (row.kind === "order" ? row.amount : 0), 0);
            if (Math.abs(sum - tileValue) > 0.5) {
              console.warn(
                `Record drawer amount mismatch for ${request.metric}: tile ${tileValue}, rows sum ${sum}`,
              );
            }
          }
        }
      })
      .catch(() => {
        if (!cancelled) setError("The list could not be loaded.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // One list per mount, so this runs once. `request` and `load` are new objects on each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const columns = useMemo(
    () =>
      COLUMNS[kind]
        .filter((column) => !hideColumns?.includes(column.key))
        .map((column) =>
          revenueHeader && column.key === "revenue"
            ? { ...column, header: revenueHeader }
            : nameHeader && column.key === "name"
              ? { ...column, header: nameHeader }
              : column,
        ),
    [kind, revenueHeader, nameHeader, hideColumns],
  );
  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const matched = needle
      ? rows.filter((row) =>
          columns.some((column) => String(cellValue(row, column.key)).toLowerCase().includes(needle)),
        )
      : rows;
    const sorted = [...matched].sort((left, right) => {
      const a = cellValue(left, sortKey);
      const b = cellValue(right, sortKey);
      const cmp = typeof a === "number" && typeof b === "number" ? a - b : String(a).localeCompare(String(b));
      return sortDir === "asc" ? cmp : -cmp;
    });
    return sorted;
  }, [rows, query, columns, sortKey, sortDir]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount - 1);
  const visible = filtered.length > PAGE_SIZE ? filtered.slice(safePage * PAGE_SIZE, safePage * PAGE_SIZE + PAGE_SIZE) : filtered;

  function toggleSort(key: string) {
    if (sortKey === key) setSortDir((current) => (current === "asc" ? "desc" : "asc"));
    else {
      setSortKey(key);
      setSortDir("asc");
    }
  }

  function download() {
    const sheet: ExportSheet = {
      name: title,
      columns: columns.map((column) => ({ key: column.key, header: column.header, kind: column.kind })),
      rows: filtered.map((row) => {
        const record: Record<string, string | number | null> = {};
        for (const column of columns) record[column.key] = cellValue(row, column.key);
        return record;
      }),
    };
    saveCsv(title, sheetsToCsv([sheet]));
  }

  return (
    <div className="fixed inset-0 z-[80] flex justify-end">
      <button type="button" className="absolute inset-0 bg-slate-deep/40" aria-label="Close records" onClick={onClose} />
      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby="record-drawer-title"
        className="relative flex h-full w-full flex-col border-l border-line bg-paper shadow-[var(--menu-shadow)] sm:w-[min(calc(100%-4rem),64rem)]"
      >
        <header className="border-b border-line px-4 py-5 sm:px-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 id="record-drawer-title" className="font-display text-[1.625rem] leading-[1.15] text-heading">
                {title}
              </h2>
              <p className="mt-1 text-sm text-muted">
                {summary ?? (tileKind === "money" ? formatMoney(tileValue ?? 0) : (tileValue ?? 0).toLocaleString())}
              </p>
            </div>
            <span className="flex shrink-0 items-center gap-2">
              {bookmarkable ? <BookmarkStar title={title} inDrawer /> : null}
              <button
                type="button"
                aria-label="Close"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-line text-lg leading-none text-muted transition-colors hover:border-heading hover:text-heading"
                onClick={onClose}
              >
                ×
              </button>
            </span>
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <Chip>{regionChip(region)}</Chip>
            <Chip>{periodLabel}</Chip>
            <Chip>{channelChip(channel)}</Chip>
          </div>
          <input
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setPage(0);
            }}
            placeholder="Search"
            className="field mt-4"
          />
        </header>
        <div className="min-h-0 flex-1 overflow-auto px-4 pb-4 sm:px-6">
          {loading ? <p className="pt-4 text-sm text-muted">Loading records…</p> : null}
          {error ? <p className="pt-4 text-sm text-negative">{error}</p> : null}
          {!loading && !error ? (
            <table className="data-table w-full min-w-[44rem] text-left text-sm [&_th]:sticky [&_th]:top-0 [&_th]:z-10 [&_th]:bg-paper [&_th]:pt-4 [&_:is(th,td):first-child]:min-w-[11rem]">
              <thead>
                <tr>
                  {columns.map((column) => (
                    <th key={column.key} className={isNumeric(column.kind) ? "num" : ""}>
                      <button
                        type="button"
                        className={`uppercase transition-colors hover:text-heading ${isNumeric(column.kind) ? "text-right" : "text-left"}`}
                        onClick={() => toggleSort(column.key)}
                      >
                        {column.header}
                        {sortKey === column.key ? (sortDir === "asc" ? " ↑" : " ↓") : ""}
                      </button>
                    </th>
                  ))}
                  {kind === "sku" ? null : <th>HubSpot</th>}
                </tr>
              </thead>
              <tbody>
                {visible.map((row) => (
                  <tr key={row.id}>
                    {columns.map((column) => (
                      <td
                        key={column.key}
                        className={isNumeric(column.kind) ? "num" : column.kind === "date" ? "whitespace-nowrap tabular" : "tabular"}
                      >
                        {(row.kind === "location" || row.kind === "company") && column.key === "name" && recordHref(row) ? (
                          <Link href={recordHref(row)!} className="name-link">
                            {row.name}
                          </Link>
                        ) : row.kind === "order" && column.key === "company" && row.companyHref ? (
                          <Link href={row.companyHref} className="name-link">
                            {row.company || "—"}
                          </Link>
                        ) : column.kind === "money" ? (
                          formatMoney(Number(cellValue(row, column.key)))
                        ) : (
                          String(cellValue(row, column.key)) || "—"
                        )}
                      </td>
                    ))}
                    {row.kind === "sku" ? null : (
                      <td>
                        <HubSpotLink row={row} />
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          ) : null}
        </div>
        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-4 sm:px-6">
          <p className="text-sm text-muted">
            {filtered.length.toLocaleString()} {filtered.length === 1 ? "row" : "rows"}
            {filtered.length > PAGE_SIZE ? ` · page ${safePage + 1} of ${pageCount}` : ""}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {filtered.length > PAGE_SIZE ? (
              <>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={safePage === 0}
                  onClick={() => setPage((current) => Math.max(0, current - 1))}
                >
                  Previous
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={safePage >= pageCount - 1}
                  onClick={() => setPage((current) => current + 1)}
                >
                  Next
                </button>
              </>
            ) : null}
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={download}
              disabled={loading || filtered.length === 0}
            >
              Download this list
            </button>
          </div>
        </footer>
      </aside>
    </div>
  );
}

function isNumeric(kind: ExportColumn["kind"]) {
  return kind === "number" || kind === "money";
}

function Chip({ children }: { children: string }) {
  return <span className="badge badge-neutral">{children}</span>;
}

/** Page a location or company name opens; locations default to their location page. */
function recordHref(row: CompanyRecord | LocationRecord) {
  if (row.kind === "location") return row.href ?? `/locations/${row.id}`;
  return row.href ?? null;
}

function HubSpotLink({ row }: { row: CompanyRecord | OrderRecord | LocationRecord }) {
  const href = row.kind === "order" ? hubspotOrderRecordUrl(row.hubspotId) : hubspotCompanyRecordUrl(row.hubspotId);
  if (!href) return <span className="text-muted">—</span>;
  return (
    <a href={href} target="_blank" rel="noreferrer" className="name-link whitespace-nowrap">
      Open in HubSpot
    </a>
  );
}
