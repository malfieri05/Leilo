"use client";

import { useState } from "react";
import { SalesInset } from "@/components/sales-section";
import { ScrollRegion } from "@/components/scroll-region";
import { SlideToggle } from "@/components/slide-toggle";
import { formatMoney } from "@/lib/format/money";
import type { RetentionBreakout } from "@/lib/sources/cohort-retention";
import type { WinBackRetailer } from "@/lib/sources/sales-overview";

type View = "industry" | "channel" | "retailers";
type Filter = { kind: "industry" | "channel"; group: string } | null;

export function RetentionWinBack({
  winBackCount,
  buyerCount,
  breakout,
  retailers,
  contentChrome = "",
}: {
  winBackCount: number;
  buyerCount: number;
  breakout: RetentionBreakout[];
  retailers: WinBackRetailer[];
  contentChrome?: string;
}) {
  const [view, setView] = useState<View>("industry");
  const [filter, setFilter] = useState<Filter>(null);
  const industries = breakout.filter((row) => row.kind === "industry");
  const channels = breakout.filter((row) => row.kind === "channel");
  const shown = filter
    ? retailers.filter((row) => (filter.kind === "industry" ? row.industryType : row.channel) === filter.group)
    : retailers;

  function pick(next: Filter) {
    setFilter(next);
    if (next) setView("retailers");
  }

  return (
    <SalesInset contentChrome={contentChrome} className="sales-list-box">
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-display text-lg text-heading">Win-back</h3>
          <p className="mt-1 text-sm font-medium text-heading">
            {winBackCount.toLocaleString()} retailers · {share(winBackCount, buyerCount)} of{" "}
            {buyerCount.toLocaleString()} that ordered in the past 365 days
          </p>
          <p className="mt-2 max-w-3xl text-sm leading-relaxed text-muted">
            One or two paid orders ever, and the last one more than 90 days ago. Direct, KEHE, and DSD only. This ignores
            the period filter. Pick a row in Industry type or Channel to filter the retailer list.
          </p>
        </div>
        <SlideToggle
          label="Win-back view"
          size="large"
          className="sales-box-toggle"
          value={view}
          options={[
            { id: "industry", label: "Industry type" },
            { id: "channel", label: "Channel" },
            { id: "retailers", label: "Retailers" },
          ]}
          onChange={setView}
        />
      </div>
      {view === "industry" ? (
        <BreakoutTable rows={industries} column="Industry type" filter={filter} onPick={pick} />
      ) : null}
      {view === "channel" ? <BreakoutTable rows={channels} column="Channel" filter={filter} onPick={pick} /> : null}
      {view === "retailers" ? (
        <>
          <div className="mb-2 flex flex-wrap items-end justify-between gap-2">
            <p className="text-sm font-semibold text-heading">
              Retailers{filter ? ` · ${filter.group}` : ""}
            </p>
            {filter ? (
              <button
                type="button"
                className="text-sm font-medium text-heading underline"
                onClick={() => setFilter(null)}
              >
                Show all
              </button>
            ) : null}
          </div>
          {shown.length === 0 ? (
            <p className="text-sm text-muted">{filter ? "No retailers in this group." : "No retailers match."}</p>
          ) : (
            <ScrollRegion tall className="sales-list-bleed">
              <table className="sales-table sales-table-strong w-full min-w-[880px] text-left text-sm">
                <thead>
                  <tr>
                    <th className="pb-2">Retailer</th>
                    <th className="pb-2">Industry type</th>
                    <th className="pb-2">Channel</th>
                    <th className="pb-2">Owner</th>
                    <th className="pb-2 text-right">Orders</th>
                    <th className="pb-2">Last order</th>
                    <th className="pb-2 text-right">Lifetime revenue</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((retailer) => (
                    <tr key={retailer.id}>
                      <td className="py-3 font-medium">
                        {retailer.hubspotUrl ? (
                          <a href={retailer.hubspotUrl} target="_blank" rel="noreferrer" className="text-heading underline">
                            {retailer.name}
                          </a>
                        ) : (
                          retailer.name
                        )}
                      </td>
                      <td className="py-3">{retailer.industryType}</td>
                      <td className="py-3">{retailer.channel}</td>
                      <td className="py-3">{retailer.owner ?? "—"}</td>
                      <td className="py-3 text-right tabular-nums">{retailer.orders}</td>
                      <td className="py-3 tabular-nums">{formatDay(retailer.lastOrder)}</td>
                      <td className="py-3 text-right tabular-nums">{formatMoney(retailer.lifetimeRevenue)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </ScrollRegion>
          )}
        </>
      ) : null}
    </SalesInset>
  );
}

function BreakoutTable({
  rows,
  column,
  filter,
  onPick,
}: {
  rows: RetentionBreakout[];
  column: string;
  filter: Filter;
  onPick: (next: Filter) => void;
}) {
  if (rows.length === 0) return <p className="text-sm text-muted">No rows in this view.</p>;
  return (
    <div className="sales-list-bleed overflow-x-auto">
      <table className="sales-table sales-table-strong w-full min-w-[640px] text-left text-sm">
        <thead>
          <tr>
            <th className="pb-2">{column}</th>
            <th className="pb-2 text-right">Win-back</th>
            <th className="pb-2 text-right">Ordered in 365 days</th>
            <th className="pb-2 text-right">Share</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const active = filter?.kind === row.kind && filter.group === row.group;
            return (
              <tr key={`${row.kind}-${row.group}`} className={active ? "bg-heading/[0.06]" : undefined}>
                <td className="py-3">
                  <button
                    type="button"
                    className={`font-medium text-heading underline-offset-2 ${active ? "underline" : "hover:underline"}`}
                    aria-pressed={active}
                    onClick={() => onPick(active ? null : { kind: row.kind, group: row.group })}
                  >
                    {row.group}
                  </button>
                </td>
                <td className="py-3 text-right tabular-nums">{row.winBack.toLocaleString()}</td>
                <td className="py-3 text-right tabular-nums">{row.buyers.toLocaleString()}</td>
                <td className="py-3 text-right tabular-nums">{share(row.winBack, row.buyers)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function share(part: number, whole: number) {
  if (whole <= 0) return "—";
  return `${Math.round((part / whole) * 100)}%`;
}

function formatDay(iso: string) {
  const [year, month, day] = iso.split("-").map(Number);
  if (!year || !month || !day) return iso;
  return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}