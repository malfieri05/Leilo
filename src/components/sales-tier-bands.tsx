"use client";

import { useEffect, useState, useRef } from "react";
import { resolveSalesContentBorder, useSalesContentChrome } from "@/components/sales-channel-context";
import Link from "next/link";
import { AccountStatusBadge } from "@/components/account-status-badge";
import { ScrollRegion } from "@/components/scroll-region";
import { SegmentControls } from "@/components/sales-filters";
import { salesHref } from "@/lib/sales-channel";
import {
  assignTiers,
  matchesSegment,
  segmentLabel,
  segmentOptions,
  type SalesQuery,
  type SegmentKey,
  type TierAccount,
  type TierBand,
} from "@/lib/sources/sales-overview-model";

type TierGrain = "account" | "location";

export function TieredDirectPanel({
  query,
  accounts,
  locations,
  periodLabel,
}: {
  query: SalesQuery;
  accounts: TierAccount[];
  locations: TierAccount[];
  periodLabel: string;
}) {
  const [segment, setSegment] = useState<SegmentKey>(query.segment);
  const [segmentValue, setSegmentValue] = useState(query.segmentValue);

  useEffect(() => {
    setSegment(query.segment);
    setSegmentValue(query.segmentValue);
  }, [query.segment, query.segmentValue, query.region, query.range, query.from, query.to, query.channel]);

  function update(next: { segment: SegmentKey; segmentValue: string }) {
    setSegment(next.segment);
    setSegmentValue(next.segmentValue);
    const href = salesHref(query, next);
    window.history.replaceState(window.history.state, "", href);
  }

  const viewQuery = { ...query, segment, segmentValue };
  const accountBands = assignTiers(accounts.filter((account) => matchesSegment(account, viewQuery)));
  const locationBands = assignTiers(locations.filter((account) => matchesSegment(account, viewQuery)));

  return (
    <>
      {segmentValue ? <p className="mb-4 text-sm text-muted">Filtered to {segmentLabel(segmentValue)}.</p> : null}
      <SegmentControls
        segment={segment}
        segmentValue={segmentValue}
        options={segmentOptions([...accounts, ...locations], segment)}
        onChange={update}
      />
      <div className="mt-4 flex flex-col gap-8">
        <TierList
          title="Accounts"
          note="Parent companies ranked by Direct revenue, then split by percentile of that list."
          empty="No Direct account revenue in this period."
          grain="account"
          query={viewQuery}
          bands={accountBands}
          periodLabel={periodLabel}
        />
        <TierList
          title="Locations"
          note="Stores ranked by Direct revenue, then split by percentile of that list."
          empty="No Direct location revenue in this period."
          grain="location"
          query={viewQuery}
          bands={locationBands}
          periodLabel={periodLabel}
        />
      </div>
    </>
  );
}

function TierList({
  title,
  note,
  empty,
  grain,
  query,
  bands,
  periodLabel,
}: {
  title: string;
  note: string;
  empty: string;
  grain: TierGrain;
  query: SalesQuery;
  bands: TierBand[];
  periodLabel: string;
}) {
  const anchor = grain === "account" ? "tier-accounts" : "tier-locations";
  return (
    <div>
      <h3 className="text-sm font-medium text-heading">{title}</h3>
      <p className="mt-1 text-sm text-muted">{note}</p>
      <div id={anchor} className="mt-3">
        {bands.every((band) => band.accounts.length === 0) ? (
          <p className="text-sm text-muted">{empty}</p>
        ) : (
          <SalesTierBands query={query} bands={bands} periodLabel={periodLabel} grain={grain} anchor={anchor} />
        )}
      </div>
    </div>
  );
}

export function SalesTierBands({
  query,
  bands,
  periodLabel,
  grain,
  anchor,
}: {
  query: SalesQuery;
  bands: TierBand[];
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
  periodLabel,
  grain,
  anchor,
  openDefault,
}: {
  query: SalesQuery;
  band: TierBand;
  periodLabel: string;
  grain: TierGrain;
  anchor: string;
  openDefault: boolean;
}) {
  const ref = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    if (!openDefault || !ref.current) return;
    ref.current.open = true;
    if (window.location.hash === `#${anchor}`) {
      ref.current.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [openDefault, anchor]);

  const href = `${salesHref(query, { tier: query.tier === band.id ? null : band.id })}#${anchor}`;
  const noun = grain === "account" ? "account" : "location";
  const accountLabel =
    band.accounts.length === 1 ? `1 ${noun}` : `${band.accounts.length.toLocaleString()} ${noun}s`;
  const borderClass = resolveSalesContentBorder(useSalesContentChrome(), "border-line/85");

  return (
    <details
      ref={ref}
      className={`ark-surface ark-surface-flat rounded-xl px-4 py-3 ${borderClass}`}
    >
      <summary className="flex cursor-pointer flex-wrap items-baseline justify-between gap-3 marker:text-muted">
        <span className="font-medium text-heading">{band.label}</span>
        <span className="text-sm text-muted">
          {accountLabel} · {money(band.revenue)} · {share(band.share)}
        </span>
      </summary>
      <p className="mt-2 text-xs leading-relaxed text-muted">
        Ranked by Direct revenue in {periodLabel}. Bands are percentiles of this list. SKU count and 90 day revenue
        roll from today.{" "}
        <Link href={href} className="font-medium text-heading underline">
          {query.tier === band.id ? "Clear bookmark" : "Bookmark band"}
        </Link>
      </p>
      {band.accounts.length === 0 ? (
        <p className="mt-3 text-sm text-muted">None in this band.</p>
      ) : (
        <ScrollRegion className="mt-3">
          <table className="sales-table w-full min-w-[880px] text-left text-sm">
            <thead>
              <tr>
                <th className="pb-2">{grain === "account" ? "Account" : "Location"}</th>
                <th className="pb-2">{grain === "account" ? "Locations" : "City, state"}</th>
                <th className="pb-2">SKUs 90d</th>
                <th className="pb-2">Revenue 90d</th>
                <th className="pb-2">Industry type</th>
              </tr>
            </thead>
            <tbody>
              {band.accounts.map((account) => (
                <TierRow key={account.id} account={account} grain={grain} />
              ))}
            </tbody>
          </table>
        </ScrollRegion>
      )}
    </details>
  );
}

function TierRow({ account, grain }: { account: TierAccount; grain: TierGrain }) {
  const place = [account.city, account.state].filter(Boolean).join(", ") || "—";
  return (
    <tr>
      <td>
        <span className="flex flex-wrap items-center gap-2">
          <span className="font-medium">{account.name}</span>
          {account.accountStatus ? <AccountStatusBadge status={account.accountStatus} /> : null}
        </span>
      </td>
      <td className="py-2.5 text-muted">
        {grain === "account" ? (account.locationCount ?? 0).toLocaleString() : place}
      </td>
      <td className="py-2.5 tabular-nums">{account.skuCount90.toLocaleString()}</td>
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