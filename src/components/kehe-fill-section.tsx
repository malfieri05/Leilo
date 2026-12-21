import type { ReactNode } from "react";
import Link from "next/link";
import { companyLocationHref, rollupHref } from "@/lib/directory/links";
import { KeheFillChart } from "@/components/kehe-fill-chart";
import { KpiCard } from "@/components/kpi-card";
import { Panel } from "@/components/panel";
import { SalesSection } from "@/components/sales-section";
import { ScrollRegion } from "@/components/scroll-region";
import { formatMoney } from "@/lib/format/money";
import {
  FILL_CHAIN_TIP,
  FILL_INDUSTRY_TIP,
  FILL_LOWEST_TIP,
  FILL_REP_TIP,
  FILL_STATE_TIP,
  FILL_STORE_TIP,
  FILL_STREAK_TIP,
  FILL_WEEKLY_TIP,
  fillHeadlineTip,
} from "@/lib/sales-card-info";
import { fillInventoryHref, salesHref } from "@/lib/sales-channel";
import type { FillBreakdownRow, FillHeadline, FillStoreRow, KeheFillReport } from "@/lib/sources/kehe-fill-model";
import type { ResolvedPeriod, SalesQuery } from "@/lib/sources/sales-overview-model";

const HUBSPOT_COMPANY = "https://app.hubspot.com/contacts/21506788/record/0-2";

export function KeheFillSection({
  fill,
  query,
  period,
  syncedAt,
  pathMode = "sales",
  afterWeeklyFill,
}: {
  fill: KeheFillReport;
  query: SalesQuery;
  period: ResolvedPeriod;
  syncedAt: string | null;
  pathMode?: "sales" | "fill-inventory";
  afterWeeklyFill?: ReactNode;
}) {
  return (
    <SalesSection
      id="kehe-fill"
      title="KEHE Fill Rate"
      channel="kehe"
      description="Dollars shipped divided by dollars ordered. Weeks that shipped $0 stay in the total."
    >
      <p className="text-sm text-muted">
        Data as of {weekLabel(fill.latestWeek)}. HubSpot sync {when(syncedAt)}.
      </p>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <HeadlineCard
          query={query}
          period={period}
          headline={fill.headlines.latest}
          label="Latest week"
          pathMode={pathMode}
        />
        <HeadlineCard
          query={query}
          period={period}
          headline={fill.headlines.weeks13}
          label="Last 13 weeks"
          pathMode={pathMode}
        />
        <HeadlineCard
          query={query}
          period={period}
          headline={fill.headlines.ytd}
          label="Year to date"
          pathMode={pathMode}
        />
        <HeadlineCard
          query={query}
          period={period}
          headline={fill.headlines.allTime}
          label="All time"
          pathMode={pathMode}
        />
      </div>
      <Panel variant="refined" title="Weekly fill" action={period.label} infoTip={FILL_WEEKLY_TIP}>
        <KeheFillChart weeks={fill.weeks} />
      </Panel>
      {afterWeeklyFill}
      <div className="grid gap-4 lg:grid-cols-2">
        <FillPanel title="By chain" action={period.label} name="Chain" rows={fill.chains} infoTip={FILL_CHAIN_TIP} />
        <FillPanel title="By industry type" action={period.label} name="Industry type" rows={fill.industries} infoTip={FILL_INDUSTRY_TIP} />
        <FillPanel title="By sales territory" action={period.label} name="Sales territory" rows={fill.owners} infoTip={FILL_REP_TIP} />
        <FillPanel title="By state" action={period.label} name="State" rows={fill.states} infoTip={FILL_STATE_TIP} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <StorePanel
          title="Lowest fill"
          action="At least $100 ordered"
          query={query}
          rows={fill.lowest}
          empty="No store ordered $100 or more in this period."
          pathMode={pathMode}
          infoTip={FILL_LOWEST_TIP}
        />
        <StorePanel
          title="0% fill in a row"
          action={period.label}
          query={query}
          rows={fill.streaks}
          empty="No store shipped $0 for two weeks in a row."
          pathMode={pathMode}
          infoTip={FILL_STREAK_TIP}
        />
      </div>
      <StoreHistory fill={fill} query={query} period={period} pathMode={pathMode} />
    </SalesSection>
  );
}

function HeadlineCard({
  query,
  period,
  headline,
  label,
  pathMode,
}: {
  query: SalesQuery;
  period: ResolvedPeriod;
  headline: FillHeadline;
  label: string;
  pathMode: "sales" | "fill-inventory";
}) {
  const active = headlineActive(period, headline);
  return (
    <Link
      href={rangeHref(query, headline, pathMode)}
      className={`block rounded-2xl ${active ? "outline outline-2 outline-[#f5c061]" : ""}`}
    >
      <KpiCard
        accent="kehe"
        label={label}
        value={formatFillPercent(headline.fill)}
        delta={moneyLine(headline.ordered, headline.shipped)}
        tone="flat"
        flat
        infoTip={fillHeadlineTip(label)}
      />
    </Link>
  );
}

function FillPanel({
  title,
  action,
  name,
  rows,
  infoTip,
}: {
  title: string;
  action: string;
  name: string;
  rows: FillBreakdownRow[];
  infoTip?: string;
}) {
  return (
    <Panel variant="refined" title={title} action={action} infoTip={infoTip}>
      {rows.length === 0 ? (
        <p className="text-sm text-muted">No KEHE orders in this period.</p>
      ) : (
        <ScrollRegion tall>
          <FillTable name={name} rows={rows.map((row) => ({ ...row, href: rollupHref(row.key) }))} />
        </ScrollRegion>
      )}
    </Panel>
  );
}

function StorePanel({
  title,
  action,
  query,
  rows,
  empty,
  pathMode,
  infoTip,
}: {
  title: string;
  action: string;
  query: SalesQuery;
  rows: FillStoreRow[];
  empty: string;
  pathMode: "sales" | "fill-inventory";
  infoTip?: string;
}) {
  return (
    <Panel variant="refined" title={title} action={action} infoTip={infoTip}>
      {rows.length === 0 ? (
        <p className="text-sm text-muted">{empty}</p>
      ) : (
        <ScrollRegion tall>
          <FillTable
            name="Store"
            rows={rows.map((row) => ({ ...row, key: row.accountId, label: row.name }))}
            storeHref={(accountId) => storeHref(query, accountId, pathMode)}
          />
        </ScrollRegion>
      )}
    </Panel>
  );
}

function StoreHistory({
  fill,
  query,
  period,
  pathMode,
}: {
  fill: KeheFillReport;
  query: SalesQuery;
  period: ResolvedPeriod;
  pathMode: "sales" | "fill-inventory";
}) {
  const store = fill.store;
  if (!store) return null;
  const hubspot = store.externalId ? `${HUBSPOT_COMPANY}/${store.externalId}` : null;
  const closeHref = pathMode === "fill-inventory" ? fillInventoryHref(query) : salesHref(query);
  return (
    <Panel
      variant="refined"
      title={store.name}
      titleHref={companyLocationHref(store.accountId)}
      action={period.label}
      infoTip={FILL_STORE_TIP}
    >
      <div id="kehe-fill-store" className="mb-3 flex flex-wrap items-baseline gap-3 text-sm">
        {hubspot ? (
          <a href={hubspot} className="font-medium text-warm underline" target="_blank" rel="noreferrer">
            HubSpot record
          </a>
        ) : null}
        <Link href={`${closeHref}#kehe-fill`} className="text-muted underline">
          Close
        </Link>
      </div>
      {store.weeks.length === 0 ? (
        <p className="text-sm text-muted">No KEHE orders for this store in this period.</p>
      ) : (
        <ScrollRegion tall>
          <FillTable name="Week" rows={store.weeks.map((week) => ({ ...week, key: week.week, label: weekLabel(week.week), zeroWeeks: week.ordered > 0 && week.shipped <= 0 ? 1 : 0 }))} />
        </ScrollRegion>
      )}
    </Panel>
  );
}

function FillTable({
  name,
  rows,
  storeHref: hrefFor,
}: {
  name: string;
  rows: {
    key: string;
    label: string;
    ordered: number;
    shipped: number;
    fill: number | null;
    zeroWeeks: number;
    accountId?: string;
    /** Page the name opens when it is not a store row (a chain account). */
    href?: string | null;
  }[];
  storeHref?: (accountId: string) => string;
}) {
  return (
    <table className="sales-table w-full min-w-[560px] text-center text-sm">
      <thead>
        <tr>
          <th className="pb-2">{name}</th>
          <th className="pb-2 text-center">$ Ordered</th>
          <th className="pb-2 text-center">$ Shipped</th>
          <th className="pb-2 text-center">Fill rate</th>
          <th className="pb-2 text-center">0% weeks</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.key}>
            <td className="py-2">
              {hrefFor && row.accountId ? (
                <Link href={hrefFor(row.accountId)} className="font-medium text-heading hover:underline">
                  {row.label}
                </Link>
              ) : row.href ? (
                <Link href={row.href} className="name-link">
                  {row.label}
                </Link>
              ) : (
                row.label
              )}
            </td>
            <td className="py-2 text-center tabular-nums">{formatFillMoney(row.ordered)}</td>
            <td className="py-2 text-center tabular-nums">{formatFillMoney(row.shipped)}</td>
            <td className="py-2 text-center tabular-nums">{formatFillPercent(row.fill)}</td>
            <td className="py-2 text-center tabular-nums">{row.zeroWeeks.toLocaleString()}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function pathHref(query: SalesQuery, pathMode: "sales" | "fill-inventory", patch: Partial<SalesQuery> = {}) {
  return pathMode === "fill-inventory" ? fillInventoryHref(query, patch) : salesHref(query, patch);
}

function rangeHref(query: SalesQuery, headline: FillHeadline, pathMode: "sales" | "fill-inventory") {
  if (headline.key === "all") return `${pathHref(query, pathMode, { range: "all", from: null, to: null })}#kehe-fill`;
  if (headline.key === "ytd") return `${pathHref(query, pathMode, { range: "ytd", from: null, to: null })}#kehe-fill`;
  if (!headline.from || !headline.to) return `${pathHref(query, pathMode)}#kehe-fill`;
  return `${pathHref(query, pathMode, { range: "custom", from: headline.from, to: headline.to })}#kehe-fill`;
}

function storeHref(query: SalesQuery, accountId: string, pathMode: "sales" | "fill-inventory") {
  const href = pathHref(query, pathMode);
  return `${href}${href.includes("?") ? "&" : "?"}store=${encodeURIComponent(accountId)}#kehe-fill-store`;
}

function headlineActive(period: ResolvedPeriod, headline: FillHeadline) {
  if (headline.key === "ytd") return period.key === "ytd";
  if (headline.key === "all") return period.key === "all";
  return Boolean(headline.from && headline.to && period.from === headline.from && period.to === headline.to);
}

function moneyLine(ordered: number, shipped: number) {
  if (!(ordered > 0)) return "Nothing ordered";
  return `${formatFillMoney(ordered)} ordered · ${formatFillMoney(shipped)} shipped`;
}

export function formatFillMoney(value: number) {
  return formatMoney(value);
}

export function formatFillPercent(fill: number | null) {
  if (fill == null) return "—";
  return `${(fill * 100).toFixed(2)}%`;
}

function weekLabel(iso: string | null) {
  if (!iso) return "—";
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

function when(value: string | null) {
  if (!value) return "not imported";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}
