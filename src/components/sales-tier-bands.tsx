"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { AccountStatusBadge } from "@/components/account-status-badge";
import { ScrollRegion } from "@/components/scroll-region";
import type { TierAccount, TierBand } from "@/lib/sources/sales-overview-model";
import { salesQueryString, type SalesQuery } from "@/lib/sources/sales-overview-model";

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

  const href = `/sales${salesQueryString(query, { tier: query.tier === band.id ? null : band.id })}#tier-accounts`;
  const accountLabel =
    band.accounts.length === 1 ? "1 account" : `${band.accounts.length.toLocaleString()} accounts`;

  return (
    <details ref={ref} id={band.id === "top5" ? "tier-accounts" : undefined} className="ark-surface px-4 py-3">
      <summary className="flex cursor-pointer flex-wrap items-baseline justify-between gap-3">
        <span className="font-medium">{band.label}</span>
        <span className="text-sm text-muted">
          {accountLabel} · {money(band.revenue)} · {share(band.share)}
        </span>
      </summary>
      <p className="mt-2 text-xs text-muted">
        Bands rank Direct retailers by share of revenue in {periodLabel}. SKU count and revenue in the last 90 days are
        rolling from today.{" "}
        <Link href={href} className="font-semibold text-heading underline">
          {query.tier === band.id ? "Clear bookmark" : "Bookmark this band"}
        </Link>
      </p>
      {band.accounts.length === 0 ? (
        <p className="mt-3 text-sm text-muted">None in this band.</p>
      ) : (
        <ScrollRegion className="mt-3">
          <table className="w-full min-w-[880px] text-left text-sm">
            <thead className="text-xs uppercase tracking-[0.12em] text-muted">
              <tr>
                <th className="pb-2 font-medium">Account</th>
                <th className="pb-2 font-medium">City, state</th>
                <th className="pb-2 font-medium">SKUs (90d)</th>
                <th className="pb-2 font-medium">Revenue (90d)</th>
                <th className="pb-2 font-medium">Industry type</th>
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
    <tr className="border-t border-line align-top">
      <td className="py-2.5">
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