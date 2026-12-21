"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { loadChannelSkusAction } from "@/app/(dashboard)/sales/actions";
import { formatMoney } from "@/lib/format/money";
import { TableCsv } from "@/components/table-csv";
import { channelAccent } from "@/lib/sales-channel-theme";
import type { ChannelSkuRow } from "@/lib/sources/channel-sku-list";
import type { ChannelKey, RegionKey } from "@/lib/sources/sales-overview-model";
import type { DistributorChannel } from "@/lib/sources/sales-to-through";

const rowCache = new Map<string, ChannelSkuRow[]>();

const channelKey: Record<DistributorChannel, ChannelKey> = {
  KEHE: "kehe",
  DSD: "dsd",
  UNFI: "unfi",
};

function cacheKey(
  channel: DistributorChannel,
  region: RegionKey,
  from: string | null,
  to: string | null,
  partner: string | null,
) {
  return `${channel}|${region}|${from ?? ""}|${to ?? ""}|${partner ?? ""}`;
}

export function ChannelSkuDialog({
  channel,
  region,
  from,
  to,
  partner,
  title,
  detail,
  onClose,
}: {
  channel: DistributorChannel;
  region: RegionKey;
  from: string | null;
  to: string | null;
  partner: string | null;
  title: string;
  detail: string;
  onClose: () => void;
}) {
  const titleId = useId();
  const closeRef = useRef<HTMLButtonElement>(null);
  const key = cacheKey(channel, region, from, to, partner);
  const cached = rowCache.get(key);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<"loading" | "ready" | "error">(cached ? "ready" : "loading");
  const [message, setMessage] = useState("");
  const [rows, setRows] = useState<ChannelSkuRow[]>(cached ?? []);
  const accent = channelAccent(channelKey[channel]);

  useEffect(() => {
    if (rowCache.has(key)) return;
    let cancelled = false;
    loadChannelSkusAction({ channel, region, from, to, partner })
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
        setMessage("Could not load SKUs.");
      });
    return () => {
      cancelled = true;
    };
  }, [channel, from, key, partner, region, to]);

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
    return rows.filter((row) => row.name.toLowerCase().includes(needle) || row.sku.toLowerCase().includes(needle));
  }, [query, rows]);

  const total = rows.reduce((sum, row) => sum + row.revenue, 0);

  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-center justify-center p-4 sm:p-6">
      <button type="button" className="absolute inset-0 bg-heading/45" aria-label="Close SKU list" onClick={onClose} />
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
              {channel}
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
            Filter SKUs
          </label>
          <input
            id={`${titleId}-filter`}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Filter by name or SKU"
            className="w-full rounded-lg border border-line bg-paper px-3 py-2 text-sm text-ink outline-none focus:border-sky"
          />
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-3 sm:px-6">
          {status === "loading" ? <p className="py-10 text-center text-sm text-muted">Loading SKUs.</p> : null}
          {status === "error" ? <p className="py-10 text-center text-sm text-hibiscus">{message}</p> : null}
          {status === "ready" && filtered.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted">No SKUs match that filter.</p>
          ) : null}
          {status === "ready" && filtered.length > 0 ? (
            <table className="sales-table w-full border-separate border-spacing-0 text-center text-sm">
              <thead className="sticky top-0 z-10 bg-paper">
                <tr>
                  <th className="bg-paper pb-2 pr-3 pt-3 shadow-[0_1px_0_var(--line)]">Product</th>
                  <th className="bg-paper pb-2 pr-3 pt-3 shadow-[0_1px_0_var(--line)]">Locations</th>
                  <th className="bg-paper pb-2 pr-3 pt-3 text-center shadow-[0_1px_0_var(--line)]">Revenue</th>
                  <th className="w-28 bg-paper pb-2 pt-3 text-center shadow-[0_1px_0_var(--line)]">Share</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((row) => {
                  const share = total > 0 ? row.revenue / total : 0;
                  return (
                    <tr key={row.sku}>
                      <td className="py-2.5 pr-3">
                        <span className="font-medium text-heading">{row.name}</span>
                        {row.name !== row.sku ? <span className="mt-0.5 block text-xs text-muted">{row.sku}</span> : null}
                      </td>
                      <td className="py-2.5 pr-3 text-muted tabular-nums">{row.locations.toLocaleString()}</td>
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

function percent(share: number) {
  if (share <= 0) return "0%";
  if (share < 0.001) return "<0.1%";
  return `${Math.round(share * 1000) / 10}%`;
}
