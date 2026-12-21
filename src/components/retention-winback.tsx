"use client";

import { useState } from "react";
import { loadOverviewDetailAction, type OverviewDetailInput } from "@/app/(dashboard)/sales/actions";
import { InfoTip } from "@/components/info-tip";
import { ListPending, useOnDemand } from "@/components/on-demand-list";
import { SalesInset } from "@/components/sales-section";
import { OVERVIEW_ACCOUNT_DETAILS_TIP } from "@/lib/sales-card-info";
import { ScrollRegion } from "@/components/scroll-region";
import { SlideToggle } from "@/components/slide-toggle";
import { TableCsv } from "@/components/table-csv";
import { formatMoney } from "@/lib/format/money";
import type { RetentionBreakout } from "@/lib/sources/cohort-retention";
import type { RegionKey } from "@/lib/sources/sales-overview-model";

type View = "industry" | "locations" | "accounts";
type Filter = { kind: "industry"; group: string } | null;

export function RetentionWinBack({
  periodRevenue,
  locationCount,
  breakout,
  region,
  from,
  to,
  listVersion,
  periodLabel,
  contentChrome = "",
}: {
  periodRevenue: number;
  locationCount: number;
  breakout: RetentionBreakout[];
  region: RegionKey;
  from: string | null;
  to: string | null;
  listVersion: string;
  periodLabel: string;
  contentChrome?: string;
}) {
  const [view, setView] = useState<View>("industry");
  const [filter, setFilter] = useState<Filter>(null);
  const industries = breakout.filter((row) => row.kind === "industry");
  const input: OverviewDetailInput = { region, from, to, grain: view === "locations" ? "location" : "account" };
  const list = useOnDemand(listVersion, input, view !== "industry", loadOverviewDetailAction);
  const rows = list.data ?? [];
  const shown = filter ? rows.filter((row) => row.industryType === filter.group) : rows;

  function pick(next: Filter) {
    setFilter(next);
    if (next) setView("accounts");
  }

  return (
    <SalesInset contentChrome={contentChrome} className="sales-list-box">
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h3 className="font-display text-lg text-heading">Account Details</h3>
            <InfoTip text={OVERVIEW_ACCOUNT_DETAILS_TIP} title="How this is counted" ariaLabel="How account details is counted" />
            <TableCsv
              title={`Account details by ${view === "industry" ? "industry type" : view === "locations" ? "location" : "account"}${filter && view !== "industry" ? `, ${filter.group}` : ""}`}
            />
          </div>
          <p className="mt-1 text-sm font-medium text-heading">
            {formatMoney(periodRevenue)} · {locationCount.toLocaleString()}{" "}
            {locationCount === 1 ? "location" : "locations"} · {periodLabel}
          </p>
          <p className="mt-2 max-w-3xl text-sm leading-relaxed text-muted">
            Period revenue for Direct plus KEHE, DSD, and UNFI through. Locations are store companies; accounts roll
            stores up to the HubSpot parent. Pick an industry type to filter the lists.
          </p>
        </div>
        <SlideToggle
          label="Account details view"
          size="large"
          className="sales-box-toggle max-sm:gap-1 max-sm:[&>button]:!px-2.5 max-sm:[&>button]:!text-[10px]"
          value={view}
          options={[
            { id: "industry", label: "Industry type" },
            { id: "locations", label: "Locations" },
            { id: "accounts", label: "Accounts" },
          ]}
          onChange={setView}
        />
      </div>
      {view === "industry" ? (
        <BreakoutTable rows={industries} column="Industry type" filter={filter} onPick={pick} />
      ) : null}
      {view === "locations" || view === "accounts" ? (
        <>
          <div className="mb-2 flex flex-wrap items-end justify-between gap-2">
            <p className="text-sm font-semibold text-heading">
              {view === "locations" ? "Locations" : "Accounts"}
              {filter ? ` · ${filter.group}` : ""}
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
          {!list.data ? (
            <ListPending noun={view} error={list.error} onRetry={list.retry} />
          ) : shown.length === 0 ? (
            <p className="text-sm text-muted">
              {filter
                ? `No ${view} in this industry.`
                : view === "locations"
                  ? "No ordering locations in this period."
                  : "No ordering accounts in this period."}
            </p>
          ) : view === "locations" ? (
            <ScrollRegion tall className="sales-list-bleed">
              <table className="sales-table sales-table-strong w-full min-w-[880px] text-center text-sm">
                <thead>
                  <tr>
                    <th className="pb-2">Location</th>
                    <th className="pb-2">Channel</th>
                    <th className="pb-2">Industry type</th>
                    <th className="pb-2">Owner</th>
                    <th className="pb-2 text-center">Percentage of revenue</th>
                    <th className="pb-2 text-center">Total revenue</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((row) => (
                    <tr key={`locations-${row.id}`}>
                      <td className="py-3 font-medium">
                        <DetailName name={row.name} hubspotUrl={row.hubspotUrl} />
                      </td>
                      <td className="py-3">{row.channel}</td>
                      <td className="py-3">{row.industryType}</td>
                      <td className="py-3">{row.owner ?? "—"}</td>
                      <td className="py-3 text-center tabular-nums">{percent(row.share)}</td>
                      <td className="py-3 text-center tabular-nums">{formatMoney(row.revenue)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </ScrollRegion>
          ) : (
            <ScrollRegion tall className="sales-list-bleed">
              <table className="sales-table sales-table-strong w-full min-w-[880px] text-center text-sm">
                <thead>
                  <tr>
                    <th className="pb-2">Account</th>
                    <th className="pb-2">Channel</th>
                    <th className="pb-2">Industry type</th>
                    <th className="pb-2">Owner</th>
                    <th className="pb-2 text-center">Percentage of revenue</th>
                    <th className="pb-2 text-center">Locations</th>
                    <th className="pb-2 text-center">Total revenue</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((row) => (
                    <tr key={`accounts-${row.id}`}>
                      <td className="py-3 font-medium">
                        <DetailName name={row.name} hubspotUrl={row.hubspotUrl} />
                      </td>
                      <td className="py-3">{row.channel}</td>
                      <td className="py-3">{row.industryType}</td>
                      <td className="py-3">{row.owner ?? "—"}</td>
                      <td className="py-3 text-center tabular-nums">{percent(row.share)}</td>
                      <td className="py-3 text-center tabular-nums">{row.locations.toLocaleString()}</td>
                      <td className="py-3 text-center tabular-nums">{formatMoney(row.revenue)}</td>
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

function DetailName({ name, hubspotUrl }: { name: string; hubspotUrl: string | null }) {
  if (hubspotUrl) {
    return (
      <a href={hubspotUrl} target="_blank" rel="noreferrer" className="text-heading underline">
        {name}
      </a>
    );
  }
  return <>{name}</>;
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
      <table className="sales-table sales-table-strong w-full min-w-[720px] text-center text-sm">
        <thead>
          <tr>
            <th className="pb-2">{column}</th>
            <th className="pb-2 text-center">Percentage of revenue</th>
            <th className="pb-2 text-center">Locations</th>
            <th className="pb-2 text-center">Avg revenue by location</th>
            <th className="pb-2 text-center">Total revenue</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const active = filter?.kind === "industry" && filter.group === row.group;
            const avg = row.locations > 0 ? row.revenue / row.locations : 0;
            return (
              <tr key={`${row.kind}-${row.group}`} className={active ? "bg-heading/[0.06]" : undefined}>
                <td className="py-3">
                  <button
                    type="button"
                    className={`font-medium text-heading underline-offset-2 ${active ? "underline" : "hover:underline"}`}
                    aria-pressed={active}
                    onClick={() => onPick(active ? null : { kind: "industry", group: row.group })}
                  >
                    {row.group}
                  </button>
                </td>
                <td className="py-3 text-center tabular-nums">{percent(row.share)}</td>
                <td className="py-3 text-center tabular-nums">{row.locations.toLocaleString()}</td>
                <td className="py-3 text-center tabular-nums">{formatMoney(avg)}</td>
                <td className="py-3 text-center tabular-nums">{formatMoney(row.revenue)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function percent(share: number) {
  if (share <= 0) return "—";
  return `${Math.round(share * 1000) / 10}%`;
}
