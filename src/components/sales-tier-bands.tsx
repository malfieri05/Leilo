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

export function TieredDirectPanel({
  query,
  accounts,
  periodLabel,
}: {
  query: SalesQuery;
  accounts: TierAccount[];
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
  const bands = assignTiers(accounts.filter((account) => matchesSegment(account, viewQuery)));

  return (
    <>
      {segmentValue ? <p className="mb-4 text-sm text-muted">Filtered to {segmentLabel(segmentValue)}.</p> : null}
      <SegmentControls
        segment={segment}
        segmentValue={segmentValue}
        options={segmentOptions(accounts, segment)}
        onChange={update}
      />
      <div id="tier-accounts" className="mt-4">
        {bands.every((band) => band.accounts.length === 0) ? (
          <p className="text-sm text-muted">No Direct retailer revenue in this period.</p>
        ) : (
          <SalesTierBands query={viewQuery} bands={bands} periodLabel={periodLabel} />
        )}
      </div>
    </>
  );
}

export function SalesTierBands({
  query,
  bands,
  periodLabel,
}: {
  query: SalesQuery;
  bands: TierBand[];
  periodLabel: string;
}) {
  return (
    <div className="flex flex-col gap-3">
      {bands.map((band) => (
        <TierBandDetails
          key={band.id}
          query={query}
          band={band}
          periodLabel={periodLabel}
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
  openDefault,
}: {
  query: SalesQuery;
  band: TierBand;
  periodLabel: string;
  openDefault: boolean;
}) {
  const ref = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    if (openDefault && ref.current) {
      ref.current.open = true;
      ref.current.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [openDefault]);

  const href = `${salesHref(query, { tier: query.tier === band.id ? null : band.id })}#tier-accounts`;
  const accountLabel =
    band.accounts.length === 1 ? "1 account" : `${band.accounts.length.toLocaleString()} accounts`;
  const borderClass = resolveSalesContentBorder(useSalesContentChrome(), "border-line/85");

  return (
    <details
      ref={ref}
      id={band.id === "top5" ? "tier-accounts" : undefined}
      className={`ark-surface ark-surface-flat rounded-xl px-4 py-3 ${borderClass}`}
    >
      <summary className="flex cursor-pointer flex-wrap items-baseline justify-between gap-3 marker:text-muted">
        <span className="font-medium text-heading">{band.label}</span>
        <span className="text-sm text-muted">
          {accountLabel} · {money(band.revenue)} · {share(band.share)}
        </span>
      </summary>
      <p className="mt-2 text-xs leading-relaxed text-muted">
        Direct retailers ranked by share of revenue in {periodLabel}. SKU count and 90 day revenue roll from today.{" "}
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
                <th className="pb-2">Account</th>
                <th className="pb-2">City, state</th>
                <th className="pb-2">SKUs 90d</th>
                <th className="pb-2">Revenue 90d</th>
                <th className="pb-2">Industry type</th>
              </tr>
            </thead>
            <tbody>
              {band.accounts.map((account) => (
                <TierRow key={account.id} account={account} />
              ))}
            </tbody>
          </table>
        </ScrollRegion>
      )}
    </details>
  );
}

function TierRow({ account }: { account: TierAccount }) {
  const place = [account.city, account.state].filter(Boolean).join(", ") || "—";
  return (
    <tr>
      <td>
        <span className="flex flex-wrap items-center gap-2">
          <span className="font-medium">{account.name}</span>
          {account.accountStatus ? <AccountStatusBadge status={account.accountStatus} /> : null}
        </span>
      </td>
      <td className="py-2.5 text-muted">{place}</td>
      <td className="py-2.5 tabular-nums">{account.skuCount90.toLocaleString()}</td>
      <td className="py-2.5 tabular-nums">{money(account.revenue90d)}</td>
      <td className="py-2.5 text-muted">{account.industryType || "Needs a type"}</td>
    </tr>
  );
}

function money(value: number) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(value);
}

function share(value: number) {
  return `${Math.round(value * 100)}%`;
}