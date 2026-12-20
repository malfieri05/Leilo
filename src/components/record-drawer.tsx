"use client";

import { useEffect, useMemo, useState } from "react";
import { loadMetricRecordsAction } from "@/app/(dashboard)/metric-records-action";
import { channelChip, regionChip } from "@/components/sales-metric-scope";
import { downloadBlob, localDateStamp, sheetsToCsv } from "@/lib/export/format";
import type { ExportColumn, ExportSheet } from "@/lib/export/types";
import { formatMoney } from "@/lib/format/money";
import { hubspotCompanyRecordUrl, hubspotOrderRecordUrl } from "@/lib/hubspot-record-url";
import type { CompanyRecord, MetricRecordsRequest, OrderRecord } from "@/lib/metric-records-model";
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

export function RecordDrawer({
  request,
  title,
  tileValue,
  tileKind,
  region,
  periodLabel,
  channel,
  onClose,
}: {
  request: MetricRecordsRequest;
  title: string;
  tileValue: number;
  tileKind: "count" | "money";
  region: RegionKey;
  periodLabel: string;
  channel: ChannelKey;
  onClose: () => void;
}) {
  const [rows, setRows] = useState<Array<CompanyRecord | OrderRecord>>([]);
  const [kind, setKind] = useState<"company" | "order">("company");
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
    setLoading(true);
    setError(null);
    loadMetricRecordsAction(request)
      .then((result) => {
        if (cancelled) return;
        if (!result.ok) {
          setError(result.message);
          setRows([]);
          return;
        }
        setKind(result.kind);
        setRows(result.rows);
        setSortKey(result.kind === "company" ? "name" : "date");
        setSortDir(result.kind === "company" ? "asc" : "desc");
        if (process.env.NODE_ENV === "development") {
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
    // Request fields are primitives; the object identity changes each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    request.metric,
    request.region,
    request.from,
    request.to,
    request.channel,
    request.partner,
    request.today,
    request.segment,
    tileKind,
    tileValue,
  ]);

  const columns = kind === "company" ? COMPANY_COLUMNS : ORDER_COLUMNS;
  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const matched = needle
      ? rows.filter((row) =>
          columns.some((column) => String(row[column.key as keyof typeof row] ?? "").toLowerCase().includes(needle)),
        )
      : rows;
    const sorted = [...matched].sort((left, right) => {
      const a = left[sortKey as keyof typeof left];
      const b = right[sortKey as keyof typeof right];
      const cmp = typeof a === "number" && typeof b === "number" ? a - b : String(a ?? "").localeCompare(String(b ?? ""));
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
        for (const column of columns) record[column.key] = row[column.key as keyof typeof row] as string | number;
        return record;
      }),
    };
    const csv = sheetsToCsv([sheet]);
    downloadBlob(`${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${localDateStamp()}.csv`, new Blob([csv], { type: "text/csv" }));
  }

  return (
    <div className="fixed inset-0 z-[80] flex justify-end">
      <button type="button" className="absolute inset-0 bg-slate-deep/40" aria-label="Close records" onClick={onClose} />
      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby="record-drawer-title"
        className="relative flex h-full w-full flex-col bg-paper shadow-xl sm:w-[40%]"
      >
        <header className="border-b border-line px-4 py-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 id="record-drawer-title" className="font-display text-lg text-heading">
                {title}
              </h2>
              <p className="mt-1 text-sm text-muted">
                {tileKind === "money" ? formatMoney(tileValue) : tileValue.toLocaleString()}
              </p>
            </div>
            <button
              type="button"
              aria-label="Close"
              className="rounded-[10px] px-2 py-1 text-lg leading-none text-muted outline-none hover:text-heading focus-visible:ring-2 focus-visible:ring-lime"
              onClick={onClose}
            >
              ×
            </button>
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
            className="mt-3 w-full rounded-[10px] border border-line bg-cream px-3 py-2 text-sm text-heading outline-none focus-visible:ring-2 focus-visible:ring-lime"
          />
        </header>
        <div className="min-h-0 flex-1 overflow-auto px-4 py-3">
          {loading ? <p className="text-sm text-muted">Loading records…</p> : null}
          {error ? <p className="text-sm text-sale">{error}</p> : null}
          {!loading && !error ? (
            <table className="sales-table w-full min-w-[36rem] text-left text-sm">
              <thead>
                <tr>
                  {columns.map((column) => (
                    <th key={column.key} className="pb-2">
                      <button type="button" className="font-medium text-heading" onClick={() => toggleSort(column.key)}>
                        {column.header}
                        {sortKey === column.key ? (sortDir === "asc" ? " ↑" : " ↓") : ""}
                      </button>
                    </th>
                  ))}
                  <th className="pb-2">HubSpot</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((row) => (
                  <tr key={row.id}>
                    {columns.map((column) => (
                      <td key={column.key} className="py-2 tabular">
                        {column.kind === "money"
                          ? formatMoney(Number(row[column.key as keyof typeof row] ?? 0))
                          : String(row[column.key as keyof typeof row] ?? "") || "—"}
                      </td>
                    ))}
                    <td className="py-2">
                      <HubSpotLink row={row} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : null}
        </div>
        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-3">
          <p className="text-sm text-muted">
            {filtered.length.toLocaleString()} {filtered.length === 1 ? "row" : "rows"}
            {filtered.length > PAGE_SIZE ? ` · page ${safePage + 1} of ${pageCount}` : ""}
          </p>
          <div className="flex items-center gap-2">
            {filtered.length > PAGE_SIZE ? (
              <>
                <button
                  type="button"
                  className="rounded-[10px] border border-line px-2 py-1 text-sm disabled:opacity-40"
                  disabled={safePage === 0}
                  onClick={() => setPage((current) => Math.max(0, current - 1))}
                >
                  Previous
                </button>
                <button
                  type="button"
                  className="rounded-[10px] border border-line px-2 py-1 text-sm disabled:opacity-40"
                  disabled={safePage >= pageCount - 1}
                  onClick={() => setPage((current) => current + 1)}
                >
                  Next
                </button>
              </>
            ) : null}
            <button
              type="button"
              className="rounded-[10px] bg-heading px-3 py-1.5 text-sm font-medium text-paper outline-none focus-visible:ring-2 focus-visible:ring-lime"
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

function Chip({ children }: { children: string }) {
  return <span className="rounded-full border border-line bg-cream/70 px-2.5 py-0.5 text-xs font-medium text-muted">{children}</span>;
}

function HubSpotLink({ row }: { row: CompanyRecord | OrderRecord }) {
  const href = row.kind === "company" ? hubspotCompanyRecordUrl(row.hubspotId) : hubspotOrderRecordUrl(row.hubspotId);
  if (!href) return <span className="text-muted">—</span>;
  return (
    <a href={href} target="_blank" rel="noreferrer" className="font-medium text-heading underline">
      Open in HubSpot
    </a>
  );
}
