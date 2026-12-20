import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { ActivityPanel } from "@/components/activity/activity-panel";
import { Panel } from "@/components/panel";
import {
  Breadcrumb,
  BuysThroughText,
  DirectoryLoading,
  EmptyRows,
  HubSpotButton,
  NameLink,
  NoParentBadge,
  StatusBadge,
  Tile,
  TileGrid,
  stateNotice,
} from "@/components/directory/directory-ui";
import {
  ContactsPanel,
  MonthlyRevenuePanel,
  OrdersPanel,
  SkuPanel,
} from "@/components/directory/detail-sections";
import { formatChange, formatCount, formatDay, formatDaysAgo, formatMoney } from "@/components/directory/format";
import { getLocation } from "@/lib/directory";
import { firstParam, parseDirectoryScope } from "@/lib/directory/params";
import { DIRECTORY_TIPS } from "@/lib/directory/tooltips";

export const metadata: Metadata = { title: "Location" };

export default function LocationDetailPage({ params, searchParams }: PageProps<"/locations/[id]">) {
  return (
    <Suspense fallback={<DirectoryLoading title="Location" />}>
      <LocationDetailResults params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function LocationDetailResults({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await connection();
  const { id } = await params;
  const input = await searchParams;
  const { scope } = parseDirectoryScope(input, new Date());
  const result = await getLocation(id, scope);
  if (result.state === "redirect") redirect(result.to);
  const notice = stateNotice(result, "Location");
  if (notice) return notice;
  if (result.state !== "ready") return null;
  const { location, account, extras } = result.data;
  const carried = new Set(extras.skus.map((sku) => sku.sku));
  const notCarried = extras.companySkus.filter((sku) => !carried.has(sku.sku));

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Breadcrumb
          items={[
            { label: "Accounts", href: "/accounts" },
            ...(account && location.hasParentAccount
              ? [{ label: account.name, href: `/accounts/${account.id}` }]
              : []),
            { label: location.name },
          ]}
        />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="font-display text-[1.625rem] leading-[1.15] text-heading">{location.name}</h2>
            <StatusBadge status={location.status} />
            {location.noParentRecord ? <NoParentBadge /> : null}
          </div>
          <HubSpotButton url={location.hubspotUrl} />
        </div>
        <p className="mt-1 text-sm text-muted">
          {location.industryType ?? "Industry type not set in HubSpot"}
          {location.address ? ` · ${location.address}` : location.state ? ` · ${location.state}` : ""}
          {location.owner ? ` · Owner ${location.owner}` : ""}
          {" · Buys through "}
          <BuysThroughText value={location.buysThrough} />
        </p>
        <p className="mt-1 text-sm text-muted">
          {location.hasParentAccount && account ? (
            <>
              Location of account <NameLink href={`/accounts/${account.id}`}>{account.name}</NameLink>
            </>
          ) : (
            "This location stands alone: it is its own account."
          )}
        </p>
      </div>

      <TileGrid>
        <Tile
          label="Revenue (period)"
          value={formatMoney(location.periodRevenue)}
          detail={`${formatChange(location.changePct)} vs prior year · ${result.data.scope.periodLabel}`}
        />
        <Tile label="Lifetime revenue" value={formatMoney(location.lifetimeRevenue)} />
        <Tile
          label="Last order"
          value={formatDay(location.lastOrder)}
          detail={formatDaysAgo(location.lastOrder, result.data.scope.asOf) ?? "No orders"}
        />
        <Tile label="First order" value={formatDay(location.firstOrder)} />
        <Tile label="Orders (period)" value={formatCount(location.periodOrders)} />
        <Tile
          label="SKUs carried"
          value={formatCount(location.skusCarried)}
          detail="Last 90 days"
          info={DIRECTORY_TIPS.skusCarried}
        />
      </TileGrid>

      <div className="grid gap-6 min-[1100px]:grid-cols-[2fr_1fr] [&>*]:min-w-0">
        <MonthlyRevenuePanel monthly={extras.monthly} title="Revenue by month" />
        <OrdersPanel extras={extras} />
      </div>
      <div className="grid gap-6 min-[1500px]:grid-cols-3 [&>*]:min-w-0">
        <SkuPanel title="SKUs" skus={extras.skus} notCarried={notCarried} />
        <ContactsPanel contacts={extras.contacts} />
      <Suspense fallback={<Panel title="Activity"><EmptyRows>Loading activity…</EmptyRows></Panel>}>
        <ActivityPanel type="location" id={id} openKind={firstParam(input.activity)} />
      </Suspense>
      </div>
    </div>
  );
}
