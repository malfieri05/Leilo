"use client";

import { useMemo } from "react";
import { accountHref } from "@/lib/directory/links";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { HeadSelect, PageHead } from "@/components/page-head";
import { PageNote } from "@/components/page-note";
import { Panel } from "@/components/panel";
import { SlideToggle } from "@/components/slide-toggle";
import { formatMoney } from "@/lib/format/money";
import { customerTypeLabel } from "@/lib/sources/account-status-model";
import { chainsWithRevenue, groupChainsByIndustry } from "@/lib/sources/chain-account-industry";
import type { ChainAccountCard } from "@/lib/sources/chain-accounts";

const HUBSPOT_COMPANY = "https://app.hubspot.com/contacts/21506788/record/0-2";
const ALL_INDUSTRIES = "all";

export function ChainAccountsView({
  chains,
  today,
  industry,
  showZero,
}: {
  chains: ChainAccountCard[];
  today: string;
  industry: string;
  /** Also list chains with no revenue this year to date. */
  showZero: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const groups = useMemo(() => groupChainsByIndustry(chains), [chains]);
  const selected = groups.some((group) => group.industry === industry) ? industry : ALL_INDUSTRIES;
  const inIndustry = selected === ALL_INDUSTRIES ? chains : (groups.find((group) => group.industry === selected)?.accounts ?? []);
  const listed = chainsWithRevenue(inIndustry, showZero);
  const visible = groupChainsByIndustry(listed);
  const zeroCount = inIndustry.length - chainsWithRevenue(inIndustry, false).length;

  function push(key: string, value: string | null) {
    const next = new URLSearchParams(searchParams.toString());
    if (value == null) next.delete(key);
    else next.set(key, value);
    const query = next.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }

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
    <div className="flex flex-col gap-5">
      <PageHead>
        <HeadSelect
          label="Industry type"
          value={selected}
          onChange={(value) => push("industry", value === ALL_INDUSTRIES ? null : value)}
        >
          <option value={ALL_INDUSTRIES}>All industries</option>
          {groups.map((group) => (
            <option key={group.industry} value={group.industry}>
              {group.industry}
            </option>
          ))}
        </HeadSelect>
        <SlideToggle
          label="Accounts with no revenue this year"
          size="compact"
          value={showZero ? "all" : "revenue"}
          options={[
            { id: "revenue", label: "With YTD revenue" },
            { id: "all", label: "Show $0 accounts" },
          ]}
          onChange={(id) => push("zero", id === "all" ? "1" : null)}
        />
      </PageHead>
      <PageNote>
        HubSpot parent companies and their child locations, grouped by industry type. Only accounts with revenue this year to
        date are listed until you choose Show $0 accounts. Revenue is Direct plus KEHE, DSD,
        and UNFI sales through. Fill rate uses KEHE dollars ordered vs shipped over the prior 30 days when available. As
        of {formatDay(today)}.
      </PageNote>
      {showZero || zeroCount === 0 ? null : (
        <p className="text-sm text-muted">
          {listed.length.toLocaleString()} {listed.length === 1 ? "account" : "accounts"} with YTD revenue. {zeroCount.toLocaleString()} with $0 not shown.
        </p>
      )}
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
          label="Avg monthly revenue"
          value={chain.avgMonthlyRevPerLocation == null ? "—" : `${formatMoney(chain.avgMonthlyRevPerLocation)}${chain.runRate?.tooEarly ? " (too early)" : ""}`}
          detail={chainRunRateDetail(chain)}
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

/** Average of the locations' run rates, or a self-distribution chain's own (src/lib/run-rate.ts). */
function chainRunRateDetail(chain: ChainAccountCard) {
  const rate = chain.runRate;
  if (!rate || rate.monthly == null) return "No location with revenue in the last 12 full months";
  if (rate.chain) return `${formatMoney(rate.monthly * 12)} a year · self-distribution chain, all its revenue`;
  const early = rate.tooEarlyCount ? ` · ${rate.tooEarlyCount} too early, not counted` : "";
  return `${formatMoney(rate.monthly * 12)} a year · average of ${rate.counted} ${rate.counted === 1 ? "location" : "locations"}${early}`;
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
