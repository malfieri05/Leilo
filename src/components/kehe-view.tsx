import Link from "next/link";
import { KeheFillSection, formatFillMoney, formatFillPercent } from "@/components/kehe-fill-section";
import { KeheStockChart } from "@/components/kehe-stock-chart";
import { KeheTrendPanels } from "@/components/kehe-trend-panels";
import { SalesChannelKpiSection } from "@/components/sales-channel-kpi-section";
import { SalesChannelSynopsis } from "@/components/sales-channel-synopsis";
import { mixChartSlices } from "@/components/industry-chart-slices";
import { MixRevenuePanel } from "@/components/mix-revenue-panel";
import { SalesProductTypeList } from "@/components/sales-product-type-list";
import { SalesSection } from "@/components/sales-section";
import { CustomerTypeCounts, lifetimeTypeCard } from "@/components/customer-type-counts";
import { Panel } from "@/components/panel";
import { channelAccent } from "@/lib/sales-channel-theme";
import { AccountLocationLeaders } from "@/components/account-location-leaders";
import { IndustryTypeSection } from "@/components/industry-type-section";
import { ScrollRegion } from "@/components/scroll-region";
import { SalesToThroughPanel } from "@/components/sales-to-through-panel";
import type { KeheOverview, KeheStockCell } from "@/lib/sources/kehe-overview";
import type { RegionKey, ResolvedPeriod, SalesQuery } from "@/lib/sources/sales-overview-model";
import type { StockFlag } from "@/lib/sources/kehe-stock-flags";
import { formatMoney as money } from "@/lib/format/money";

export function KeheView({
  report,
  period,
  region,
  query,
}: {
  report: Extract<KeheOverview, { state: "ready" }>;
  period: ResolvedPeriod;
  region: RegionKey;
  query: SalesQuery;
}) {
  const families = report.families.filter((family) => family.family !== "Unmapped" || family.revenue > 0);
  const lineTotal = families.reduce((sum, family) => sum + family.revenue, 0);
  const accent = channelAccent("kehe");

  return (
    <div className="flex flex-col gap-10">
      <SalesChannelSynopsis
        channel="kehe"
        meta={
          <>
            HubSpot sales {when(report.salesSyncedAt)}. Last stock file {when(report.stockSyncedAt)}.{" "}
            <Link href="/sources" className="font-medium text-warm underline">
              Data Sources
            </Link>
            . KEHE through is HubSpot #K- orders. Stock still comes from the KEHE stock sheet.
            {fileNote(report.latestShip, period.to)}
          </>
        }
        tip={
          <>
            SKU columns use names from the{" "}
            <Link href="/skus" className="font-medium text-warm underline">
              master SKU list
            </Link>{" "}
            when UPC or KEHE codes match. Upload the pricelist on Data Sources if you still see raw codes. Upsell gaps live on{" "}
            <Link href="/leads" className="font-medium text-warm underline">
              New Business
            </Link>
            .
          </>
        }
      />

      <SalesSection
        title="KEHE revenue"
        channel="kehe"
        description="HubSpot #K- sales through to retailers. Not counted in Sales Overview topline."
      >
        <SalesChannelKpiSection
          channel="kehe"
          primary={{
            label: "Total revenue",
            value: money(report.revenue),
            delta: priorDelta(report.revenue, report.priorRevenue),
            tone: tone(report.revenue, report.priorRevenue),
          }}
          trend={report.revenueTrend}
          trendEmptyMessage="No KEHE through revenue in this period."
          metrics={[
            { label: "Locations", value: count(report.locations), delta: period.label, tone: "flat" },
            { label: "Accounts", value: count(report.accounts), delta: `Parent companies · ${period.label}`, tone: "flat" },
            { label: "SKUs carried", value: count(report.skusCarried), delta: "Distinct SKUs shipped", tone: "flat" },
            { label: "Total PODs", value: count(report.pods), delta: "Retailer × SKU", tone: "flat", glyph: "×" },
            {
              label: "Fill rate",
              value: formatFillPercent(report.fillRate),
              delta:
                report.dollarsOrdered > 0
                  ? `${formatFillMoney(report.dollarsShipped)} shipped / ${formatFillMoney(report.dollarsOrdered)} ordered`
                  : "No product ordered on these orders",
              tone: "flat",
            },
          ]}
        />
      </SalesSection>

      <KeheFillSection fill={report.fill} query={query} period={period} syncedAt={report.salesSyncedAt} />

      <SalesToThroughPanel
        rows={[report.distributorFlow]}
        period={period}
        region={region}
        channelLabel="KEHE"
      />

      <SalesSection title="Trends" symbol="trends">
        <KeheTrendPanels
          revenueTrend={report.revenueTrend}
          accountsTrend={report.accountsTrend}
          periodLabel={period.label}
        />
      </SalesSection>

      <SalesSection
        title="Top KEHE retailers"
        symbol="top-accounts"
        description="Stores rolled up to the HubSpot parent."
      >
        <AccountLocationLeaders
          locations={report.topRetailers}
          accounts={report.accountLeaders}
          periodLabel={period.label}
          emptyMessage="No KEHE through revenue in this period."
          showDetail={false}
          tall
          grain="account"
        />
      </SalesSection>

      <SalesSection
        title="Top locations"
        symbol="top-accounts"
        description="Each store with through revenue in this period."
      >
        <AccountLocationLeaders
          locations={report.topRetailers}
          accounts={report.accountLeaders}
          periodLabel={period.label}
          emptyMessage="No KEHE through revenue in this period."
          locationName="Location"
          showDetail={false}
          tall
          grain="location"
        />
      </SalesSection>

      <div className="grid gap-4 lg:grid-cols-2">
        <MixRevenuePanel
          title="KEHE Revenue by SKU"
          periodLabel={period.label}
          chartLabel="KEHE revenue by SKU"
          slices={mixChartSlices(
            report.skus.map((row) => ({ label: row.sku, revenue: row.revenue })),
            lineTotal,
          )}
        >
          {report.skus.length === 0 ? (
            <EmptySales />
          ) : (
            <ScrollRegion>
              <SkuTable rows={report.skus} />
            </ScrollRegion>
          )}
        </MixRevenuePanel>
        <MixRevenuePanel
          title="KEHE Revenue by Product Type"
          periodLabel={period.label}
          chartLabel="KEHE revenue by product type"
          slices={mixChartSlices(
            families.map((family) => ({ label: family.family, revenue: family.revenue })),
            lineTotal,
          )}
        >
          {families.every((family) => family.revenue === 0) ? (
            <EmptySales />
          ) : (
            <SalesProductTypeList families={families} total={lineTotal} barClassName={accent.bar} />
          )}
        </MixRevenuePanel>
      </div>

      <Panel variant="refined" title="KEHE PODs by SKU" action={period.label}>
        {report.skus.length === 0 ? (
          <EmptySales />
        ) : (
          <ScrollRegion>
            <SkuTable rows={report.skus} pods />
          </ScrollRegion>
        )}
      </Panel>

      <Panel variant="refined" title="KEHE Revenue by Industry Type" action={period.label}>
        <IndustryTypeSection
          rows={report.industry}
          countLabel="Locations"
          emptyMessage="No KEHE revenue in this period."
        />
      </Panel>

      <Panel variant="refined" title="KEHE DC stock status" action={report.stockSyncedAt ? "Latest pull" : "No pull yet"}>
        {report.warnings.length > 0 ? (
          <ul className="mb-4 space-y-1 text-sm text-hibiscus">
            {report.warnings.map((warning) => (
              <li key={warning.code}>{warning.message}</li>
            ))}
          </ul>
        ) : null}
        {report.stock.length === 0 && report.nearMisses.length === 0 ? (
          <p className="text-sm text-muted">
            No stock snapshot yet. On Sources, import a Stock Status CSV and choose Stock Status Report.
          </p>
        ) : (
          <>
            <KeheStockChart cells={cellsForStockChart(report.stock)} history={report.stockHistory} />
            <StockLegend />
            <p className="mb-4 text-sm text-muted">
              Each cell has two figures. The top number is weeks on hand: predicted weeks of that SKU’s inventory at the
              DC. The bottom number is weeks on PO: predicted weeks of that SKU’s inventory on purchase order. The box
              on the right is those two added together. Color uses that total.
            </p>
            <StockGrid cells={report.stock} />
            {report.nearMisses.length > 0 ? (
              <div className="mt-4">
                <p className="text-sm font-semibold text-heading">Near misses ({report.nearMisses.length})</p>
                <p className="mt-1 text-sm text-muted">
                  These SKUs meet the sales-order test, but neither weeks figure is above 8, so they are not green.
                </p>
                <ScrollRegion className="mt-2">
                  <ul className="divide-y divide-line text-sm">
                    {report.nearMisses.map((cell) => (
                      <li key={`${cell.dcCode}-${cell.upc}`} className="py-2">
                        {cell.dcName} · {cell.description || cell.upc}
                      </li>
                    ))}
                  </ul>
                </ScrollRegion>
              </div>
            ) : null}
          </>
        )}
      </Panel>

      <Panel variant="refined" title="New KEHE retailers" action={period.label}>
        {report.newAccounts.length === 0 ? (
          <p className="text-sm text-muted">No first-time KEHE retailers in this period.</p>
        ) : (
          <NameList names={report.newAccounts.map((account) => account.name)} />
        )}
      </Panel>
      <Panel variant="refined" title="HubSpot type" action={period.label}>
        <CustomerTypeCounts leading={lifetimeTypeCard(report.health.lifetime)} types={report.health.types} />
      </Panel>
    </div>
  );
}

function StockGrid({ cells }: { cells: KeheStockCell[] }) {
  const flagged = cells.filter((cell) => cell.flag !== "none");
  const upcs = [...new Set(flagged.map((cell) => cell.upc))].slice(0, 16);
  const dcs = [...new Map(flagged.map((cell) => [cell.dcCode, cell.dcName])).entries()];
  if (upcs.length === 0) return <p className="text-sm text-muted">No flagged DC and SKU pairs in the latest pull.</p>;
  const lookup = new Map(flagged.map((cell) => [`${cell.dcCode}|${cell.upc}`, cell]));
  const productLabel = new Map(flagged.map((cell) => [cell.upc, cell.description || cell.upc]));
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[720px] border-separate border-spacing-y-2 text-left text-xs">
        <thead>
          <tr>
            <th className="pb-1 pr-3 font-medium text-muted">KEHE DC</th>
            {upcs.map((upc) => {
              const label = productLabel.get(upc) ?? upc;
              return (
                <th key={upc} className="max-w-[8rem] truncate pb-1 px-2 font-medium text-muted" title={label}>
                  {label}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {dcs.map(([code, name]) => (
            <tr key={code}>
              <th className="rounded-l-xl border border-line/80 bg-cream/40 px-3 py-3 text-left align-middle">
                <span className="block text-[10px] font-semibold uppercase tracking-wide text-muted">DC {code}</span>
                <span className="mt-0.5 block text-sm font-semibold text-heading">{name}</span>
              </th>
              {upcs.map((upc, index) => {
                const cell = lookup.get(`${code}|${upc}`);
                const last = index === upcs.length - 1;
                return (
                  <td
                    key={upc}
                    className={`border-y border-line/80 bg-paper px-2 py-3 align-middle ${last ? "rounded-r-xl border-r" : ""}`}
                  >
                    {cell ? (
                      <span
                        title={`${cell.dcName} · ${cell.description ?? upc}: ${formatWeeks(cell.weeksOnHand)} weeks on hand, ${formatWeeks(cell.weeksOnPo)} weeks on purchase order, ${formatWeeks(cell.combinedWeeks)} combined. ${cell.note ?? ""}`}
                        className="inline-flex items-stretch overflow-hidden rounded"
                      >
                        <span
                          className={`inline-flex min-w-10 flex-col items-center px-1.5 py-1 font-semibold leading-tight tabular-nums ${flagClass(cell.flag)}`}
                        >
                          <span>{formatWeeks(cell.weeksOnHand)}</span>
                          <span className="text-[10px] font-medium opacity-80">{formatWeeks(cell.weeksOnPo)}</span>
                        </span>
                        <span
                          className={`inline-flex min-w-9 items-center justify-center border-l border-white/25 px-1.5 text-sm font-semibold tabular-nums ${flagClass(cell.flag)}`}
                        >
                          {formatWeeks(cell.combinedWeeks)}
                        </span>
                      </span>
                    ) : (
                      <span className="text-muted">—</span>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function StockLegend() {
  const items: { flag: StockFlag; label: string }[] = [
    { flag: "red", label: "Under 3 weeks" },
    { flag: "orange", label: "Under 5" },
    { flag: "yellow", label: "Under 7" },
    { flag: "green", label: "Heavy demand" },
  ];
  return (
    <ul className="mb-4 flex flex-wrap gap-3 text-xs">
      {items.map((item) => (
        <li key={item.flag} className="flex items-center gap-2">
          <span className={`inline-block h-3 w-3 rounded-sm ${flagClass(item.flag)}`} />
          {item.label}
        </li>
      ))}
    </ul>
  );
}

function formatWeeks(value: number) {
  if (!Number.isFinite(value)) return "—";
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

function flagClass(flag: StockFlag) {
  if (flag === "red") return "bg-[#b42318] text-white";
  if (flag === "orange") return "bg-[#f5c061] text-slate";
  if (flag === "yellow") return "bg-[#f4eeda] text-slate";
  if (flag === "green") return "bg-[#2f6b4f] text-white";
  return "bg-line text-muted";
}

function SkuTable({
  rows,
  pods = false,
}: {
  rows: { sku: string; productName: string; revenue: number; pods: number }[];
  pods?: boolean;
}) {
  return (
    <table className="sales-table w-full text-left text-sm">
      <thead>
        <tr>
          <th className="pb-2">Product</th>
          <th className="pb-2">{pods ? "PODs" : "Revenue"}</th>
          {pods ? <th className="pb-2">Revenue</th> : null}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.sku}>
            <td className="py-2">
              <span className="font-medium">{row.productName}</span>
              {row.productName !== row.sku ? (
                <span className="mt-0.5 block text-xs text-muted">{row.sku}</span>
              ) : null}
            </td>
            <td className="py-2">{pods ? count(row.pods) : money(row.revenue)}</td>
            {pods ? <td className="py-2 text-muted">{money(row.revenue)}</td> : null}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function NameList({ names }: { names: string[] }) {
  return (
    <ul className="max-h-64 divide-y divide-line overflow-y-auto text-sm">
      {names.map((name) => (
        <li key={name} className="py-2">
          {name}
        </li>
      ))}
    </ul>
  );
}

function EmptySales() {
  return (
    <p className="text-sm text-muted">No KEHE sales through in this period. Sync HubSpot (#K- orders) on Data Sources.</p>
  );
}

function priorDelta(current: number, prior: number | null) {
  if (prior == null) return "All time";
  if (prior === 0) return "No prior-year revenue";
  const change = Math.round(((current - prior) / prior) * 100);
  const sign = change > 0 ? "+" : "";
  return `${sign}${change}% vs last year (${money(prior)})`;
}

function tone(current: number, prior: number | null): "up" | "down" | "flat" {
  if (prior == null || prior === 0 || current === prior) return "flat";
  return current > prior ? "up" : "down";
}

function fileNote(latestShip: string | null, periodTo: string | null) {
  if (!latestShip || !periodTo || latestShip >= periodTo) return null;
  const label = new Date(`${latestShip.slice(0, 10)}T00:00:00`).toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
  });
  return ` The sales file runs through ${label}, so later dates in this period are empty.`;
}

function when(value: string | null) {
  if (!value) return "not imported";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

function count(value: number) {
  return value.toLocaleString();
}

function cellsForStockChart(stock: KeheStockCell[]) {
  const byDc = new Map<string, KeheStockCell[]>();
  for (const cell of stock) {
    const list = byDc.get(cell.dcCode) ?? [];
    list.push(cell);
    byDc.set(cell.dcCode, list);
  }
  const limited: KeheStockCell[] = [];
  for (const list of byDc.values()) {
    const flagged = list.filter((cell) => cell.flag !== "none");
    limited.push(...(flagged.length > 0 ? flagged : list).slice(0, 12));
  }
  return limited;
}
