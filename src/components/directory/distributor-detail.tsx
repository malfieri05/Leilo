import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { AddNoteButton } from "@/components/activity/add-note-button";
import { AccountRecordsProvider, LinkTile, RecordTile } from "@/components/directory/account-records";
import { AccountSkuPanel } from "@/components/directory/account-sections";
import { ContactsPanel } from "@/components/directory/detail-sections";
import { DirectoryChrome } from "@/components/directory/directory-chrome";
import {
  Breadcrumb,
  DistributorStatusBadge,
  EmptyRows,
  HubSpotButton,
  Tile,
} from "@/components/directory/directory-ui";
import { RetailersServedPanel, SalesToThroughPanel } from "@/components/directory/distributor-panels";
import { DistributorTerritoryMap } from "@/components/directory/distributor-territory-map";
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
import { Panel } from "@/components/panel";
import { skuList, skuRecords } from "@/lib/directory/account-view";
import { fullMapHref, salesLabel, salesMonths, servedListHref } from "@/lib/directory/distributor-view";
import { one, type SearchInput } from "@/lib/directory/params";
import { changePct } from "@/lib/directory/rows";
import { DIRECTORY_TIPS, NO_THROUGH_DATA } from "@/lib/directory/tooltips";
import { POD_KIND_LABELS } from "@/lib/pods/events";
import { velocityOf, velocityText } from "@/lib/pods/velocity-model";
import { VELOCITY_TIPS } from "@/lib/pods/velocity-tips";
import { DISTRIBUTOR_KIND_LABELS, type DistributorDetail as DistributorDetailData } from "@/lib/directory/types";
import type { SupplyRow } from "@/lib/supply/model";

export function DistributorDetail({
  data,
  input,
  fillHref,
  canAddNote,
  activity,
  supply,
}: {
  data: DistributorDetailData;
  input: SearchInput;
  /** KEHE fill on the Stock Status / Fill Rates page, for the same region and period. */
  fillHref: string;
  /** False while HubSpot writes are turned off, which hides the button. */
  canAddNote: boolean;
  /** KEHE weeks of supply; shown only on KEHE's page. */
  supply?: SupplyRow[];
  activity: ReactNode;
}) {
  const { distributor, scope } = data;
  const through = distributor.hasThroughData;
  const skus = skuList(data.skusCarried, data.skusNotCarried);
  const toHeader = salesLabel(scope, "to");
  const throughHeader = salesLabel(scope, "through");
  const salesTo = formatMoney(distributor.salesTo);
  const salesThrough = formatMoney(distributor.salesThrough);
  const podSummary = podSummaryText(distributor);
  const canTile = canPodTile(distributor);

  return (
    <AccountRecordsProvider
      target={{ level: "distributor", ids: data.companyIds, keys: distributor.throughKeys }}
      region={scope.region}
      query={{
        region: one(input.region),
        range: one(input.range),
        from: one(input.from),
        to: one(input.to),
        year: one(input.year),
      }}
      revenueHeader={throughHeader}
      skus={skuRecords(skus)}
    >
      <div className="flex flex-col gap-5">
        <Suspense fallback={null}>
          <DirectoryChrome title={distributor.name} />
        </Suspense>

        <header>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Breadcrumb items={[{ label: "Distributors", href: "/distributors" }, { label: distributor.name }]} />
            <div className="flex items-center gap-2">
              {canAddNote ? <AddNoteButton /> : null}
              <HubSpotButton url={distributor.hubspotUrl} />
            </div>
          </div>
          <div className="relative mt-2.5 flex flex-wrap items-center gap-2">
            <span className="badge badge-neutral">{DISTRIBUTOR_KIND_LABELS[distributor.kind]}</span>
            <DistributorStatusBadge status={distributor.status} />
            <InfoTip
              text={`${DIRECTORY_TIPS.distributorType} Status is ${DIRECTORY_TIPS.distributorStatus.replace("From", "from")}`}
              ariaLabel="How type and status are set"
            />
          </div>
          {distributor.address ? <p className="mt-3 text-sm text-heading">{distributor.address}</p> : null}
          <p className="mt-2 text-sm text-muted">
            Owner {distributor.owner ?? "not set"} · First order date{" "}
            {distributor.firstOrderDate ? formatDay(distributor.firstOrderDate) : "none"}
          </p>
        </header>

        <section aria-label="Key numbers" className="tile-grid grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-x-3 sm:grid-cols-[repeat(auto-fit,minmax(170px,1fr))]">
          <RecordTile
            label={toHeader}
            value={salesTo}
            detail={changeText(distributor.salesTo, distributor.priorSalesTo)}
            info={DIRECTORY_TIPS.salesTo}
            records={{ set: "sales-to", title: toHeader, summary: salesTo, period: scope.periodLabel }}
          />
          {through ? (
            <>
              <RecordTile
                label={throughHeader}
                value={salesThrough}
                detail={changeText(distributor.salesThrough, distributor.priorSalesThrough)}
                info={DIRECTORY_TIPS.salesThrough}
                records={{
                  set: "sales-through",
                  title: throughHeader,
                  summary: salesThrough,
                  period: scope.periodLabel,
                }}
              />
              <RecordTile
                label="Accounts served"
                value={formatCount(distributor.accountsServed)}
                detail={`Accounts ordering, ${scope.periodLabel}`}
                info={DIRECTORY_TIPS.distributorAccounts}
                records={{
                  set: "served-accounts",
                  title: "Accounts served",
                  summary: `${formatCount(distributor.accountsServed)} accounts`,
                  period: scope.periodLabel,
                }}
              />
              <RecordTile
                label="Locations served"
                value={formatCount(distributor.locationsServed)}
                detail={`Locations ordering, ${scope.periodLabel}`}
                info={DIRECTORY_TIPS.distributorLocations}
                records={{
                  set: "served-locations",
                  title: "Locations served",
                  summary: `${formatCount(distributor.locationsServed)} locations`,
                  period: scope.periodLabel,
                }}
              />
            </>
          ) : (
            [throughHeader, "Accounts served", "Locations served"].map((label) => (
              <Tile key={label} label={label} value="—" detail={NO_THROUGH_DATA} />
            ))
          )}
          <RecordTile
            label="Can PODs"
            value={canTile.value}
            detail={[canTile.note, "Last 12 months", podDetail(distributor)].filter(Boolean).join(" · ")}
            info={DIRECTORY_TIPS.distributorSkus}
            records={{
              set: "skus",
              title: "Products carried",
              summary: podSummary,
              period: "Last 12 months",
              revenueHeader: data.skusFrom === "through" ? throughHeader : toHeader,
            }}
          />
          <RecordTile
            label="Kava powder PODs"
            value={mixPodText(distributor)}
            detail="Last 12 months"
            info={DIRECTORY_TIPS.distributorMixPods}
            records={{
              set: "skus",
              title: "Products carried",
              summary: podSummary,
              period: "Last 12 months",
              revenueHeader: data.skusFrom === "through" ? throughHeader : toHeader,
            }}
          />
          <RecordTile
            label="Kava extract PODs"
            value={formatCount(distributor.extractPods)}
            detail="Locations served that bought it, last 12 months"
            info={DIRECTORY_TIPS.distributorExtractPods}
            records={{
              set: "skus",
              title: "Products carried",
              summary: podSummary,
              period: "Last 12 months",
              revenueHeader: data.skusFrom === "through" ? throughHeader : toHeader,
            }}
          />
          <RecordTile
            label="Kava flakes PODs"
            value={formatCount(distributor.flakesPods)}
            detail="Locations served that bought it, last 12 months"
            info={DIRECTORY_TIPS.distributorFlakesPods}
            records={{
              set: "skus",
              title: "Products carried",
              summary: podSummary,
              period: "Last 12 months",
              revenueHeader: data.skusFrom === "through" ? throughHeader : toHeader,
            }}
          />
          {through
            ? (["can", "powder"] as const).map((kind) => {
                const cell = distributor.velocity?.[kind];
                // Kava powder only shows where the distributor has carried it.
                if (!cell || (kind === "powder" && cell.podDays <= 0)) return null;
                return (
                  <Tile
                    key={kind}
                    label={`${POD_KIND_LABELS[kind]} velocity`}
                    value={velocityText(velocityOf(cell, "dollars"), "dollars")}
                    detail={
                      cell.podDays > 0
                        ? `per POD per week · ${velocityText(velocityOf(cell, "units"), "units")} ${kind === "can" ? "cans" : "units"} · ${cell.pods.toLocaleString()} PODs${cell.tooEarly ? `, ${cell.tooEarly.toLocaleString()} too early` : ""}`
                        : "No PODs with sales"
                    }
                    info={kind === "can" ? VELOCITY_TIPS.distributorCan : VELOCITY_TIPS.distributorPowder}
                  />
                );
              })
            : null}
          <RecordTile
            label="Last order"
            value={formatDay(distributor.lastOrder)}
            detail={formatDaysAgo(distributor.lastOrder, scope.asOf) ?? "No orders"}
            info={DIRECTORY_TIPS.distributorLastOrder}
            records={{
              set: "last-order",
              title: "Last order",
              summary: "Every order to or through this distributor on that date",
              period: formatDay(distributor.lastOrder),
            }}
          />
          {distributor.fillRatePct == null ? null : (
            <LinkTile
              label="Fill rate"
              value={formatPct(distributor.fillRatePct)}
              detail="Product dollars shipped / ordered"
              info={DIRECTORY_TIPS.fillRate}
              href={fillHref}
            />
          )}
        </section>

        <div className="grid items-start gap-6 min-[1100px]:grid-cols-2 [&>*]:min-w-0">
          <SalesToThroughPanel
            months={salesMonths(data.monthly, scope.asOf)}
            year={data.monthly.year}
            asOf={scope.asOf}
            hasThroughData={through}
          />
          <TerritoryPanel data={data} />
        </div>

        <div className="grid items-start gap-6 min-[1100px]:grid-cols-[2fr_1fr] min-[1100px]:grid-rows-[auto_1fr] min-[1500px]:grid-cols-[2fr_1fr_1fr] min-[1500px]:grid-rows-none [&>*]:min-w-0">
          <div className="min-[1100px]:row-span-2 min-[1500px]:row-span-1">
            <RetailersServedPanel
              accounts={{
                rows: data.retailerAccounts,
                total: distributor.accountsServed,
                seeAllHref: servedListHref(input, distributor.throughKeys, "accounts"),
              }}
              locations={{
                rows: data.retailerLocations,
                total: distributor.locationsServed,
                seeAllHref: servedListHref(input, distributor.throughKeys, "locations"),
              }}
              revenueHeader={throughHeader}
              hasThroughData={through}
            />
          </div>
          <AccountSkuPanel
            rows={skus}
            noun="distributor"
            supply={distributor.throughKey === "kehe" ? supply : undefined}
          />
          <div className="flex flex-col gap-6">
            <ContactsPanel contacts={data.contacts} />
            <div id="activity" className="scroll-mt-24">
              {activity}
            </div>
          </div>
        </div>
      </div>
    </AccountRecordsProvider>
  );
}

function changeText(current: number, prior: number) {
  const change = changePct(current, prior);
  return change == null ? "No prior-year sales to compare" : `${formatChange(change)} vs last year`;
}

function TerritoryPanel({ data }: { data: DistributorDetailData }) {
  const { distributor, territoryGeometry: geometry, pin, servedPins, scope } = data;
  const hasShape = geometry.states.length > 0 || geometry.counties.length > 0 || geometry.metros.length > 0;
  return (
    <Panel
      title="Territory"
      infoTip="Shading comes from Distributor Territory in HubSpot. Pins are locations that ordered through this distributor in the selected region and period and whose HubSpot address was matched on the map. Some pins are approximate."
      action={
        <Link
          href={fullMapHref(distributor)}
          className="btn btn-secondary btn-sm"
        >
          View on full map
        </Link>
      }
    >
      {hasShape || pin || servedPins.length ? (
        <DistributorTerritoryMap name={distributor.name} territory={geometry} pin={pin} stores={servedPins} />
      ) : (
        <EmptyRows>Nothing to map yet. There is no territory or matched address for this distributor.</EmptyRows>
      )}
      {distributor.hasThroughData ? (
        <p className="mt-2 text-xs text-muted">
          {formatCount(servedPins.length)} of {formatCount(distributor.locationsServed)} locations served are pinned,{" "}
          {scope.periodLabel}
        </p>
      ) : null}
      <TerritoryText text={distributor.territory} />
    </Panel>
  );
}

/** Territory text from HubSpot. Long agreement text shows three lines until opened. */
function TerritoryText({ text }: { text: string | null }) {
  if (!text) return <p className="mt-3 text-sm text-heading">No territory is set on this distributor in HubSpot.</p>;
  if (text.length <= 200) return <p className="mt-3 text-sm text-heading">{text}</p>;
  return (
    <details className="group mt-3 text-sm text-heading">
      <summary className="cursor-pointer list-none [&::-webkit-details-marker]:hidden">
        <span className="line-clamp-3 group-open:line-clamp-none">{text}</span>
        <span className="mt-1 inline-block text-[11px] uppercase text-link group-open:hidden">
          Show more
        </span>
        <span className="mt-1 hidden text-[11px] uppercase text-link group-open:inline-block">
          Show less
        </span>
      </summary>
    </details>
  );
}
