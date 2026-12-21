"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { loadDirectActivityAction } from "@/app/(dashboard)/sales/actions";
import { formatMoney } from "@/lib/format/money";
import { TableCsv } from "@/components/table-csv";
import { channelAccent } from "@/lib/sales-channel-theme";
import type { DirectActivityDays, DirectActivityKind, DirectActivityRow } from "@/lib/sources/direct-activity-list";
import type { RegionKey } from "@/lib/sources/sales-overview-model";

const rowCache = new Map<string, DirectActivityRow[]>();

function cacheKey(region: RegionKey, today: string, kind: DirectActivityKind, days: DirectActivityDays) {
  return `${region}|${today}|${kind}|${days}`;
}

export function DirectActivityDialog({
  region,
  today,
  kind,
  days,
  title,
  detail,
  onClose,
}: {
  region: RegionKey;
  today: string;
  kind: DirectActivityKind;
  days: DirectActivityDays;
  title: string;
  detail: string;
  onClose: () => void;
}) {
  const titleId = useId();
  const closeRef = useRef<HTMLButtonElement>(null);
  const key = cacheKey(region, today, kind, days);
  const cached = rowCache.get(key);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<"loading" | "ready" | "error">(cached ? "ready" : "loading");
  const [message, setMessage] = useState("");
  const [rows, setRows] = useState<DirectActivityRow[]>(cached ?? []);
  const accent = channelAccent("direct");
  const noun = kind === "locations" ? "locations" : "accounts";

  useEffect(() => {
    if (rowCache.has(key)) return;
    let cancelled = false;
    loadDirectActivityAction({ region, today, kind, days })
      .then((result) => {
        if (cancelled) return;
        if (!result.ok) {
          setStatus("error");
          setMessage(result.message);
          return;
        }
        rowCache.set(key, result.rows);
        setRows(result.rows);
        setStatus("ready");
      })
      .catch(() => {
        if (cancelled) return;
        setStatus("error");
        setMessage(`Could not load ${noun}.`);
      });
    return () => {
      cancelled = true;
    };
  }, [days, key, kind, noun, region, today]);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return rows;
    return rows.filter((row) => {
      const place = `${row.city ?? ""} ${row.state ?? ""}`.toLowerCase();
      return row.name.toLowerCase().includes(needle) || place.includes(needle);
    });
  }, [query, rows]);

  const total = rows.reduce((sum, row) => sum + row.revenue, 0);

  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-center justify-center p-4 sm:p-6">
      <button type="button" className="absolute inset-0 bg-heading/45" aria-label={`Close ${noun} list`} onClick={onClose} />
      <div
        role="dialog"
        data-csv
        aria-modal="true"
        aria-labelledby={titleId}
        className={`relative z-[81] flex max-h-[min(40rem,86vh)] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-paper shadow-[0_24px_64px_rgba(15,23,42,0.22)] ${accent.contentChrome}`}
      >
        <header className="flex items-start justify-between gap-4 border-b border-line/80 px-5 py-4 sm:px-6">
          <div className="min-w-0">
            <p className={`mb-2 inline-flex rounded-full px-4 py-1.5 text-sm font-semibold uppercase tracking-[0.08em] ${accent.chip}`}>
              Direct
            </p>
            <h2 id={titleId} className="font-display text-xl font-semibold tracking-tight text-heading">
              {title}
            </h2>
            <p className="mt-1 text-sm font-medium text-muted">{detail}</p>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <TableCsv title={title} />
            <button
              ref={closeRef}
              type="button"
              onClick={onClose}
              className="rounded-lg px-2 py-1 text-sm font-semibold text-muted hover:bg-cream hover:text-heading"
            >
              Close
            </button>
          </div>
        </header>

        <div className="border-b border-line/70 px-5 py-3 sm:px-6">
          <label className="sr-only" htmlFor={`${titleId}-filter`}>
            Filter {noun}
          </label>
          <input
            id={`${titleId}-filter`}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={kind === "locations" ? "Filter by name or place" : "Filter by name"}
            className="w-full rounded-lg border border-line bg-paper px-3 py-2 text-sm text-ink outline-none focus:border-sky"
          />
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-3 sm:px-6">
          {status === "loading" ? <p className="py-10 text-center text-sm text-muted">Loading {noun}.</p> : null}
          {status === "error" ? <p className="py-10 text-center text-sm text-hibiscus">{message}</p> : null}
          {status === "ready" && filtered.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted">No {noun} match that filter.</p>
          ) : null}
          {status === "ready" && filtered.length > 0 ? (
            <table className="sales-table w-full border-separate border-spacing-0 text-center text-sm">
              <thead className="sticky top-0 z-10 bg-paper">
                <tr>
                  <th className="bg-paper pb-2 pr-3 pt-3 shadow-[0_1px_0_var(--line)]">
                    {kind === "accounts" ? "Account" : "Location"}
                  </th>
                  <th className="bg-paper pb-2 pr-3 pt-3 shadow-[0_1px_0_var(--line)]">
                    {kind === "accounts" ? "Locations" : "Place"}
                  </th>
                  <th className="bg-paper pb-2 pr-3 pt-3 text-center shadow-[0_1px_0_var(--line)]">Revenue</th>
                  <th className="w-28 bg-paper pb-2 pt-3 text-center shadow-[0_1px_0_var(--line)]">Share</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((row, index) => {
                  const share = total > 0 ? row.revenue / total : 0;
                  return (
                    <tr key={`${row.name}-${row.state}-${index}`}>
                      <td className="py-2.5 pr-3 font-medium text-heading">{row.name}</td>
                      <td className="py-2.5 pr-3 text-muted tabular-nums">
                        {kind === "accounts" ? (row.locationCount ?? 0).toLocaleString() : placeLabel(row.city, row.state)}
                      </td>
                      <td className="py-2.5 pr-3 text-center tabular-nums text-heading">{formatMoney(row.revenue)}</td>
                      <td className="py-2.5 text-center">
                        <div className="flex flex-col items-end gap-1">
                          <span className="tabular-nums text-heading">{percent(share)}</span>
                          <span className="h-1 w-24 overflow-hidden rounded-full bg-heading/[0.07]">
                            <span
                              className={`block h-full rounded-full ${accent.bar}`}
                              style={{ width: `${Math.min(100, Math.round(share * 1000) / 10)}%` }}
                            />
                          </span>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : null}
        </div>
      </div>
    </div>,
    document.body,
  );
}

function placeLabel(city: string | null, state: string | null) {
  if (city && state) return `${city}, ${state}`;
  return city || state || "—";
}

function percent(share: number) {
  if (share <= 0) return "0%";
  if (share < 0.001) return "<0.1%";
  return `${Math.round(share * 1000) / 10}%`;
}
