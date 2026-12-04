import { SalesLink } from "@/components/sales-filters";
import { Panel } from "@/components/panel";
import { SalesFlowCard } from "@/components/sales-flow-card";
import { SalesSection } from "@/components/sales-section";
import { ThroughRetailersButton } from "@/components/through-retailers-dialog";
import type { DistributorFlowRow } from "@/lib/sources/sales-to-through";
import { type RegionKey, type ResolvedPeriod, type SalesQuery } from "@/lib/sources/sales-overview-model";

const FLOW_GRID =
  "grid w-full grid-cols-[minmax(0,1fr)_5.5rem_minmax(0,1fr)_5.5rem_minmax(0,1fr)_5.5rem_minmax(0,1fr)] items-start";

const FLOW_VALUE = "font-display text-lg font-semibold tabular-nums text-heading";

const TO_ONLY_GRID = "grid w-full grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)] items-start gap-4";

export function SalesToThroughPanel({
  rows,
  period,
  region,
  channelLabel,
  query,
  partner = null,
  mode = "full",
}: {
  rows: DistributorFlowRow[];
  period: ResolvedPeriod;
  region: RegionKey;
  /** When set, renders a single-channel summary (no channel links column). */
  channelLabel?: string;
  query?: SalesQuery;
  partner?: string | null;
  /** Overview: invoice to distributors only. Channel tabs use full TO and THROUGH. */
  mode?: "full" | "to-only";
}) {
  const single = channelLabel != null;
  const toOnly = mode === "to-only" && !single;
  const title = single
    ? `${channelLabel} sales TO & sales THROUGH`
    : toOnly
      ? "Sales TO distributors"
      : "Sales TO & Sales THROUGH";
  const description = toOnly
    ? "HubSpot #B- invoices to KEHE, DSD, and UNFI for this period. Retailer sales through each distributor are on that channel tab."
    : "Sales TO is HubSpot #B- invoices to the distributor. Sales THROUGH is #K-, #DSD-, or #U- to stores. These rows stay separate from total revenue above.";

  return (
    <SalesSection title={title} symbol={toOnly ? "sales-to" : "sales-through"} description={description}>
      <Panel title={toOnly ? "Invoices by channel" : "By channel"} action={period.label} variant="refined">
        {region !== "nationwide" && !toOnly ? (
          <p className="mb-4 text-sm leading-relaxed text-muted">
            Sales TO stays nationwide. Warehouse invoices are not split by retailer state. Sales THROUGH uses the{" "}
            {region === "california" ? "California" : "Southeast"} filter.
          </p>
        ) : null}
        {toOnly && region !== "nationwide" ? (
          <p className="mb-4 text-sm leading-relaxed text-muted">
            Sales TO stays nationwide. Warehouse invoices are not split by retailer state.
          </p>
        ) : null}
        {single && rows[0] ? (
          <SingleFlow row={rows[0]} period={period} region={region} partner={partner} />
        ) : toOnly ? (
          <div className="overflow-x-auto text-sm">
            <div className="min-w-[280px]">
              <div
                className={`${TO_ONLY_GRID} border-b border-line/70 pb-2 text-center text-xs font-semibold uppercase tracking-[0.1em] text-muted`}
              >
                <div>Channel</div>
                <div>Sales TO</div>
              </div>
              {rows.map((row) => (
                <div key={row.channel} className={`${TO_ONLY_GRID} border-t border-line py-4`}>
                  <ChannelBlock row={row} query={query} />
                  <ToBlock row={row} period={period} region={region} />
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto text-sm">
            <div className="min-w-[720px]">
              <div
                className={`${FLOW_GRID} border-b border-line/70 pb-2 text-center text-xs font-semibold uppercase tracking-[0.1em] text-muted`}
              >
                <div>Sales TO</div>
                <div aria-hidden />
                <div>Channel</div>
                <div aria-hidden />
                <div>Sales THROUGH</div>
                <div aria-hidden />
                <div>Retailers</div>
              </div>
              {rows.map((row) => (
                <div key={row.channel} className={`${FLOW_GRID} border-t border-line py-4`}>
                  <ToBlock row={row} period={period} region={region} />
                  <FlowArrowBetween />
                  <ChannelBlock row={row} query={query} />
                  <FlowArrowBetween />
                  <ThroughBlock row={row} period={period} />
                  <FlowArrowBetween />
                  <RetailersBlock row={row} period={period} region={region} partner={partner} />
                </div>
              ))}
            </div>
          </div>
        )}
      </Panel>
    </SalesSection>
  );
}

function SingleFlow({
  row,
  period,
  region,
  partner,
}: {
  row: DistributorFlowRow;
  period: ResolvedPeriod;
  region: RegionKey;
  partner: string | null;
}) {
  return (
    <>
      <div className="flex flex-col gap-4 lg:hidden">
        <SalesFlowCard label="Sales TO" row={row} period={period} region={region} kind="to" />
        <SalesFlowCard label="Sales THROUGH" row={row} period={period} region={region} kind="through" />
      </div>
      <div className={`${FLOW_GRID} hidden min-w-0 lg:grid`}>
      <div className="min-w-0">
        <SalesFlowCard label="Sales TO" row={row} period={period} region={region} kind="to" />
      </div>
      <FlowArrowBetween />
      <div className="flex items-center justify-center rounded-xl border border-line/80 bg-cream/30 px-3 py-4 text-center">
        <span className={FLOW_VALUE}>{row.channel}</span>
      </div>
      <FlowArrowBetween />
      <div className="min-w-0">
        <SalesFlowCard label="Sales THROUGH" row={row} period={period} region={region} kind="through" />
      </div>
      <FlowArrowBetween />
      <div className="sales-channel-bordered flex flex-col justify-center rounded-xl border border-line/80 bg-paper px-3 py-4">
        <ThroughRetailersButton
          className="font-display text-lg font-semibold tabular-nums"
          channel={row.channel}
          region={region}
          from={period.from}
          to={period.to}
          periodLabel={period.label}
          partner={partner}
          count={row.salesThrough.retailers}
          throughRevenue={row.salesThrough.revenue}
        />
      </div>
    </div>
    </>
  );
}

function FlowArrowBetween() {
  return (
    <div className="flex w-full items-center justify-center pt-1.5" aria-hidden>
      <span className="sr-only"> flows to </span>
      <FlowArrowGraphic />
    </div>
  );
}

function FlowArrowGraphic() {
  return (
    <svg className="h-3.5 w-[4.25rem] text-sky" viewBox="0 0 68 14" fill="none" role="presentation">
      <line x1="1" y1="7" x2="52" y2="7" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M50 1.5 L67 7 L50 12.5 Z" fill="currentColor" />
    </svg>
  );
}

function ChannelBlock({ row, query }: { row: DistributorFlowRow; query?: SalesQuery }) {
  return (
    <div className="min-w-0 text-center">
      {query ? (
        <SalesLink
          query={query}
          patch={{ channel: row.channel.toLowerCase() as SalesQuery["channel"], partner: null }}
          className={`${FLOW_VALUE} underline-offset-2 hover:underline`}
        >
          {row.channel}
        </SalesLink>
      ) : (
        <span className={FLOW_VALUE}>{row.channel}</span>
      )}
    </div>
  );
}

function ThroughBlock({ row, period }: { row: DistributorFlowRow; period: ResolvedPeriod }) {
  return (
    <div className="min-w-0 text-center">
      <p className={FLOW_VALUE}>{money(row.salesThrough.revenue)}</p>
      <PriorCompare
        current={row.salesThrough.revenue}
        prior={row.salesThrough.priorRevenue}
        period={period}
        className="mt-1 text-xs"
      />
    </div>
  );
}

function RetailersBlock({
  row,
  period,
  region,
  partner,
}: {
  row: DistributorFlowRow;
  period: ResolvedPeriod;
  region: RegionKey;
  partner: string | null;
}) {
  return (
    <div className="min-w-0 text-center">
      <ThroughRetailersButton
        className="font-display text-lg font-semibold tabular-nums"
        channel={row.channel}
        region={region}
        from={period.from}
        to={period.to}
        periodLabel={period.label}
        partner={partner}
        count={row.salesThrough.retailers}
        throughRevenue={row.salesThrough.revenue}
      />
    </div>
  );
}

function ToBlock({ row, period, region }: { row: DistributorFlowRow; period: ResolvedPeriod; region: RegionKey }) {
  return (
    <div className="min-w-0 text-center">
      <p className={FLOW_VALUE}>{money(row.salesTo.revenue)}</p>
      <PriorCompare current={row.salesTo.revenue} prior={row.salesTo.priorRevenue} period={period} className="mt-1 text-xs" />
      <p className="mt-1 text-xs text-muted">
        {row.salesTo.orders > 0
          ? `${row.salesTo.orders.toLocaleString()} invoice${row.salesTo.orders === 1 ? "" : "s"}`
          : region !== "nationwide"
            ? "Not split by retailer state"
            : "No invoices in this period"}
      </p>
    </div>
  );
}

function PriorCompare({
  current,
  prior,
  period,
  className,
}: {
  current: number;
  prior: number | null;
  period: ResolvedPeriod;
  className?: string;
}) {
  if (prior == null || !period.from) return null;
  const label = priorDelta(current, prior);
  const tone = deltaTone(current, prior);
  const toneClass = tone === "up" ? "text-[#2f6b4f]" : tone === "down" ? "text-hibiscus" : "text-muted";
  return <p className={`${className ?? ""} ${toneClass}`.trim()}>{label}</p>;
}

function priorDelta(current: number, prior: number) {
  if (prior === 0) return "No prior-year revenue";
  const change = Math.round(((current - prior) / prior) * 100);
  const sign = change > 0 ? "+" : "";
  return `${sign}${change}% vs last year (${money(prior)})`;
}

function deltaTone(current: number, prior: number | null): "up" | "down" | "flat" {
  if (prior == null || prior === 0 || current === prior) return "flat";
  return current > prior ? "up" : "down";
}

function money(value: number) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(value);
}