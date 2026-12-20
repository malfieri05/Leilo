import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { ActivityPanel } from "@/components/activity/activity-panel";
import { InfoTip } from "@/components/info-tip";
import { Panel } from "@/components/panel";
import {
  Breadcrumb,
  BuysThroughText,
  NoParentBadge,
  DataTable,
  DirectoryLoading,
  EmptyRows,
  HubSpotButton,
  NameLink,
  StatusBadge,
  Td,
  Th,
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
import {
  formatChange,
  formatCount,
  formatDay,
  formatDaysAgo,
  formatMoney,
  formatPct,
} from "@/components/directory/format";
import { getAccount } from "@/lib/directory";
import { firstParam, parseDirectoryScope } from "@/lib/directory/params";
import { DIRECTORY_TIPS } from "@/lib/directory/tooltips";

export const metadata: Metadata = { title: "Account" };

export default function AccountDetailPage({ params, searchParams }: PageProps<"/accounts/[id]">) {
  return (
    <Suspense fallback={<DirectoryLoading title="Account" />}>
      <AccountDetailResults params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function AccountDetailResults({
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
  const result = await getAccount(id, scope);
  if (result.state === "redirect") redirect(result.to);
  const notice = stateNotice(result, "Account");
  if (notice) return notice;
  if (result.state !== "ready") return null;
  const { account, locations, extras } = result.data;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Breadcrumb items={[{ label: "Accounts", href: "/accounts" }, { label: account.name }]} />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="font-display text-[1.625rem] leading-[1.15] text-heading">{account.name}</h2>
            <StatusBadge status={account.status} />
            <InfoTip text={DIRECTORY_TIPS.accountStatus} ariaLabel="How account status is set" />
            {account.noParentRecord ? <NoParentBadge /> : null}
          </div>
          <HubSpotButton url={account.hubspotUrl} />
        </div>
        <p className="mt-1 text-sm text-muted">
          {account.industryType ?? "Industry type not set in HubSpot"}
          {account.owner ? ` · Owner ${account.owner}` : ""}
          {" · Buys through "}
          <BuysThroughText value={account.buysThrough} />
        </p>
      </div>

      <TileGrid>
        <Tile
          label="Revenue (period)"
          value={formatMoney(account.periodRevenue)}
          detail={`${formatChange(account.changePct)} vs prior year · ${result.data.scope.periodLabel}`}
        />
        <Tile label="Lifetime revenue" value={formatMoney(account.lifetimeRevenue)} />
        <Tile
          label="Last order"
          value={formatDay(account.lastOrder)}
          detail={formatDaysAgo(account.lastOrder, result.data.scope.asOf) ?? "No orders"}
        />
        <Tile label="First order" value={formatDay(account.firstOrder)} />
        <Tile
          label="Locations ordering (period)"
          value={`${formatCount(account.orderingLocations)} of ${formatCount(account.totalLocations)}`}
          detail={`${formatPct(account.penetrationPct, 0)} of this account's locations`}
          info={`${DIRECTORY_TIPS.locationsOrdering} ${DIRECTORY_TIPS.penetration}`}
        />
        <Tile label="Orders (period)" value={formatCount(account.periodOrders)} />
        <Tile
          label="SKUs carried"
          value={formatCount(account.skusCarried)}
          detail="Last 90 days, whole account"
          info={DIRECTORY_TIPS.skusCarried}
        />
        <Tile label="Contacts" value={formatCount(extras.contacts.length)} />
      </TileGrid>


      <div className="grid gap-6 min-[1100px]:grid-cols-[2fr_1fr] [&>*]:min-w-0">
  <MonthlyRevenuePanel monthly={extras.monthly} title="Revenue by month (all locations)" />
        <OrdersPanel extras={extras} />
      </div>
      <div className="grid gap-6 min-[1500px]:grid-cols-3 [&>*]:min-w-0">
      <Panel title="Locations" action={`${formatCount(locations.length)} locations`}>
        {locations.length === 0 ? (
          <EmptyRows>This account has no locations on record.</EmptyRows>
        ) : (
          <DataTable>
            <thead>
              <tr>
                <Th>Location</Th>
                <Th>Status</Th>
                <Th>State</Th>
                <Th>Buys through</Th>
                <Th right>Revenue (period)</Th>
                <Th right>vs prior</Th>
                <Th>Last order</Th>
              </tr>
            </thead>
            <tbody>
              {locations.map((location) => (
                <tr key={location.id}>
                  <Td>
                    <NameLink href={`/locations/${location.id}`}>{location.name}</NameLink>
                    {!location.hasOrdered ? <span className="block text-xs text-muted">Never ordered</span> : null}
                  </Td>
                  <Td>
                    <StatusBadge status={location.status} />
                  </Td>
                  <Td muted>{location.state ?? "—"}</Td>
                  <Td>
                    <BuysThroughText value={location.buysThrough} />
                  </Td>
                  <Td right>{formatMoney(location.periodRevenue)}</Td>
                  <Td right>{formatChange(location.changePct)}</Td>
                  <Td>{formatDay(location.lastOrder)}</Td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        )}
      </Panel>
      <SkuPanel
        title="SKUs"
        skus={extras.skus}
        notCarried={notCarried(extras)}
        extra="Locations"
      />
        <div className="flex flex-col gap-6">
          <ContactsPanel contacts={extras.contacts} />
      <Suspense fallback={<Panel title="Activity"><EmptyRows>Loading activity…</EmptyRows></Panel>}>
        <ActivityPanel type="account" id={id} openKind={firstParam(input.activity)} />
      </Suspense>
        </div>
      </div>
    </div>
  );
}

function notCarried(extras: { skus: { sku: string }[]; companySkus: { sku: string; name: string }[] }) {
  const carried = new Set(extras.skus.map((sku) => sku.sku));
  return extras.companySkus.filter((sku) => !carried.has(sku.sku));
}
