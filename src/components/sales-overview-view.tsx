import Link from "next/link";
import { formatMoney as money } from "@/lib/format/money";
import { KpiCard } from "@/components/kpi-card";
import { Panel } from "@/components/panel";
import { SalesChannelKpiSection } from "@/components/sales-channel-kpi-section";
import { SalesProductTypeList } from "@/components/sales-product-type-list";
import { SalesInset, SalesSection } from "@/components/sales-section";
import { channelAccent } from "@/lib/sales-channel-theme";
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
    <div className="flex flex-col gap-10">
      <section aria-label="Revenue" className="flex flex-col gap-4">
        <SalesChannelKpiSection
          channel="all"
          sectionTitle="Revenue"
          primary={{
            label: "Total revenue",
            value: money(report.total),
            delta: totalDelta(report.total, report.priorTotal, orderCount, period),
            tone: tone(report.total, report.priorTotal),
          }}
          metrics={report.methods.map((method) => ({
            label: method.label,
            value: money(method.revenue),
            delta: methodDelta(method),
            tone: method.status === "ready" ? tone(method.revenue, method.priorRevenue) : ("flat" as const),
            share: method.share,
          }))}
        />

        {report.distributorNote || report.unclassifiedOrders > 0 || report.enrichment?.shopifyAccounts ? (
          <aside className="rounded-xl border border-line/80 bg-cream/40 px-4 py-3 text-sm leading-relaxed text-muted">
            {report.distributorNote ? <p>{report.distributorNote}</p> : null}
            {report.unclassifiedOrders > 0 ? (
              <p className={report.distributorNote ? "mt-2" : ""}>
                {report.unclassifiedOrders.toLocaleString()} orders ({money(report.unclassifiedRevenue)}) sit outside
                these method totals. Sync Shopify on Data Sources if classification rules changed.
              </p>
            ) : null}
            {report.enrichment && report.enrichment.shopifyAccounts > 0 ? (
              <p className={report.distributorNote || report.unclassifiedOrders > 0 ? "mt-2" : ""}>
                HubSpot matched {percent(report.enrichment.hubspotMatched / report.enrichment.shopifyAccounts)} of{" "}
                {report.enrichment.shopifyAccounts.toLocaleString()} Shopify retailers. Industry type comes from HubSpot
                when the field is set, otherwise Shopify. {report.enrichment.needsType.toLocaleString()} accounts still
                need industry type.{" "}
                <Link href="/accounts?filter=needs-type" className="font-medium text-heading underline">
                  Review accounts
                </Link>
              </p>
            ) : null}
          </aside>
        ) : null}
      </section>

      <SalesToThroughPanel rows={report.distributorFlows} period={period} region={query.region} query={query} />

      <SalesOverviewTrends trends={report.trends} periodLabel={period.label} />

      <SalesSection
        title="Mix"
        symbol="◫"
        description="SKU and product family revenue for the period above. Shares use line revenue only."
      >
        <div className="grid gap-4 lg:grid-cols-2">
          <Panel title="Revenue by SKU" action={period.label} variant="refined">
            {report.skus.length === 0 ? (
              <p className="text-sm text-muted">
                {report.total > 0 && report.lineRevenue === 0
                  ? "Orders in this period have no line amounts yet."
                  : "No revenue in this period."}
              </p>
            ) : (
              <ScrollRegion>
                <SkuTable rows={report.skus} total={report.lineRevenue} />
              </ScrollRegion>
            )}
          </Panel>
          <Panel title="Revenue by product type" action={period.label} variant="refined">
            <SalesProductTypeList families={families} total={report.lineRevenue} barClassName={channelAccent("all").bar} />
          </Panel>
        </div>
      </SalesSection>

      <SalesSection
        id="accounts"
        title="Accounts"
        symbol="◎"
        description="Health counts are as of today for Direct retailers. KEHE, UNFI, and DSD partners stay out. Any later order on any channel keeps an account active."
      >
        <SalesInset>
          <p className="mb-4 text-xs font-medium uppercase tracking-[0.12em] text-muted">Health snapshot</p>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
            <CohortCard query={query} id="lifetime" value={count(report.health.lifetime)} delta="Ever ordered" glyph="∞" />
            <CohortCard
              query={query}
              id="active"
              value={count(report.health.active)}
              delta="Last order within 90 days"
              glyph="●"
            />
            <CohortCard query={query} id="at-risk" value={count(report.health.atRisk)} delta="90 to 150 days" glyph="◐" />
            <CohortCard query={query} id="past" value={count(report.health.past)} delta="Over 150 days" glyph="○" />
            <CohortCard
              query={query}
              id="prospects"
              value={count(report.health.prospects)}
              delta="Sample sent, no paid order"
              glyph="→"
            />
          </div>
        </SalesInset>

        <SalesInset className="mt-4">
          <p className="mb-1 text-xs font-medium uppercase tracking-[0.12em] text-muted">Retention</p>
          <p className="mb-4 text-sm text-muted">
            Uses {period.label}.{" "}
            {report.retention.allTime
              ? "All time counts retailers with one or two lifetime orders and no third purchase."
              : "In range counts buyers with one or two orders in the window and no ship date after the period end."}
          </p>
          <div className={`grid gap-3 sm:grid-cols-2 ${report.retention.allTime ? "xl:grid-cols-3" : "xl:grid-cols-4"}`}>
            <CohortCard query={query} id="ordered" value={count(report.retention.periodBuyers)} delta={period.label} glyph="#"/>
            <CohortCard
              query={query}
              id="one-two"
              value={rate(report.retention.oneTwo, report.retention.periodBuyers)}
              delta={rateDelta(
                report.retention.oneTwo,
                report.retention.periodBuyers,
                report.retention.allTime ? "never placed a third order" : "no reorder after period",
              )}
              glyph="2"
            />
            <CohortCard
              query={query}
              id="three-plus"
              value={rate(report.retention.threePlus, report.retention.periodBuyers)}
              delta={rateDelta(report.retention.threePlus, report.retention.periodBuyers, "of period buyers")}
              glyph="3+"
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
                glyph="↻"
              />
            ) : null}
          </div>
        </SalesInset>

        <SalesInset className="mt-4">
          <p className="mb-1 text-xs font-medium uppercase tracking-[0.12em] text-muted">First purchase cohorts</p>
          <p className="mb-4 text-sm text-muted">
            First retailer purchase in the window. Repurchase rates use paid Direct, KEHE, DSD, and UNFI orders. The window
            ends three months ago so a follow up order can land. These numbers ignore the Period filter.
          </p>
          <div className="grid gap-4 lg:grid-cols-2">
            <FirstBuyCard window={report.firstBuy.twelve} title="First purchase, 12 to 3 months ago" />
            <FirstBuyCard window={report.firstBuy.twentyFour} title="First purchase, 24 to 3 months ago" />
          </div>
        </SalesInset>

        {query.cohort && report.cohort ? (
          <Panel
            title={cohortTitle(query.cohort)}
            action={`${report.cohort.total.toLocaleString()} accounts`}
            variant="refined"
          >
            <ScrollRegion>
              <AccountList names={report.cohort.names} total={report.cohort.total} />
            </ScrollRegion>
          </Panel>
        ) : null}
      </SalesSection>

      <SalesSection
        title="Tiered Direct accounts"
        symbol="▴"
        description="Top Direct retailers in the selected region or industry type. Open a band for city, 90 day SKU count, 90 day revenue, and industry type."
      >
        <Panel title="Bands" action={period.label} variant="refined">
          {query.segmentValue ? (
            <p className="mb-4 text-sm text-muted">Filtered to {segmentLabel(query.segmentValue)}.</p>
          ) : null}
          <SegmentControls query={query} options={report.segmentOptions} />
          <div id="tier-accounts" className="mt-4">
            {report.tiers.every((band) => band.accounts.length === 0) ? (
              <p className="text-sm text-muted">No Direct retailer revenue in this period.</p>
            ) : (
              <SalesTierBands query={query} bands={report.tiers} periodLabel={period.label} />
            )}
          </div>
        </Panel>
      </SalesSection>

      <SalesSection title="Industry type" symbol="◔" description="Revenue and account count by HubSpot industry type.">
        <Panel title="Breakdown" action={period.label} variant="refined">
          <IndustryTypeSection
            rows={report.industry}
            countLabel="Accounts"
            emptyMessage="No accounts in this view."
            renderTypeExtras={(row) => industryTypeExtras(row as IndustryRow)}
          />
        </Panel>
      </SalesSection>
    </div>
  );
}

function CohortCard({
  query,
  id,
  value,
  delta,
  glyph,
}: {
  query: SalesQuery;
  id: CohortId;
  value: string;
  delta: string;
  glyph?: string;
}) {
  const open = query.cohort === id;
  const href = `/sales${salesQueryString(query, { cohort: open ? null : id })}${open ? "" : "#accounts"}`;
  return (
    <Link
      href={href}
      aria-current={open ? "true" : undefined}
      className={`block rounded-xl transition-shadow duration-200 ${open ? "ring-2 ring-sky ring-offset-2 ring-offset-cream" : ""}`}
    >
      <KpiCard label={cohortTitle(id)} value={value} delta={delta} tone="flat" flat glyph={glyph} />
    </Link>
  );
}

function SkuTable({ rows, total }: { rows: { sku: string; revenue: number }[]; total: number }) {
  return (
    <table className="sales-table w-full text-left text-sm">
      <thead>
        <tr>
          <th className="pb-2">SKU</th>
          <th className="pb-2">Revenue</th>
          <th className="pb-2">Share</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => {
          const portion = total > 0 ? row.revenue / total : 0;
          return (
            <tr key={row.sku}>
              <td className="font-medium text-heading">{row.sku}</td>
              <td className="tabular text-ink">{money(row.revenue)}</td>
              <td>
                <div className="flex flex-col gap-1">
                  <span className="tabular text-muted">{share(row.revenue, total)}</span>
                  {portion > 0 ? (
                    <span className="h-1 w-full max-w-[7rem] overflow-hidden rounded-full bg-heading/[0.06]">
                      <span
                        className="block h-full rounded-full bg-sky/80"
                        style={{ width: `${Math.min(100, Math.round(portion * 1000) / 10)}%` }}
                      />
                    </span>
                  ) : null}
                </div>
              </td>
            </tr>
          );
        })}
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
      <ul className="divide-y divide-line/80">
        {names.map((account) => (
          <li key={account.id} className="flex flex-wrap items-center gap-2 py-2.5 text-sm">
            <span className="font-medium text-heading">{account.name}</span>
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
    <div className="ark-surface ark-surface-flat rounded-xl border border-line/85 p-4 sm:p-5">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2 border-b border-line/70 pb-3">
        <h4 className="font-display text-base text-heading">{title}</h4>
        <p className="rounded-full bg-cream/70 px-2.5 py-0.5 text-xs font-medium text-muted">
          {formatSpan(window.from, window.to)}
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-lg bg-cream/30 px-3 py-2.5">
          <p className="text-xs font-medium text-muted">First purchase</p>
          <p className="mt-1 font-display text-2xl tabular-nums text-heading">{count(window.cohortSize)}</p>
        </div>
        <div className="rounded-lg bg-cream/30 px-3 py-2.5">
          <p className="text-xs font-medium text-muted">Second order or more</p>
          <p className="mt-1 font-display text-2xl tabular-nums text-heading">{rate(window.secondOrMore, window.cohortSize)}</p>
          <p className="mt-1 text-xs text-muted">{rateDelta(window.secondOrMore, window.cohortSize, "ordered again")}</p>
        </div>
        <div className="rounded-lg bg-cream/30 px-3 py-2.5">
          <p className="text-xs font-medium text-muted">Third order or more</p>
          <p className="mt-1 font-display text-2xl tabular-nums text-heading">{rate(window.thirdOrMore, window.cohortSize)}</p>
          <p className="mt-1 text-xs text-muted">{rateDelta(window.thirdOrMore, window.cohortSize, "reached a third order")}</p>
        </div>
      </div>
    </div>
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


export function compareLabel(period: ResolvedPeriod) {
  if (!period.compareFrom || !period.compareTo) return null;
  return formatSpan(period.compareFrom, period.compareTo);
}
