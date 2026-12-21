"use client";

import { useEffect, useMemo, useState, useRef } from "react";
import { resolveSalesContentBorder, useSalesContentChrome } from "@/components/sales-channel-context";
import Link from "next/link";
import { loadOverviewTiersAction, type OverviewTierInput } from "@/app/(dashboard)/sales/actions";
import { AccountStatusBadge } from "@/components/account-status-badge";
import { ListPending, useOnDemand } from "@/components/on-demand-list";
import { ScrollRegion } from "@/components/scroll-region";
import { TableCsv } from "@/components/table-csv";
import { entityHref } from "@/lib/directory/links";
import { salesHref } from "@/lib/sales-channel";
import {
  assignTiers,
  matchesIndustryFilter,
  segmentLabel,
  type SalesQuery,
  type TierAccount,
  type TierBandSummary,
  type TierSummary,
} from "@/lib/sources/sales-overview-model";

type TierGrain = "account" | "location";

/** A band's heading and rows. Null means still loading. */
type TierBandView = Pick<TierBandSummary, "id" | "label"> & {
  totals: Pick<TierBandSummary, "count" | "revenue" | "share"> | null;
  rows: TierAccount[] | null;
};

type TierPending = { error: string | null; onOpen: () => void; onRetry: () => void };

export function TieredDirectPanel({
  query,
  summary,
  from,
  to,
  today,
  listVersion,
  periodLabel,
}: {
  query: SalesQuery;
  summary: TierSummary;
  from: string | null;
  to: string | null;
  today: string;
  listVersion: string;
  periodLabel: string;
}) {
  const [selectedIndustries, setSelectedIndustries] = useState<string[]>([]);
  const [opened, setOpened] = useState(false);
  const input: OverviewTierInput = { region: query.region, from, to, today };
  const list = useOnDemand(listVersion, input, opened || selectedIndustries.length > 0, loadOverviewTiersAction);

  useEffect(() => {
    setSelectedIndustries([]);
  }, [query.region, query.range, query.from, query.to, query.channel]);

  const data = list.data;
  const accountBands = useMemo(
    () => bandViews(summary.accounts, data?.accounts ?? null, selectedIndustries),
    [data, selectedIndustries, summary],
  );
  const locationBands = useMemo(
    () => bandViews(summary.locations, data?.locations ?? null, selectedIndustries),
    [data, selectedIndustries, summary],
  );
  const pending: TierPending = { error: list.error, onOpen: () => setOpened(true), onRetry: list.retry };

  function toggleIndustry(value: string) {
    setSelectedIndustries((prev) => {
      if (prev.includes(value)) return prev.filter((item) => item !== value);
      return [...prev, value];
    });
  }

  return (
    <>
      <IndustryFilterToggles
        options={summary.options}
        selected={selectedIndustries}
        onToggle={toggleIndustry}
        onClear={() => setSelectedIndustries([])}
      />
      {selectedIndustries.length > 0 ? (
        <p className="mb-4 text-sm text-muted">
          Showing {selectedIndustries.map((value) => segmentLabel(value)).join(", ")}.
        </p>
      ) : null}
      <div className="mt-4 flex flex-col gap-8">
        <TierList
          title="Accounts"
          note="Parent companies ranked by Direct revenue in this period. Top 15% and Top 30% are the highest-revenue accounts by count (Top 30% includes Top 15%)."
          empty="No Direct account revenue in this period."
          grain="account"
          query={query}
          bands={accountBands}
          pending={pending}
          periodLabel={periodLabel}
        />
        <TierList
          title="Locations"
          note="Stores ranked by Direct revenue in this period. Top 15% and Top 30% are the highest-revenue locations by count (Top 30% includes Top 15%)."
          empty="No Direct location revenue in this period."
          grain="location"
          query={query}
          bands={locationBands}
          pending={pending}
          periodLabel={periodLabel}
        />
      </div>
    </>
  );
}

/** Unfiltered headings come from the page. Rows, and headings for a filtered list, need the loaded rows. */
function bandViews(summary: TierBandSummary[], rows: TierAccount[] | null, selected: string[]): TierBandView[] {
  if (!rows) {
    return summary.map((band) => ({ id: band.id, label: band.label, totals: selected.length ? null : band, rows: null }));
  }
  return assignTiers(rows.filter((account) => matchesIndustryFilter(account, selected))).map((band) => ({
    id: band.id,
    label: band.label,
    totals: { count: band.accounts.length, revenue: band.revenue, share: band.share },
    rows: band.accounts,
  }));
}

function IndustryFilterToggles({
  options,
  selected,
  onToggle,
  onClear,
}: {
  options: string[];
  selected: string[];
  onToggle: (value: string) => void;
  onClear: () => void;
}) {
  const allActive = selected.length === 0;
  return (
    <div className="mb-4">
      <p className="mb-2 text-xs font-medium uppercase tracking-[0.12em] text-muted">Industry type</p>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by industry type">
        <button
          type="button"
          aria-pressed={allActive}
          onClick={onClear}
          className={industryChipClass(allActive)}
        >
          All
        </button>
        {options.map((value) => {
          const active = selected.includes(value);
          return (
            <button
              key={value}
              type="button"
              aria-pressed={active}
              onClick={() => onToggle(value)}
              className={industryChipClass(active)}
            >
              {segmentLabel(value)}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function industryChipClass(active: boolean) {
  return active
    ? "rounded-lg border border-heading/25 bg-heading/[0.1] px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-heading"
    : "rounded-lg border border-transparent bg-heading/[0.04] px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted hover:bg-heading/[0.07]";
}

function TierList({
  title,
  note,
  empty,
  grain,
  query,
  bands,
  pending,
  periodLabel,
}: {
  title: string;
  note: string;
  empty: string;
  grain: TierGrain;
  query: SalesQuery;
  bands: TierBandView[];
  pending: TierPending;
  periodLabel: string;
}) {
  const anchor = grain === "account" ? "tier-accounts" : "tier-locations";
  return (
    <div>
      <h3 className="text-sm font-medium text-heading">{title}</h3>
      <p className="mt-1 text-sm text-muted">{note}</p>
      <div id={anchor} className="mt-3">
        {bands.every((band) => band.totals?.count === 0) ? (
          <p className="text-sm text-muted">{empty}</p>
        ) : (
          <SalesTierBands query={query} bands={bands} pending={pending} periodLabel={periodLabel} grain={grain} anchor={anchor} />
        )}
      </div>
    </div>
  );
}

function SalesTierBands({
  query,
  bands,
  pending,
  periodLabel,
  grain,
  anchor,
}: {
  query: SalesQuery;
  bands: TierBandView[];
  pending: TierPending;
  periodLabel: string;
  grain: TierGrain;
  anchor: string;
}) {
  return (
    <div className="flex flex-col gap-3">
      {bands.map((band) => (
        <TierBandDetails
          key={band.id}
          query={query}
          band={band}
          pending={pending}
          periodLabel={periodLabel}
          grain={grain}
          anchor={anchor}
          openDefault={query.tier === band.id}
        />
      ))}
    </div>
  );
}

function TierBandDetails({
  query,
  band,
  pending,
  periodLabel,
  grain,
  anchor,
  openDefault,
}: {
  query: SalesQuery;
  band: TierBandView;
  pending: TierPending;
  periodLabel: string;
  grain: TierGrain;
  anchor: string;
  openDefault: boolean;
}) {
  const ref = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    if (!openDefault || !ref.current) return;
    ref.current.open = true; // Fires the toggle event, which loads the rows.
    if (window.location.hash === `#${anchor}`) {
      ref.current.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [openDefault, anchor]);

  const href = `${salesHref(query, { tier: query.tier === band.id ? null : band.id })}#${anchor}`;
  const noun = grain === "account" ? "account" : "location";
  const { totals, rows } = band;
  const { onOpen } = pending;

  // A band opened before the page was interactive has already fired its toggle event.
  useEffect(() => {
    if (ref.current?.open) onOpen();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on mount
  }, []);
  const borderClass = resolveSalesContentBorder(useSalesContentChrome(), "border-line/85");

  return (
    <details
      ref={ref}
      data-csv
      onToggle={(event) => {
        if (event.currentTarget.open) onOpen();
      }}
      className={`ark-surface ark-surface-flat rounded-xl px-4 py-3 ${borderClass}`}
    >
      <summary className="flex cursor-pointer flex-wrap items-baseline justify-between gap-3 marker:text-muted">
        <span className="font-medium text-heading">{band.label}</span>
        <span className="text-sm text-muted">
          {totals
            ? `${totals.count === 1 ? `1 ${noun}` : `${totals.count.toLocaleString()} ${noun}s`} · ${money(totals.revenue)} · ${share(totals.share)} of period Direct`
            : pending.error ?? "Loading…"}
        </span>
      </summary>
      <p className="mt-2 text-xs leading-relaxed text-muted">
        Ranked by Direct revenue in {periodLabel}. SKU count and 90-day revenue roll from today.{" "}
        <Link href={href} className="font-medium text-heading underline">
          {query.tier === band.id ? "Clear bookmark" : "Bookmark band"}
        </Link>{" "}
        <TableCsv title={`${band.label} ${noun}s`} />
      </p>
      {!rows ? (
        <ListPending noun={`${noun}s`} error={pending.error} onRetry={pending.onRetry} />
      ) : rows.length === 0 ? (
        <p className="mt-3 text-sm text-muted">None in this band.</p>
      ) : (
        <ScrollRegion className="mt-3">
          <table className="sales-table w-full min-w-[1080px] text-center text-sm">
            <thead>
              <tr>
                <th className="pb-2">{grain === "account" ? "Account" : "Location"}</th>
                <th className="pb-2">{grain === "account" ? "Locations" : "City, state"}</th>
                <th className="pb-2">Period revenue</th>
                <th className="pb-2">Can PODs 90d</th>
                <th className="pb-2">Kava powder PODs 90d</th>
                <th className="pb-2">Kava extract PODs 90d</th>
                <th className="pb-2">Kava flakes PODs 90d</th>
                <th className="pb-2">Revenue 90d</th>
                <th className="pb-2">Industry type</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((account) => (
                <TierRow key={account.id} account={account} grain={grain} />
              ))}
            </tbody>
          </table>
        </ScrollRegion>
      )}
    </details>
  );
}

function NameLink({ href, name }: { href: string | null; name: string }) {
  if (!href) return <span className="font-medium">{name}</span>;
  return (
    <Link href={href} className="name-link font-medium">
      {name}
    </Link>
  );
}

function TierRow({ account, grain }: { account: TierAccount; grain: TierGrain }) {
  const place = [account.city, account.state].filter(Boolean).join(", ") || "—";
  return (
    <tr>
      <td>
        <span className="flex flex-wrap items-center gap-2">
          <NameLink href={entityHref(account.id, grain)} name={account.name} />
          {account.accountStatus ? <AccountStatusBadge status={account.accountStatus} /> : null}
        </span>
      </td>
      <td className="py-2.5 text-muted">
        {grain === "account" ? (account.locationCount ?? 0).toLocaleString() : place}
      </td>
      <td className="py-2.5 tabular-nums font-medium">{money(account.revenue)}</td>
      <td className="py-2.5 tabular-nums">
        {account.canPods90 === 0 && account.cansUnreported90 ? (
          <span className="text-muted">Flavors not reported</span>
        ) : (
          account.canPods90.toLocaleString()
        )}
      </td>
      <td className="py-2.5 tabular-nums">{account.mixPods90.toLocaleString()}</td>
      <td className="py-2.5 tabular-nums">{account.extractPods90.toLocaleString()}</td>
      <td className="py-2.5 tabular-nums">{account.flakesPods90.toLocaleString()}</td>
      <td className="py-2.5 tabular-nums">{money(account.revenue90d)}</td>
      <td className="py-2.5 text-muted">{account.industryType || "Needs a type"}</td>
    </tr>
  );
}

function money(value: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(value);
}

function share(value: number) {
  return `${Math.round(value * 100)}%`;
}
