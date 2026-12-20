import { Suspense } from "react";
import { connection } from "next/server";
import type { Metadata } from "next";
import { ActivityPanel } from "@/components/activity/activity-panel";
import { Panel } from "@/components/panel";
import {
  Breadcrumb,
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
  DistributorMonthlyPanel,
  SkuPanel,
} from "@/components/directory/detail-sections";
import { formatChange, formatCount, formatDay, formatMoney, formatPct } from "@/components/directory/format";
import { getDistributor } from "@/lib/directory";
import { firstParam, parseDirectoryScope } from "@/lib/directory/params";
import { DIRECTORY_TIPS, NO_THROUGH_DATA } from "@/lib/directory/tooltips";
import {
  DISTRIBUTOR_KIND_LABELS,
  DISTRIBUTOR_STATUS_LABELS,
  type ServedRetailerRow,
} from "@/lib/directory/types";
import { changePct } from "@/lib/directory/rows";

export const metadata: Metadata = { title: "Distributor" };

export default function DistributorDetailPage({ params, searchParams }: PageProps<"/distributors/[id]">) {
  return (
    <Suspense fallback={<DirectoryLoading title="Distributor" />}>
      <DistributorDetailResults params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function DistributorDetailResults({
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
  const result = await getDistributor(id, scope);
  const notice = stateNotice(result, "Distributor");
  if (notice) return notice;
  if (result.state !== "ready") return null;
  const data = result.data;
  const { distributor } = data;
  const geometry = data.territoryGeometry;
  const territoryParts = [
    geometry.states.length ? `States: ${geometry.states.join(", ")}` : null,
    geometry.counties.length ? `Counties: ${geometry.counties.map((c) => `${c.name}, ${c.state}`).join("; ")}` : null,
    geometry.metros.length ? `Metros: ${geometry.metros.map((m) => m.place).join("; ")}` : null,
  ].filter(Boolean);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Breadcrumb items={[{ label: "Distributors", href: "/distributors" }, { label: distributor.name }]} />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="font-display text-[1.625rem] leading-[1.15] text-heading">{distributor.name}</h2>
            <span className="rounded-full bg-cream/70 px-2.5 py-0.5 text-xs font-medium text-muted">
              {DISTRIBUTOR_STATUS_LABELS[distributor.status]}
            </span>
          </div>
          <HubSpotButton url={distributor.hubspotUrl} />
        </div>
        <p className="mt-1 text-sm text-muted">
          {DISTRIBUTOR_KIND_LABELS[distributor.kind]}
          {distributor.owner ? ` · Owner ${distributor.owner}` : ""}
          {distributor.address ? ` · ${distributor.address}` : ""}
        </p>
      </div>

      <TileGrid>
        <Tile
          label="Sales to (period)"
          value={formatMoney(distributor.salesTo)}
          detail={`${formatChange(changePct(distributor.salesTo, distributor.priorSalesTo))} vs prior year · invoices to the distributor`}
        />
        <Tile
          label="Sales through (period)"
          value={
            distributor.hasThroughData ? (
              formatMoney(distributor.salesThrough)
            ) : (
              <span className="text-base font-medium text-muted">{NO_THROUGH_DATA}</span>
            )
          }
          detail={
            distributor.hasThroughData
              ? `${formatChange(changePct(distributor.salesThrough, distributor.priorSalesThrough))} vs prior year · retailer orders it fills`
              : "No retailer orders are attributed to this distributor"
          }
          info={distributor.hasThroughData ? undefined : DIRECTORY_TIPS.noThroughData}
        />
        <Tile
          label="Accounts served"
          value={distributor.hasThroughData ? formatCount(distributor.accountsServed) : "—"}
          detail={distributor.hasThroughData ? "ACCOUNTS ordering in the period" : NO_THROUGH_DATA}
        />
        <Tile
          label="Locations served"
          value={distributor.hasThroughData ? formatCount(distributor.locationsServed) : "—"}
          detail={distributor.hasThroughData ? "LOCATIONS ordering in the period" : NO_THROUGH_DATA}
          info={
            distributor.kind === "kehe"
              ? `${DIRECTORY_TIPS.keheLocations} ${DIRECTORY_TIPS.locationsOrdering}`
              : DIRECTORY_TIPS.locationsOrdering
          }
        />
        <Tile
          label="Fill rate"
          value={distributor.fillRatePct == null ? "Not tracked" : formatPct(distributor.fillRatePct)}
          detail={distributor.fillRatePct == null ? "Only KEHE reports fill" : "Product dollars shipped / ordered"}
          info={DIRECTORY_TIPS.fillRate}
        />
        <Tile
          label="First order date"
          value={formatDay(distributor.firstOrderDate)}
          detail="First paid order to them"
          info={DIRECTORY_TIPS.firstOrderDate}
        />
        <Tile label="Last order" value={formatDay(distributor.lastOrder)} />
        <Tile
          label="SKUs carried"
          value={formatCount(distributor.skusCarried)}
          detail="Last 90 days"
          info={DIRECTORY_TIPS.skusCarried}
        />
      </TileGrid>

      <div className="grid gap-6 min-[1100px]:grid-cols-[2fr_1fr] [&>*]:min-w-0">
      <Panel title="Territory" action="HubSpot Distributor Territory" className="min-[1100px]:order-2">
        {distributor.territory ? (
          <div className="flex flex-col gap-2 text-sm">
            <p>{distributor.territory}</p>
            {territoryParts.length ? <p className="text-muted">{territoryParts.join(" · ")}</p> : null}
          </div>
        ) : (
          <EmptyRows>No territory is set on this distributor in HubSpot.</EmptyRows>
        )}
      </Panel>
      <div className="min-w-0 min-[1100px]:order-1"><DistributorMonthlyPanel monthly={data.monthly} /></div>
      </div>
      <div className="grid gap-6 min-[1500px]:grid-cols-3 [&>*]:min-w-0">
      <RetailerPanel
        title="Accounts served"
        unit="accounts"
        rows={data.retailerAccounts}
        total={data.retailerAccountTotal}
        hrefFor={(row) => `/accounts/${row.id}`}
      />
      <RetailerPanel
        title="Locations served"
        unit="locations"
        rows={data.retailerLocations}
        total={data.retailerLocationTotal}
        hrefFor={(row) => `/locations/${row.id}`}
        showAccount
      />

        <div className="flex flex-col gap-6">
      <SkuPanel title="SKUs" skus={data.skusCarried} notCarried={data.skusNotCarried} />
      <ContactsPanel contacts={data.contacts} />
      <Suspense fallback={<Panel title="Activity"><EmptyRows>Loading activity…</EmptyRows></Panel>}>
        <ActivityPanel type="distributor" id={id} openKind={firstParam(input.activity)} />
      </Suspense>
        </div>
      </div>
    </div>
  );
}

function RetailerPanel({
  title,
  unit,
  rows,
  total,
  hrefFor,
  showAccount,
}: {
  title: string;
  unit: "accounts" | "locations";
  rows: ServedRetailerRow[];
  total: number;
  hrefFor: (row: ServedRetailerRow) => string;
  showAccount?: boolean;
}) {
  return (
    <Panel title={title} action={`${formatCount(rows.length)} of ${formatCount(total)} ${unit}`}>
      {rows.length === 0 ? (
        <EmptyRows>No {unit} ordered through this distributor in the period.</EmptyRows>
      ) : (
        <DataTable>
          <thead>
            <tr>
              <Th>{unit === "accounts" ? "Account" : "Location"}</Th>
              {showAccount ? <Th>Account</Th> : null}
              <Th>Industry type</Th>
              <Th>Status</Th>
              <Th right>Sales through</Th>
              <Th>Last order</Th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <Td>
                  <NameLink href={hrefFor(row)}>{row.name}</NameLink>
                </Td>
                {showAccount ? (
                  <Td>
                    {row.accountId && row.accountName ? (
                      <NameLink href={`/accounts/${row.accountId}`}>{row.accountName}</NameLink>
                    ) : (
                      "—"
                    )}
                  </Td>
                ) : null}
                <Td muted>{row.industryType ?? "Unclassified"}</Td>
                <Td>
                  <StatusBadge status={row.status} />
                </Td>
                <Td right>{formatMoney(row.salesThrough)}</Td>
                <Td>{formatDay(row.lastOrder)}</Td>
              </tr>
            ))}
          </tbody>
        </DataTable>
      )}
    </Panel>
  );
}
