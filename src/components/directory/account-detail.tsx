import { Suspense, type ReactNode } from "react";
import { AddNoteButton } from "@/components/activity/add-note-button";
import { AccountRecordsProvider, RecordTile } from "@/components/directory/account-records";
import {
  AccountSkuPanel,
  ChainLocationsPanel,
  HowTheyBuyPanel,
  OrderHistoryPanel,
  RevenueChartPanel,
} from "@/components/directory/account-sections";
import { ContactsPanel } from "@/components/directory/detail-sections";
import { DirectoryChrome } from "@/components/directory/directory-chrome";
import { Breadcrumb, HubSpotButton, NoParentBadge, StatusBadge } from "@/components/directory/directory-ui";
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
import { LocationRunRateTile, ParentRunRateTile } from "@/components/run-rate";
import { channelTag, locationRecords, locationStatusCounts, skuList, skuRecords } from "@/lib/directory/account-view";
import { NO_INDUSTRY, ordersLabel, revenueLabel } from "@/lib/directory/columns";
import { one, type SearchInput } from "@/lib/directory/params";
import { DIRECTORY_TIPS } from "@/lib/directory/tooltips";
import type { ReorderRow } from "@/lib/reorder/model";
import type { AccountDetail as AccountDetailData } from "@/lib/directory/types";

export function AccountDetail({
  data,
  input,
  canAddNote,
  overdue,
  newBadges,
  gaps,
  activity,
}: {
  data: AccountDetailData;
  input: SearchInput;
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
  const { account, locations, extras, scope, channels, address } = data;
  const multi = account.isMultiLocation;
  const skus = skuList(extras.skus, extras.companySkus);
  const places = locationRecords(locations);
  const revenueHeader = revenueLabel(scope);
  const ordersHeader = ordersLabel(scope);
  const lifetime = formatMoney(account.lifetimeRevenue);
  const revenue = formatMoney(account.periodRevenue);
  const ordering = `${formatCount(account.orderingLocations)} of ${formatCount(account.totalLocations)} locations ordering`;
  const storeAddress = multi ? null : (locations[0]?.address ?? address ?? locations[0]?.state ?? null);

  return (
    <AccountRecordsProvider
      target={{ level: "account", id: account.id }}
      region={scope.region}
      query={{
        region: one(input.region),
        range: one(input.range),
        from: one(input.from),
        to: one(input.to),
        year: one(input.year),
      }}
      revenueHeader={revenueHeader}
      locations={places}
      skus={skuRecords(skus)}
    >
      <div className="flex flex-col gap-5">
        <Suspense fallback={null}>
          <DirectoryChrome title={account.name} />
        </Suspense>

        <header>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Breadcrumb items={[{ label: "All Accounts", href: "/accounts" }, { label: account.name }]} />
            <div className="flex items-center gap-2">
              {canAddNote ? <AddNoteButton /> : null}
              <HubSpotButton url={account.hubspotUrl} />
            </div>
          </div>
          <div className="relative mt-2.5 flex flex-wrap items-center gap-2">
            <span className="badge badge-neutral">{account.industryType ?? NO_INDUSTRY}</span>
            {account.status ? <StatusBadge status={account.status} /> : null}
            <InfoTip text={DIRECTORY_TIPS.accountStatus} ariaLabel="How account status is set" />
            {channels.map((row) => (
              <span key={`${row.channel}:${row.partner}`} className="badge badge-info">
                {channelTag(row)}
              </span>
            ))}
            <span className="badge badge-neutral">
              {multi ? `${formatCount(account.totalLocations)} locations` : "Single store"}
            </span>
            {account.noParentRecord ? <NoParentBadge /> : null}
            <OverdueBadge rows={overdue} multi={multi} accountId={account.id} />
            {newBadges}
          </div>
          {storeAddress ? <p className="mt-3 text-sm text-heading">{storeAddress}</p> : null}
          <p className="mt-2 text-sm text-muted">
            Owner {account.owner ?? "not set"} · First order {account.firstOrder ? formatDay(account.firstOrder) : "none yet"}
          </p>
        </header>

        <section aria-label="Key numbers" className="tile-grid grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-x-3 sm:grid-cols-[repeat(auto-fit,minmax(170px,1fr))]">
          {multi || !locations[0]?.runRate ? (
            <ParentRunRateTile rate={account.runRate} info={DIRECTORY_TIPS.accountRunRate} />
          ) : (
            <LocationRunRateTile rate={locations[0].runRate} info={DIRECTORY_TIPS.locationRunRate} />
          )}
          <RecordTile
            label="Lifetime revenue"
            value={lifetime}
            detail="All paid orders in this region"
            records={{ set: "lifetime", title: "Lifetime revenue", summary: lifetime, period: "All time" }}
          />
          <RecordTile
            label={revenueHeader}
            value={revenue}
            detail={
              account.changePct == null
                ? "No prior-year sales to compare"
                : `${formatChange(account.changePct)} vs last year`
            }
            info={DIRECTORY_TIPS.vsLastYear}
            records={{ set: "period", title: revenueHeader, summary: revenue, period: scope.periodLabel }}
          />
          <RecordTile
            label={ordersHeader}
            value={formatCount(account.periodOrders)}
            detail={multi ? "Paid orders, all locations" : "Paid orders"}
            records={{
              set: "period",
              title: ordersHeader,
              summary: `${formatCount(account.periodOrders)} orders`,
              period: scope.periodLabel,
            }}
          />
          <RecordTile
            label="Last order"
            value={formatDay(account.lastOrder)}
            detail={formatDaysAgo(account.lastOrder, scope.asOf) ?? "No orders"}
            records={{
              set: "last-order",
              title: "Last order",
              summary: "Every order on the last order date",
              period: formatDay(account.lastOrder),
            }}
          />
          <RecordTile
            label="Can PODs"
            value={canPodTile(account).value}
            detail={[canPodTile(account).note, multi ? "Last 90 days, all locations" : "Last 90 days", podDetail(account)].filter(Boolean).join(" · ")}
            info={DIRECTORY_TIPS.skusCarried}
            records={{
              set: "skus",
              title: "Products carried",
              summary: podSummaryText(account),
              period: "Last 90 days",
            }}
          />
          <RecordTile
            label="Kava powder PODs"
            value={mixPodText(account)}
            detail={multi ? "Last 90 days, all locations" : "Last 90 days"}
            info={DIRECTORY_TIPS.mixPods}
            records={{
              set: "skus",
              title: "Products carried",
              summary: podSummaryText(account),
              period: "Last 90 days",
            }}
          />
          <RecordTile
            label="Kava extract PODs"
            value={formatCount(account.extractPods)}
            detail={multi ? "Locations that bought it, last 90 days" : "Last 90 days"}
            info={DIRECTORY_TIPS.extractPods}
            records={{
              set: "skus",
              title: "Products carried",
              summary: podSummaryText(account),
              period: "Last 90 days",
            }}
          />
          <RecordTile
            label="Kava flakes PODs"
            value={formatCount(account.flakesPods)}
            detail={multi ? "Locations that bought it, last 90 days" : "Last 90 days"}
            info={DIRECTORY_TIPS.flakesPods}
            records={{
              set: "skus",
              title: "Products carried",
              summary: podSummaryText(account),
              period: "Last 90 days",
            }}
          />
          {multi ? (
            <>
              <RecordTile
                label="Locations ordering"
                value={`${formatCount(account.orderingLocations)} / ${formatCount(account.totalLocations)}`}
                detail={`Ordering / total, ${scope.periodLabel}`}
                info={DIRECTORY_TIPS.locationsOrdering}
                records={{ set: "locations", title: "Locations ordering", summary: ordering, period: scope.periodLabel }}
              />
              <RecordTile
                label="Penetration"
                value={formatPct(account.penetrationPct, 0)}
                detail="Ordering locations / total locations"
                info={DIRECTORY_TIPS.penetration}
                records={{ set: "locations", title: "Penetration", summary: ordering, period: scope.periodLabel }}
              />
            </>
          ) : null}
        </section>

        <div className="grid gap-6 min-[1100px]:grid-cols-[2fr_1fr] [&>*]:min-w-0">
          <RevenueChartPanel monthly={extras.monthly} scope={scope} noun="account" />
          <HowTheyBuyPanel channels={channels} scope={scope} isChain={multi} />
        </div>

        {multi ? (
          <ChainLocationsPanel
            account={account}
            records={places}
            statusCounts={locationStatusCounts(locations)}
            scope={scope}
          />
        ) : null}

        {/* Two columns keep orders on the left with SKUs and contacts stacked beside them. Wide screens get three. */}
        <div className="grid items-start gap-6 min-[1100px]:grid-cols-2 min-[1100px]:grid-rows-[auto_1fr] min-[1500px]:grid-cols-3 min-[1500px]:grid-rows-none [&>*]:min-w-0">
          <div className="min-[1100px]:row-span-2 min-[1500px]:row-span-1">
            <OrderHistoryPanel extras={extras} showLocation={multi} lifetimeRevenue={lifetime} />
          </div>
          <AccountSkuPanel rows={skus} noun="account" />
          <div className="flex flex-col gap-6">
            <ContactsPanel contacts={extras.contacts} />
            <div id="activity" className="scroll-mt-24">
              {activity}
            </div>
          </div>
        </div>
        {gaps}
      </div>
    </AccountRecordsProvider>
  );
}
