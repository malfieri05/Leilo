import Link from "next/link";
import { KpiCard } from "@/components/kpi-card";
import { Panel } from "@/components/panel";
import { IndustryTypeSection } from "@/components/industry-type-section";
import { ScrollRegion } from "@/components/scroll-region";
import { SalesToThroughPanel } from "@/components/sales-to-through-panel";
import { SegmentControls } from "@/components/sales-filters";
import { AccountStatusBadge } from "@/components/account-status-badge";
import { SalesOverviewTrends } from "@/components/sales-overview-trends";
import { SalesTierBands } from "@/components/sales-tier-bands";
import type { CohortWindowStats } from "@/lib/sources/cohort-retention";
import type { AccountName, IndustryRow, MethodCard, SalesOverview } from "@/lib/sources/sales-overview";
import {
  cohortTitle,
  formatSpan,
  salesQueryString,
  segmentLabel,
  type CohortId,
  type ResolvedPeriod,
  type SalesQuery,
} from "@/lib/sources/sales-overview-model";

export function SalesOverviewView({
  query,
  period,
  report,
}: {
  query: SalesQuery;
  period: ResolvedPeriod;
  report: Extract<SalesOverview, { state: "ready" }>;
}) {
  const orderCount = report.methods.reduce((sum, method) => sum + method.orders, 0);
  const families = report.families.filter((family) => family.family !== "Unmapped" || family.revenue > 0);
  return (
    <div className="flex flex-col gap-4">
      <section aria-label="Revenue">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <div className="sm:col-span-2 xl:col-span-4">
            <KpiCard
              label="Total revenue"
              value={money(report.total)}
              delta={totalDelta(report.total, report.priorTotal, orderCount, period)}
              tone={tone(report.total, report.priorTotal)}
            />
          </div>
          {report.methods.map((method) => (
            <KpiCard
              key={method.label}
              label={method.label}
              value={money(method.revenue)}
              delta={methodDelta(method)}
              tone={method.status === "ready" ? tone(method.revenue, method.priorRevenue) : "flat"}
            />
          ))}
        </div>
        {report.distributorNote ? <p className="mt-3 text-sm text-muted">{report.distributorNote}</p> : null}
        {report.unclassifiedOrders > 0 ? (
          <p className="mt-3 text-sm text-muted">
            {report.unclassifiedOrders.toLocaleString()} unclassified orders ({money(report.unclassifiedRevenue)}) are
            not in these method totals. Re-sync Shopify on Sources after rule changes.
          </p>
        ) : null}
        {report.enrichment && report.enrichment.shopifyAccounts > 0 ? (
          <p className="mt-3 text-sm text-muted">
            HubSpot match: {percent(report.enrichment.hubspotMatched / report.enrichment.shopifyAccounts)} of{" "}
            {report.enrichment.shopifyAccounts.toLocaleString()} Shopify retailers. Industry Type comes from the HubSpot
            company (Shopify only when HubSpot is blank). {report.enrichment.needsType.toLocaleString()} need Industry
            Type ·{" "}
            <Link href="/accounts?filter=needs-type" className="font-semibold text-heading underline">
              Review accounts
            </Link>
          </p>
        ) : null}
      </section>

      <SalesToThroughPanel rows={report.distributorFlows} period={period} region={query.region} query={query} />

      <SalesOverviewTrends trends={report.trends} periodLabel={period.label} />

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Revenue by SKU" action={period.label}>
          {report.skus.length === 0 ? (
            <p className="text-sm text-muted">
              {report.total > 0 && report.lineRevenue === 0
                ? "These orders have no line amounts yet, so SKU revenue is empty."
                : "No revenue in this period."}
            </p>
          ) : (
            <ScrollRegion>
              <SkuTable rows={report.skus} total={report.lineRevenue} />
            </ScrollRegion>
          )}
        </Panel>
        <Panel title="Revenue by product type" action={period.label}>
          <ul className="divide-y divide-line">
            {families.map((family) => (
              <li key={family.family} className="flex items-baseline justify-between gap-3 py-3">
                <span className="font-medium">{family.family}</span>
                <span className="text-sm text-muted">
                  {family.revenue > 0 ? (
                    <>
                      {money(family.revenue)}
                      <span className="ml-2">{share(family.revenue, report.lineRevenue)}</span>
                    </>
                  ) : (
                    "No revenue in this period"
                  )}
                </span>
              </li>
            ))}
          </ul>
        </Panel>
      </div>

      <section aria-label="Account health" className="flex flex-col gap-6">
        <div>
          <div className="mb-3">
            <h2 className="font-display text-xl text-heading">Account data</h2>
            <p className="mt-1 text-sm text-muted">
              Snapshot as of today for retailer accounts (KEHE, UNFI, and DSD partners excluded). A later order on any
              channel keeps the account Active.
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
            <CohortCard query={query} id="lifetime" value={count(report.health.lifetime)} delta="Ever ordered" />
            <CohortCard query={query} id="active" value={count(report.health.active)} delta="Last order within 90 days" />
            <CohortCard query={query} id="at-risk" value={count(report.health.atRisk)} delta="90 to 150 days" />
            <CohortCard query={query} id="past" value={count(report.health.past)} delta="More than 150 days" />
            <CohortCard
              query={query}
              id="prospects"
              value={count(report.health.prospects)}
              delta="Sample sent, never ordered"
            />
          </div>
        </div>

        <div>
          <div className="mb-3">
            <h2 className="font-display text-xl text-heading">Account retention</h2>
            <p className="mt-1 text-sm text-muted">
              Uses the Period filter above ({period.label}).{" "}
              {report.retention.allTime
                ? "All time: retailers with only one or two lifetime orders and no third purchase."
                : "In-range: buyers with 1–2 orders in the window and no ship date after the period end."}{" "}
              Pick Custom dates for a 6-month window or any other range.
            </p>
          </div>
          <div
            className={`grid gap-4 sm:grid-cols-2 ${report.retention.allTime ? "xl:grid-cols-3" : "xl:grid-cols-4"}`}
          >
            <CohortCard query={query} id="ordered" value={count(report.retention.periodBuyers)} delta={period.label} />
            <CohortCard
              query={query}
              id="one-two"
              value={rate(report.retention.oneTwo, report.retention.periodBuyers)}
              delta={rateDelta(
                report.retention.oneTwo,
                report.retention.periodBuyers,
                report.retention.allTime ? "never placed a 3rd order" : "no reorder after period",
              )}
            />
            <CohortCard
              query={query}
              id="three-plus"
              value={rate(report.retention.threePlus, report.retention.periodBuyers)}
              delta={rateDelta(report.retention.threePlus, report.retention.periodBuyers, "of period buyers")}
            />
            {!report.retention.allTime ? (
              <CohortCard
                query={query}
                id="year-recent"
                value={rate(report.retention.reorderedAfter, report.retention.periodBuyers)}
                delta={rateDelta(
                  report.retention.reorderedAfter,
                  report.retention.periodBuyers,
                  "shipped again after period end",
                )}
              />
            ) : null}
          </div>
        </div>

        <div>
          <div className="mb-3">
            <h2 className="font-display text-xl text-heading">First-buy cohorts</h2>
            <p className="mt-1 text-sm text-muted">
              Of accounts whose first retailer purchase fell in the window, the share that ordered a second time or a
              third time. Counts paid orders on Direct, KEHE, DSD, and UNFI. The window ends three months ago so a
              repurchase has time to land. These figures do not follow the Period filter.
            </p>
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <FirstBuyCard window={report.firstBuy.twelve} title="First purchase, 12 to 3 months ago" />
            <FirstBuyCard window={report.firstBuy.twentyFour} title="First purchase, 24 to 3 months ago" />
          </div>
        </div>

        {query.cohort && report.cohort ? (
          <div id="accounts">
            <Panel title={cohortTitle(query.cohort)} action={`${report.cohort.total.toLocaleString()} accounts`}>
              <ScrollRegion>
                <AccountList names={report.cohort.names} total={report.cohort.total} />
              </ScrollRegion>
            </Panel>
          </div>
        ) : null}
      </section>

      <Panel title="Tiered accounts" action={period.label}>
        <p className="mb-4 max-w-3xl text-sm text-muted">
          Spot top Direct retailers in the selected state or Industry Type. Use Region and tier segment below; open a band
          (for example Top 0–5%) to see account name, city and state, rolling 12-month revenue, and industry type. KEHE,
          UNFI, and DSD are excluded.
          {query.segmentValue ? ` Filtered to ${segmentLabel(query.segmentValue)}.` : ""}
        </p>
        <SegmentControls query={query} options={report.segmentOptions} />
        <div id="tier-accounts">
          {report.tiers.every((band) => band.accounts.length === 0) ? (
            <p className="text-sm text-muted">No Direct retailer revenue in this period.</p>
          ) : (
            <SalesTierBands query={query} bands={report.tiers} periodLabel={period.label} />
          )}
        </div>
      </Panel>

      <Panel title="Industry Type" action={period.label}>
        <IndustryTypeSection
          rows={report.industry}
          countLabel="Accounts"
          emptyMessage="No accounts in this view."
          renderTypeExtras={(row) => industryTypeExtras(row as IndustryRow)}
        />
      </Panel>
    </div>
  );
}

function CohortCard({
  query,
  id,
  value,
  delta,
}: {
  query: SalesQuery;
  id: CohortId;
  value: string;
  delta: string;
}) {
  const open = query.cohort === id;
  const href = `/sales${salesQueryString(query, { cohort: open ? null : id })}${open ? "" : "#accounts"}`;
  return (
    <Link
      href={href}
      aria-current={open ? "true" : undefined}
      className={`block rounded-[10px] transition-[transform,box-shadow] duration-200 ${open ? "ring-2 ring-sky ring-offset-2 ring-offset-cream" : ""}`}
    >
      <KpiCard label={cohortTitle(id)} value={value} delta={delta} tone="flat" />
    </Link>
  );
}

function SkuTable({ rows, total }: { rows: { sku: string; revenue: number }[]; total: number }) {
  return (
      <table className="w-full text-left text-sm">
        <thead className="text-xs uppercase tracking-[0.12em] text-muted">
          <tr>
            <th className="pb-3 font-medium">SKU</th>
            <th className="pb-3 font-medium">Revenue</th>
            <th className="pb-3 font-medium">Share</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.sku} className="border-t border-line">
              <td className="py-3 font-medium">{row.sku}</td>
              <td className="py-3">{money(row.revenue)}</td>
              <td className="py-3 text-muted">{share(row.revenue, total)}</td>
            </tr>
          ))}
        </tbody>
      </table>
  );
}

function industryTypeExtras(row: IndustryRow) {
  if (row.blankTotal <= 0) return null;
  return (
    <div className="mt-2 font-normal">
      <p className="text-xs font-semibold uppercase tracking-[0.08em] text-muted">
        Accounts missing a type ({row.blankTotal.toLocaleString()})
      </p>
      <ScrollRegion compact className="mt-1">
        <AccountList names={row.blankNames} total={row.blankTotal} />
      </ScrollRegion>
    </div>
  );
}

function AccountList({ names, total }: { names: AccountName[]; total: number }) {
  if (names.length === 0) return <p className="text-sm text-muted">No accounts in this group.</p>;
  return (
    <>
      <ul className="divide-y divide-line">
        {names.map((account) => (
          <li key={account.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
            <span>{account.name}</span>
            {account.accountStatus ? <AccountStatusBadge status={account.accountStatus} /> : null}
          </li>
        ))}
      </ul>
      {total > names.length ? (
        <p className="mt-2 text-sm text-muted">
          Showing {names.length.toLocaleString()} of {total.toLocaleString()}.
        </p>
      ) : null}
    </>
  );
}

function FirstBuyCard({ window, title }: { window: CohortWindowStats; title: string }) {
  return (
    <Panel title={title} action={formatSpan(window.from, window.to)}>
      <div className="grid gap-3 sm:grid-cols-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.1em] text-muted">First-time accounts</p>
          <p className="mt-1 font-display text-2xl tabular-nums text-heading">{count(window.cohortSize)}</p>
        </div>
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.1em] text-muted">2nd order or more</p>
          <p className="mt-1 font-display text-2xl tabular-nums text-heading">{rate(window.secondOrMore, window.cohortSize)}</p>
          <p className="mt-1 text-xs text-muted">{rateDelta(window.secondOrMore, window.cohortSize, "ordered again")}</p>
        </div>
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.1em] text-muted">3rd order or more</p>
          <p className="mt-1 font-display text-2xl tabular-nums text-heading">{rate(window.thirdOrMore, window.cohortSize)}</p>
          <p className="mt-1 text-xs text-muted">{rateDelta(window.thirdOrMore, window.cohortSize, "reached a third order")}</p>
        </div>
      </div>
    </Panel>
  );
}

function methodDelta(method: MethodCard) {
  if (method.status === "none-landed") return "No orders landed";
  if (method.status === "not-in-region") return "Not split by retailer state";
  if (method.status === "none-in-view") return "No orders in this view";
  if (method.status === "none-in-period") return "No orders in this period";
  const portion = method.share == null ? "" : `${percent(method.share)} of revenue · `;
  return `${portion}${orderCountLabel(method.orders)}${priorSuffix(method.revenue, method.priorRevenue)}`;
}

function totalDelta(current: number, prior: number | null, orders: number, period: ResolvedPeriod) {
  if (!period.from) return `${orderCountLabel(orders)} · All time`;
  return `${orderCountLabel(orders)}${priorSuffix(current, prior)}`;
}

function priorSuffix(current: number, prior: number | null) {
  if (prior == null) return "";
  if (prior === 0) return " · No prior-year revenue";
  const change = Math.round(((current - prior) / prior) * 100);
  const sign = change > 0 ? "+" : "";
  return ` · ${sign}${change}% vs last year (${money(prior)})`;
}

function tone(current: number, prior: number | null): "up" | "down" | "flat" {
  if (prior == null || prior === 0 || current === prior) return "flat";
  return current > prior ? "up" : "down";
}

function rate(part: number, whole: number) {
  if (whole === 0) return "—";
  return percent(part / whole);
}

function rateDelta(part: number, whole: number, note: string) {
  if (whole === 0) return "No buyers in that window";
  return `${part.toLocaleString()} of ${whole.toLocaleString()} · ${note}`;
}

function share(part: number, whole: number) {
  if (whole <= 0) return "—";
  return percent(part / whole);
}

function percent(value: number) {
  return `${Math.round(value * 100)}%`;
}

function orderCountLabel(value: number) {
  return countNoun(value, "order", "orders");
}

function countNoun(value: number, singular: string, plural: string) {
  return `${value.toLocaleString()} ${value === 1 ? singular : plural}`;
}

function count(value: number) {
  return value.toLocaleString();
}

function money(value: number) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(value);
}

export function compareLabel(period: ResolvedPeriod) {
  if (!period.compareFrom || !period.compareTo) return null;
  return formatSpan(period.compareFrom, period.compareTo);
}
