import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { AddNoteButton } from "@/components/activity/add-note-button";
import { AccountRecordsProvider, LinkTile, RecordTile } from "@/components/directory/account-records";
import { LocationRunRateTile } from "@/components/run-rate";
import {
  AccountSkuPanel,
  OrderHistoryPanel,
  RevenueChartPanel,
} from "@/components/directory/account-sections";
import { ContactsPanel } from "@/components/directory/detail-sections";
import { DirectoryChrome } from "@/components/directory/directory-chrome";
import { Breadcrumb, HubSpotButton, NameLink, NoParentBadge, StatusBadge } from "@/components/directory/directory-ui";
import {
  formatChange,
  formatCount,
  formatDay,
  formatDaysAgo,
  formatMoney,
  formatPct,
  podDetail,
  canPodTile,
  mixPodText,
  podSummaryText,
} from "@/components/directory/format";
import { InfoTip } from "@/components/info-tip";
import { OverdueBadge } from "@/components/reorder/overdue-badge";
import { Panel } from "@/components/panel";
import { channelTag, skuList, skuRecords } from "@/lib/directory/account-view";
import { NO_INDUSTRY, ordersLabel, revenueLabel } from "@/lib/directory/columns";
import { one, type SearchInput } from "@/lib/directory/params";
import { DIRECTORY_TIPS } from "@/lib/directory/tooltips";
import type { ReorderRow } from "@/lib/reorder/model";
import type { AccountRow, DirectoryScope, LocationDetail as LocationDetailData } from "@/lib/directory/types";

export function LocationDetail({
  data,
  input,
  fillHref,
  canAddNote,
  overdue,
  newBadges,
  gaps,
  activity,
}: {
  data: LocationDetailData;
  input: SearchInput;
  /** This store's weekly history on the Stock Status / Fill Rates page, for the same region and period. */
  fillHref: string;
  /** False while HubSpot writes are turned off, which hides the button. */
  canAddNote: boolean;
  /** Overdue locations from the Reorder Radar, most overdue first. */
  overdue: ReorderRow[];
  /** "New customer" and "New to [channel]", from the New Customers page. */
  newBadges?: React.ReactNode;
  /** POD gaps panel, from the POD Gaps page's saved snapshot. */
  gaps?: ReactNode;
  activity: ReactNode;
}) {
  const { location, account, extras, scope, channels, fill } = data;
  const parent = location.hasParentAccount ? account : null;
  const skus = skuList(extras.skus, extras.companySkus);
  const revenueHeader = revenueLabel(scope);
  const ordersHeader = ordersLabel(scope);
  const lifetime = formatMoney(location.lifetimeRevenue);
  const revenue = formatMoney(location.periodRevenue);
  // A region filter can hide a store's orders, so only Nationwide can say it never ordered.
  const noOrders = scope.region === "nationwide" ? "Never ordered" : "No orders in this region";
  const address = location.address ?? location.state;

  return (
    <AccountRecordsProvider
      target={{ level: "location", id: location.id }}
      region={scope.region}
      query={{
        region: one(input.region),
        range: one(input.range),
        from: one(input.from),
        to: one(input.to),
        year: one(input.year),
      }}
      revenueHeader={revenueHeader}
      skus={skuRecords(skus)}
    >
      <div className="flex flex-col gap-5">
        <Suspense fallback={null}>
          <DirectoryChrome title={location.name} />
        </Suspense>

        <header>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Breadcrumb
              items={[
                { label: "All Accounts", href: "/accounts" },
                ...(parent ? [{ label: parent.name, href: `/accounts/${parent.id}` }] : []),
                { label: location.name },
              ]}
            />
            <div className="flex items-center gap-2">
              {canAddNote ? <AddNoteButton /> : null}
              <HubSpotButton url={location.hubspotUrl} />
            </div>
          </div>
          <div className="relative mt-2.5 flex flex-wrap items-center gap-2">
            <span className="badge badge-neutral">{location.industryType ?? NO_INDUSTRY}</span>
            {location.status ? <StatusBadge status={location.status} /> : null}
            {location.hasOrdered ? null : <span className="badge badge-neutral">{noOrders}</span>}
            <InfoTip text={DIRECTORY_TIPS.locationStatus} ariaLabel="How location status is set" />
            {channels.map((row) =>
              row.distributor?.href ? (
                <Link
                  key={`${row.channel}:${row.partner}`}
                  href={row.distributor.href}
                  title={`Open ${row.distributor.label}`}
                  className="badge badge-info hover:underline"
                >
                  {channelTag(row)}
                </Link>
              ) : (
                <span key={`${row.channel}:${row.partner}`} className="badge badge-info">
                  {channelTag(row)}
                </span>
              ),
            )}
            {location.noParentRecord ? <NoParentBadge /> : null}
            <OverdueBadge rows={overdue} multi={false} />
            {newBadges}
          </div>
          {address ? <p className="mt-3 text-sm text-heading">{address}</p> : null}
          <p className="mt-2 text-sm text-muted">
            Owner {location.owner ?? "not set"} · First order{" "}
            {location.firstOrder ? formatDay(location.firstOrder) : "none"}
          </p>
        </header>

        <section aria-label="Key numbers" className="tile-grid grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-x-3 sm:grid-cols-[repeat(auto-fit,minmax(170px,1fr))]">
          <LocationRunRateTile rate={location.runRate} info={DIRECTORY_TIPS.locationRunRate} />
          <RecordTile
            label={revenueHeader}
            value={revenue}
            detail={
              location.changePct == null
                ? "No prior-year sales to compare"
                : `${formatChange(location.changePct)} vs last year`
            }
            info={DIRECTORY_TIPS.vsLastYear}
            records={{ set: "period", title: revenueHeader, summary: revenue, period: scope.periodLabel }}
          />
          <RecordTile
            label={ordersHeader}
            value={formatCount(location.periodOrders)}
            detail="Paid orders"
            records={{
              set: "period",
              title: ordersHeader,
              summary: `${formatCount(location.periodOrders)} orders`,
              period: scope.periodLabel,
            }}
          />
          <RecordTile
            label="Last order"
            value={formatDay(location.lastOrder)}
            detail={formatDaysAgo(location.lastOrder, scope.asOf) ?? "No orders"}
            records={{
              set: "last-order",
              title: "Last order",
              summary: "Every order on the last order date",
              period: formatDay(location.lastOrder),
            }}
          />
          <RecordTile
            label="Can PODs"
            value={canPodTile(location).value}
            detail={[canPodTile(location).note, "Last 90 days", podDetail(location)].filter(Boolean).join(" · ")}
            info={DIRECTORY_TIPS.skusCarried}
            records={{
              set: "skus",
              title: "Products carried",
              summary: podSummaryText(location),
              period: "Last 90 days",
            }}
          />
          <RecordTile
            label="Kava powder PODs"
            value={mixPodText(location)}
            detail={"Last 90 days"}
            info={DIRECTORY_TIPS.mixPods}
            records={{
              set: "skus",
              title: "Products carried",
              summary: podSummaryText(location),
              period: "Last 90 days",
            }}
          />
          <RecordTile
            label="Kava extract PODs"
            value={formatCount(location.extractPods)}
            detail="Last 90 days"
            info={DIRECTORY_TIPS.extractPods}
            records={{
              set: "skus",
              title: "Products carried",
              summary: podSummaryText(location),
              period: "Last 90 days",
            }}
          />
          <RecordTile
            label="Kava flakes PODs"
            value={formatCount(location.flakesPods)}
            detail="Last 90 days"
            info={DIRECTORY_TIPS.flakesPods}
            records={{
              set: "skus",
              title: "Products carried",
              summary: podSummaryText(location),
              period: "Last 90 days",
            }}
          />
          {fill ? (
            <LinkTile
              label="Fill rate"
              value={formatPct(fill.pct)}
              detail={`KEHE, ${formatMoney(fill.shipped)} of ${formatMoney(fill.ordered)} shipped`}
              info={DIRECTORY_TIPS.locationFillRate}
              href={fillHref}
            />
          ) : null}
          <RecordTile
            label="Lifetime revenue"
            value={lifetime}
            detail="All paid orders in this region"
            records={{ set: "lifetime", title: "Lifetime revenue", summary: lifetime, period: "All time" }}
          />
        </section>

        <div className="grid items-start gap-6 min-[1100px]:grid-cols-[2fr_1fr] [&>*]:min-w-0">
          <RevenueChartPanel monthly={extras.monthly} scope={scope} noun="location" />
          <div className="flex flex-col gap-6">
            {parent ? <ParentCard parent={parent} scope={scope} /> : null}
            <ContactsPanel contacts={extras.contacts} />
          </div>
        </div>

        {/* Two columns keep orders on the left with SKUs and notes stacked beside them. Wide screens get three. */}
        <div className="grid items-start gap-6 min-[1100px]:grid-cols-2 min-[1100px]:grid-rows-[auto_1fr] min-[1500px]:grid-cols-3 min-[1500px]:grid-rows-none [&>*]:min-w-0">
          <div className="min-[1100px]:row-span-2 min-[1500px]:row-span-1">
            <OrderHistoryPanel extras={extras} showLocation={false} lifetimeRevenue={lifetime} />
          </div>
          <AccountSkuPanel rows={skus} noun="location" />
          <div id="activity" className="scroll-mt-24">
            {activity}
          </div>
        </div>
        {gaps}
      </div>
    </AccountRecordsProvider>
  );
}

function ParentCard({ parent, scope }: { parent: AccountRow; scope: DirectoryScope }) {
  return (
    <Panel title={`Part of ${parent.name}`}>
      <dl className="grid grid-cols-2 gap-4">
        <div>
          <dt className="text-xs text-muted">Locations ordering / total</dt>
          <dd className="mt-1 text-lg font-semibold tabular-nums text-heading">
            {formatCount(parent.orderingLocations)} / {formatCount(parent.totalLocations)}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted">Penetration</dt>
          <dd className="mt-1 text-lg font-semibold tabular-nums text-heading">{formatPct(parent.penetrationPct, 0)}</dd>
        </div>
      </dl>
      <p className="mt-2 text-xs text-muted">{scope.periodLabel}</p>
      <p className="mt-3 text-sm">
        <NameLink href={`/accounts/${parent.id}`}>View account</NameLink>
      </p>
    </Panel>
  );
}
