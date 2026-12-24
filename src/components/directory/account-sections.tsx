import type { ReactNode } from "react";
import { HeroAreaChart } from "@/components/analytics";
import { CURRENT_PERIOD_LINE } from "@/components/analytics/chart-palette";
import { AccountLocationsTable } from "@/components/directory/account-locations-table";
import { RecordsButton } from "@/components/directory/account-records";
import { DataTable, EmptyRows, NameLink, StatusBadge, Td, Th } from "@/components/directory/directory-ui";
import { canPodText, formatCount, formatDay, formatMoney, formatPct, mixPodText } from "@/components/directory/format";
import { Panel } from "@/components/panel";
import { InfoTip } from "@/components/info-tip";
import { SUPPLY_TIPS, WeeksBadge } from "@/components/supply/weeks-of-supply";
import { SheetCsv } from "@/components/table-csv";
import { monthlyPoints, podCount, type LocationStatusKey, type SkuListRow } from "@/lib/directory/account-view";
import { revenueLabel } from "@/lib/directory/columns";
import { DIRECTORY_TIPS } from "@/lib/directory/tooltips";
import {
  DIRECTORY_STATUS_LABELS,
  DIRECTORY_STATUSES,
  type AccountChannelRow,
  type AccountRow,
  type DetailExtras,
  type DirectoryScope,
} from "@/lib/directory/types";
import { flavorColor } from "@/lib/flavor-color";
import { supplyForFlavor, type SupplyRow } from "@/lib/supply/model";
import type { LocationRecord } from "@/lib/metric-records-model";

const ORDERS_SHOWN = 15;

/** Which page the card is on, for its wording. */
type Noun = "account" | "location";

const SKU_TIPS: Record<Noun | "distributor", string> = {
  account: skuTip("account", "ordered in the last 90 days, up to the end of the selected period"),
  location: skuTip("location", "ordered in the last 90 days, up to the end of the selected period"),
  distributor: skuTip(
    "distributor",
    "retailers ordered it through this distributor in the last 12 months (with no sales through, the distributor bought it from Leilo)",
  ),
};

function skuTip(noun: Noun | "distributor", carried: string) {
  return `Carried means ${carried}, on a paid line item. Can PODs are the can flavors carried (out of six) and Kava powder PODs the drink-mix flavors (out of three). Kava extract and Kava flakes PODs count 1 for each location that bought them. The four are counted apart. A pack counts every flavor in it. Not carried lists active items this ${noun} could add: missing flavors, 4-packs where its channel sells them, Classic and Mocktail Variety, Kava powder sticks and the Drink Mix Variety. Retired packs still count their flavors but are never suggested. Samples, non-product lines and cans with no flavor reported count for nothing. What each item counts as comes from the SKU crosswalk sheet.`;
}

export function RevenueChartPanel({
  monthly,
  scope,
  noun,
}: {
  monthly: DetailExtras["monthly"];
  scope: DirectoryScope;
  noun: Noun;
}) {
  const points = monthlyPoints(monthly, scope.asOf);
  const hasAny = points.some((point) => point.value !== 0 || point.priorYearValue !== 0);
  return (
    <Panel
      title="Monthly revenue"
      action={`${monthly.currentYear} vs ${monthly.priorYear}`}
      infoTip={`Paid revenue by month for ${noun === "account" ? "every location of this account" : "this location"}, January to ${formatDay(scope.asOf)}. The last month stops on the same day in both years.`}
    >
      {hasAny ? (
        <HeroAreaChart points={points} color={CURRENT_PERIOD_LINE} />
      ) : (
        <EmptyRows>
          No paid revenue in {monthly.priorYear} or {monthly.currentYear}.
        </EmptyRows>
      )}
    </Panel>
  );
}

export function HowTheyBuyPanel({
  channels,
  scope,
  isChain,
}: {
  channels: AccountChannelRow[];
  scope: DirectoryScope;
  isChain: boolean;
}) {
  return (
    <Panel title="How they buy">
      {channels.length === 0 ? (
        <EmptyRows>No paid orders in this region.</EmptyRows>
      ) : (
        <ul className="flex flex-col divide-y divide-line">
          {channels.map((row) => (
            <li
              key={`${row.channel}:${row.partner}`}
              className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3 text-sm first:pt-0"
            >
              <div>
                <p className="font-medium text-heading">
                  {row.channel === "Direct" ? "Direct from Leilo" : `Through ${row.channel}`}
                </p>
                {row.distributor ? (
                  <p className="text-muted">
                    {row.distributor.href ? (
                      <NameLink href={row.distributor.href}>{row.distributor.label}</NameLink>
                    ) : (
                      row.distributor.label
                    )}
                  </p>
                ) : null}
              </div>
              <div className="ml-auto text-right">
                <p className="font-semibold tabular-nums text-heading">{formatMoney(row.revenue)}</p>
                <p className="text-xs text-muted">
                  {formatCount(row.orders)} {row.orders === 1 ? "order" : "orders"} · {scope.periodLabel}
                </p>
                <p className="text-xs text-muted">Last order {formatDay(row.lastOrder)}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
      {isChain ? (
        <p className="mt-3 text-xs text-muted">
          Decision level is kept in HubSpot and does not sync to this app yet. Open the account in HubSpot to see it.
        </p>
      ) : null}
    </Panel>
  );
}

export function ChainLocationsPanel({
  account,
  records,
  statusCounts,
  scope,
}: {
  account: AccountRow;
  records: LocationRecord[];
  statusCounts: Record<LocationStatusKey, number>;
  scope: DirectoryScope;
}) {
  const facts: { label: string; value: ReactNode }[] = [
    { label: "Total locations", value: formatCount(account.totalLocations) },
    { label: `Ordering locations, ${scope.periodLabel}`, value: formatCount(account.orderingLocations) },
    { label: "Penetration", value: formatPct(account.penetrationPct, 0) },
    { label: "Account status", value: <StatusBadge status={account.status} /> },
    { label: "Can PODs, last 90 days", value: canPodText(account) },
    { label: "Kava powder PODs, last 90 days", value: mixPodText(account) },
    { label: "Kava extract PODs, last 90 days", value: formatCount(account.extractPods) },
    { label: "Kava flakes PODs, last 90 days", value: formatCount(account.flakesPods) },
  ];
  const breakdown = [
    ...DIRECTORY_STATUSES.map((status) => ({ label: DIRECTORY_STATUS_LABELS[status], count: statusCounts[status] })),
    { label: "No status", count: statusCounts.none },
    { label: "Never ordered", count: statusCounts.never },
  ].filter((entry) => entry.count > 0);

  return (
    <Panel
      title="Locations"
      titleAside={<span className="text-sm text-muted">{formatCount(records.length)} listed</span>}
      infoTip={`${DIRECTORY_TIPS.locationsOrdering} ${DIRECTORY_TIPS.penetration}`}
    >
      <div className="mb-5 rounded-[14px] bg-cream p-5">
        <h4 className="font-display text-[1.375rem] leading-tight text-heading">Chain information</h4>
        <dl className="mt-3 grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-4">
          {facts.map((fact) => (
            <div key={fact.label}>
              <dt className="text-xs text-muted">{fact.label}</dt>
              <dd className="mt-1 text-lg font-semibold tabular-nums text-heading">{fact.value}</dd>
            </div>
          ))}
        </dl>
        {breakdown.length ? (
          <p className="mt-4 text-sm text-muted">
            Locations by status: {breakdown.map((entry) => `${entry.label} ${formatCount(entry.count)}`).join(" · ")}
          </p>
        ) : null}
      </div>
      {records.length === 0 ? (
        <EmptyRows>No locations in this region.</EmptyRows>
      ) : (
        <AccountLocationsTable rows={records} revenueHeader={revenueLabel(scope)} />
      )}
    </Panel>
  );
}

export function OrderHistoryPanel({
  extras,
  showLocation,
  lifetimeRevenue,
}: {
  extras: DetailExtras;
  showLocation: boolean;
  lifetimeRevenue: string;
}) {
  const shown = extras.orders.slice(0, ORDERS_SHOWN);
  return (
    <Panel
      title="Order history"
      action={`${formatCount(shown.length)} of ${formatCount(extras.orderCount)} orders`}
      csv={
        shown.length > 0 && (
          <SheetCsv
            title="Order history"
            sheet={{
              name: "Order history",
              columns: [
                { key: "date", header: "Date", kind: "date" },
                { key: "order", header: "Order", kind: "text" },
                ...(showLocation ? [{ key: "location", header: "Location", kind: "text" as const }] : []),
                { key: "channel", header: "Channel", kind: "text" },
                { key: "revenue", header: "Revenue", kind: "money" },
              ],
              rows: shown.map((order) => ({
                date: order.shipDate,
                order: order.reference,
                location: order.locationName,
                channel: order.channel,
                revenue: order.revenue,
              })),
            }}
          />
        )
      }
    >
      {shown.length === 0 ? (
        <EmptyRows>No paid orders.</EmptyRows>
      ) : (
        <ul className="flex flex-col divide-y divide-line">
          {shown.map((order) => (
            <li key={order.id} className="flex items-baseline justify-between gap-4 py-2.5 text-sm first:pt-0">
              <div className="min-w-0">
                <p className="text-heading">
                  {formatDay(order.shipDate)} <span className="text-muted">· {order.reference}</span>
                </p>
                <p className="text-xs text-muted">
                  {showLocation ? (
                    <>
                      <NameLink href={`/locations/${order.locationId}`}>{order.locationName}</NameLink>
                      {" · "}
                    </>
                  ) : null}
                  {order.channel}
                </p>
              </div>
              <span className="shrink-0 tabular-nums text-heading">{formatMoney(order.revenue)}</span>
            </li>
          ))}
        </ul>
      )}
      {extras.orderCount > shown.length ? (
        <div className="mt-4">
          <RecordsButton
            records={{ set: "lifetime", title: "All orders", summary: lifetimeRevenue, period: "All time" }}
          >
            See all {formatCount(extras.orderCount)} orders
          </RecordsButton>
        </div>
      ) : null}
    </Panel>
  );
}

/** "5 of 6 can · 1 of 3 Kava powder PODs": the two flavor counts side by side, never added. */
function podAction(rows: SkuListRow[]) {
  const can = podCount(rows, "can");
  const mix = podCount(rows, "mix");
  return `${formatCount(can.carried)} of ${formatCount(can.of)} can · ${formatCount(mix.carried)} of ${formatCount(mix.of)} Kava powder PODs`;
}

export function AccountSkuPanel({
  rows,
  noun,
  supply,
}: {
  rows: SkuListRow[];
  noun: Noun | "distributor";
  /** KEHE weeks of supply, shown as a column on the KEHE distributor page. */
  supply?: SupplyRow[];
}) {
  const groups: { name: string; rows: SkuListRow[] }[] = [];
  for (const row of rows) {
    const name = row.kind === "flavor" ? `${row.group} (PODs)` : row.kind === "format" ? "Formats" : row.group;
    const last = groups.at(-1);
    if (last && last.name === name) last.rows.push(row);
    else groups.push({ name, rows: [row] });
  }
  const others = rows.some((row) => row.kind === "other");
  return (
    <Panel title="PODs and products" action={podAction(rows)} infoTip={SKU_TIPS[noun]}>
      {rows.length === 0 ? (
        <EmptyRows>No products to show.</EmptyRows>
      ) : (
        <div className="max-h-[36rem] overflow-y-auto">
          <DataTable compact>
            <thead>
              <tr>
                <Th>
                  {supply ? (
                    <span className="inline-flex items-center gap-1">
                      Product · weeks of supply
                      <InfoTip text={SUPPLY_TIPS.distributor} ariaLabel="About weeks of supply" />
                    </span>
                  ) : (
                    "Product"
                  )}
                </Th>
                <Th>Last ordered</Th>
              </tr>
            </thead>
            {groups.map((group) => (
              <tbody key={group.name}>
                <tr>
                  <th
                    scope="colgroup"
                    colSpan={2}
                    className="pt-4 pb-1.5 text-left text-[11px] uppercase text-muted"
                  >
                    {group.name}
                  </th>
                </tr>
                {group.rows.map((row) => (
                  <tr key={row.sku}>
                    <Td>
                      <span className="flex items-center gap-2.5">
                        <span
                          aria-hidden
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: flavorColor(row.name) ?? "var(--flavor-other)" }}
                        />
                        <span className={row.state === "carried" ? "text-heading" : "text-muted"}>{row.name}</span>
                        {row.state === "not-carried" ? <span className="badge badge-neutral shrink-0">Not carried</span> : null}
                      </span>
                      {row.note && row.state === "not-carried" ? (
                        <span className="mt-0.5 block pl-5 text-xs text-muted">{row.note}</span>
                      ) : null}
                      {supply ? <FlavorSupply row={row} supply={supply} /> : null}
                    </Td>
                    <Td muted>{row.lastOrdered ? formatDay(row.lastOrdered) : noun === "distributor" ? "—" : "Never"}</Td>
                  </tr>
                ))}
              </tbody>
            ))}
            {others ? null : (
              <tbody>
                <tr>
                  <td colSpan={2} className="pt-3 text-xs text-muted">
                    No kava powders, extract, flakes, shots, tinctures or capsules {noun === "distributor" ? "in the last 12 months" : "in the last 90 days"}.
                  </td>
                </tr>
              </tbody>
            )}
          </DataTable>
        </div>
      )}
    </Panel>
  );
}

/** Weeks of supply for a flavor row: its single-unit SKU, then its 4-pack when KEHE stocks one. */
function FlavorSupply({ row, supply }: { row: SkuListRow; supply: SupplyRow[] }) {
  if (row.kind !== "flavor") return null;
  const kind = /powder/i.test(row.group) ? "powder" : "can";
  const matches = supplyForFlavor(supply, row.name, kind);
  if (!matches.length) return <span className="mt-1 block pl-5 text-xs text-muted">Not in KEHE stock</span>;
  return (
    <span className="mt-1 flex flex-wrap items-center gap-1.5 pl-5">
      {matches.map((match) => (
        <span key={match.upc} className="inline-flex items-center gap-1">
          {match.fourPack ? <span className="text-xs text-muted">4-pack</span> : null}
          <WeeksBadge row={match} />
        </span>
      ))}
    </span>
  );
}
