import Link from "next/link";
import { DirectRevenueTrack } from "@/components/direct-revenue-track";
import { KpiCard } from "@/components/kpi-card";
import { Panel } from "@/components/panel";
import { IndustryTypeSection } from "@/components/industry-type-section";
import { ScrollRegion } from "@/components/scroll-region";
import type { DirectOverview } from "@/lib/sources/direct-overview";
import type { ResolvedPeriod } from "@/lib/sources/sales-overview-model";

export function DirectView({
  report,
  period,
}: {
  report: Extract<DirectOverview, { state: "ready" }>;
  period: ResolvedPeriod;
}) {
  const families = report.families.filter((family) => family.family !== "Unmapped" || family.revenue > 0);
  const unmapped = report.families.find((family) => family.family === "Unmapped")?.revenue ?? 0;

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted">
        Shopify synced {when(report.shopifySyncedAt)}. HubSpot companies synced {when(report.hubspotSyncedAt)}.{" "}
        <Link href="/sources" className="font-semibold text-heading underline">
          Sources
        </Link>
        . Industry Type comes from the HubSpot company; Shopify fills in only when that company field is blank. Writing
        account quality back to HubSpot comes later.
      </p>

      <p className="rounded-2xl border border-lagoon/35 bg-foam px-3 py-2.5 text-sm text-heading">
        SKU columns show <span className="font-semibold">product names</span> from the{" "}
        <Link href="/skus" className="font-semibold text-lagoon underline">
          master SKU list
        </Link>{" "}
        when codes match. Revenue in <span className="font-semibold">Unmapped</span> product type—
        {unmapped > 0 ? ` ${money(unmapped)} in this period—` : " "}
        often includes lines that still need a master match (for example kava powder or stick packs) or Shopify{" "}
        <span className="font-semibold">shipping</span> lines rolled into order revenue. Worth a spot-check on Sources
        sync if the split looks off.
      </p>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <KpiCard
          label="Direct Total Revenue"
          value={money(report.revenue)}
          delta={priorDelta(report.revenue, report.priorRevenue)}
          tone={tone(report.revenue, report.priorRevenue)}
        />
        <KpiCard label="Direct Total PODs" value={count(report.pods)} delta="Account × SKU" tone="flat" />
        <KpiCard label="Direct accounts, 30 days" value={count(report.active30)} delta="As of today" tone="flat" />
        <KpiCard label="Direct accounts, 60 days" value={count(report.active60)} delta="As of today" tone="flat" />
        <KpiCard label="Direct accounts, 90 days" value={count(report.active90)} delta="As of today" tone="flat" />
      </div>

      <DirectRevenueTrack points={report.revenueTrend} periodLabel={period.label} />

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Direct Revenue by Product" action={period.label}>
          {report.skus.length === 0 ? (
            <Empty />
          ) : (
            <ScrollRegion>
              <SkuTable rows={report.skus} pods />
            </ScrollRegion>
          )}
        </Panel>
        <Panel title="Direct Revenue by Product Type" action={period.label}>
          {families.every((family) => family.revenue === 0) ? (
            <Empty />
          ) : (
            <ul className="divide-y divide-line">
              {families.map((family) => (
                <li key={family.family} className="flex items-baseline justify-between gap-3 py-3 text-sm">
                  <span className="font-medium">{family.family}</span>
                  <span className="text-muted">{family.revenue > 0 ? money(family.revenue) : "No revenue in this period"}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <Panel title="Direct Revenue by Industry Type" action={period.label}>
        <IndustryTypeSection
          rows={report.industry}
          countLabel="Accounts"
          emptyMessage="No Direct wholesale orders in this period."
        />
      </Panel>

      <Panel title="Direct PODs by Product" action={period.label}>
        {report.skus.length === 0 ? (
          <Empty />
        ) : (
          <ScrollRegion>
            <SkuTable rows={report.skus} pods />
          </ScrollRegion>
        )}
      </Panel>
    </div>
  );
}

function SkuTable({
  rows,
  pods = false,
}: {
  rows: { sku: string; productName: string; revenue: number; pods: number }[];
  pods?: boolean;
}) {
  return (
    <table className="w-full text-left text-sm">
      <thead className="text-xs uppercase tracking-[0.12em] text-muted">
        <tr>
          <th className="pb-3 font-medium">Product</th>
          <th className="pb-3 font-medium">{pods ? "PODs" : "Revenue"}</th>
          {pods ? <th className="pb-3 font-medium">Revenue</th> : null}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.sku} className="border-t border-line align-top">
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

function Empty() {
  return <p className="text-sm text-muted">No Direct wholesale orders in this period.</p>;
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

function when(value: string | null) {
  if (!value) return "not yet";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

function money(value: number) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(value);
}

function count(value: number) {
  return value.toLocaleString();
}