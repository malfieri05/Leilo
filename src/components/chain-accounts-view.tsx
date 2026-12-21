"use client";

import { useMemo } from "react";
import { accountHref } from "@/lib/directory/links";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Panel } from "@/components/panel";
import { formatMoney } from "@/lib/format/money";
import { customerTypeLabel } from "@/lib/sources/account-status";
import { groupChainsByIndustry } from "@/lib/sources/chain-account-industry";
import type { ChainAccountCard } from "@/lib/sources/chain-accounts";

const HUBSPOT_COMPANY = "https://app.hubspot.com/contacts/21506788/record/0-2";
const ALL_INDUSTRIES = "all";

export function ChainAccountsView({
  chains,
  today,
  industry,
}: {
  chains: ChainAccountCard[];
  today: string;
  industry: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const groups = useMemo(() => groupChainsByIndustry(chains), [chains]);
  const selected = groups.some((group) => group.industry === industry) ? industry : ALL_INDUSTRIES;
  const visible = selected === ALL_INDUSTRIES ? groups : groups.filter((group) => group.industry === selected);

  if (chains.length === 0) {
    return (
      <Panel title="Chain Accounts" variant="refined">
        <p className="text-sm text-muted">
          No HubSpot parent companies found yet. Sync HubSpot companies so store locations link to their chain parents.
        </p>
      </Panel>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <p className="text-sm text-muted">
        HubSpot parent companies and their child locations, grouped by industry type. Revenue is Direct plus KEHE, DSD,
        and UNFI sales through. Fill rate uses KEHE dollars ordered vs shipped over the prior 30 days when available. As
        of {formatDay(today)}.
      </p>
      <div className="sticky top-16 z-20 rounded-xl border border-line bg-paper/95 px-4 py-3 backdrop-blur">
        <label className="flex flex-wrap items-center gap-3 text-sm text-ink">
          <span className="font-medium">Industry type</span>
          <select
            value={selected}
            onChange={(event) => {
              const next = new URLSearchParams(searchParams.toString());
              if (event.target.value === ALL_INDUSTRIES) next.delete("industry");
              else next.set("industry", event.target.value);
              const query = next.toString();
              router.replace(query ? `${pathname}?${query}` : pathname);
            }}
            className="max-w-full rounded-lg border border-line bg-paper px-3 py-2 text-sm text-ink"
          >
            <option value={ALL_INDUSTRIES}>All industries</option>
            {groups.map((group) => (
              <option key={group.industry} value={group.industry}>
                {group.industry}
              </option>
            ))}
          </select>
        </label>
      </div>
      {visible.map((group) => (
        <section key={group.industry} className="flex flex-col gap-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-display text-xl text-heading">{group.industry}</h2>
            <p className="text-sm text-muted">
              {group.accounts.length} {group.accounts.length === 1 ? "account" : "accounts"}
            </p>
          </div>
          <div className="grid gap-4 xl:grid-cols-2">
            {group.accounts.map((chain) => (
              <ChainCard key={chain.accountId} chain={chain} />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

function ChainCard({ chain }: { chain: ChainAccountCard }) {
  const hubspot =
    chain.hubspotExternalId != null && chain.hubspotExternalId !== ""
      ? `${HUBSPOT_COMPANY}/${chain.hubspotExternalId}`
      : null;
  const yoy = yoyLabel(chain.yoyRevenuePct);
  const fill = formatFill(chain.fillRatePrior30d);

  return (
    <Panel
      variant="refined"
      title={chain.name}
      titleHref={accountHref(chain.accountId)}
      titleAside={
        <p className="text-sm text-muted">
          Customer since{" "}
          <span className="font-medium text-heading">{formatDay(chain.firstOrderDate)}</span>
        </p>
      }
      action={
        hubspot ? (
          <a href={hubspot} className="text-xs font-medium text-warm underline" target="_blank" rel="noreferrer">
            HubSpot
          </a>
        ) : (
          `${chain.locationCount} locations`
        )
      }
    >
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Metric label="Total revenue" value={formatMoney(chain.revenueAllTime)} detail="All time" />
        <Metric label="Total revenue YTD" value={formatMoney(chain.revenueYtd)} detail="Year to date" />
        <Metric
          label="YoY growth"
          value={yoy.text}
          detail={
            chain.revenueYtdPrior > 0
              ? `${formatMoney(chain.revenueYtdPrior)} prior YTD`
              : "No prior-year revenue"
          }
          tone={yoy.tone}
        />
        <Metric
          label="Total locations"
          value={chain.locationCount.toLocaleString()}
          detail="Child companies"
        />
        <Metric label="Prior 90 days revenue" value={formatMoney(chain.revenuePrior90d)} detail="Last 90 days" />
        <Metric
          label="Avg monthly rev/location"
          value={chain.avgMonthlyRevPerLocation == null ? "—" : formatMoney(chain.avgMonthlyRevPerLocation)}
          detail="Total rev ÷ months since first order ÷ locations"
        />
        <Metric
          label="Customer type"
          value={chain.customerType ? customerTypeLabel(chain.customerType) : "—"}
          detail="HubSpot company type"
        />
        <Metric
          label="30-day fill rate"
          value={fill}
          detail={chain.fillRatePrior30d == null ? "No KEHE fill in window" : "KEHE $ shipped / ordered"}
        />
      </div>
    </Panel>
  );
}

function Metric({
  label,
  value,
  detail,
  tone = "flat",
}: {
  label: string;
  value: string;
  detail: string;
  tone?: "up" | "down" | "flat";
}) {
  const toneClass = tone === "up" ? "text-up" : tone === "down" ? "text-hibiscus" : "text-heading";
  return (
    <div className="rounded-xl border border-line/80 bg-cream/30 px-3 py-2.5">
      <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-muted">{label}</p>
      <p className={`mt-1 font-display text-xl tabular-nums leading-tight ${toneClass}`}>{value}</p>
      <p className="mt-0.5 text-xs text-muted">{detail}</p>
    </div>
  );
}

function formatDay(iso: string | null) {
  if (!iso) return "—";
  const date = new Date(`${iso.slice(0, 10)}T12:00:00`);
  if (Number.isNaN(date.getTime())) return iso.slice(0, 10);
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

function formatFill(fill: number | null) {
  if (fill == null) return "—";
  return `${(fill * 100).toFixed(1)}%`;
}

function yoyLabel(pct: number | null) {
  if (pct == null) return { text: "—", tone: "flat" as const };
  const change = Math.round(pct * 100);
  const sign = change > 0 ? "+" : "";
  return {
    text: `${sign}${change}%`,
    tone: change > 0 ? ("up" as const) : change < 0 ? ("down" as const) : ("flat" as const),
  };
}
