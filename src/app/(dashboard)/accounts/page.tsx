import { Suspense } from "react";
import { connection } from "next/server";
import type { Metadata } from "next";
import Link from "next/link";
import { Panel } from "@/components/panel";
import {
  BuysThroughText,
  NoParentBadge,
  DataTable,
  DirectoryLoading,
  EmptyRows,
  NameLink,
  StatusBadge,
  Td,
  Th,
  Tile,
  TileGrid,
  stateNotice,
} from "@/components/directory/directory-ui";
import { formatChange, formatCount, formatDay, formatMoney, formatPct } from "@/components/directory/format";
import { getAccounts, getLocations } from "@/lib/directory";
import { DIRECTORY_TIPS } from "@/lib/directory/tooltips";
import { parseDirectoryFilters, parseDirectoryLevel, parseDirectoryScope } from "@/lib/directory/params";
import { DIRECTORY_STATUS_LABELS, DIRECTORY_STATUSES, type ListPage } from "@/lib/directory/types";
import type { AccountRow, LocationRow } from "@/lib/directory/types";

export const metadata: Metadata = { title: "Accounts" };

export default function AccountsDirectoryPage({ searchParams }: PageProps<"/accounts">) {
  return (
    <Suspense fallback={<DirectoryLoading title="Accounts" />}>
      <DirectoryResults searchParams={searchParams} />
    </Suspense>
  );
}

async function DirectoryResults({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await connection();
  const input = await searchParams;
  const level = parseDirectoryLevel(input);
  const { scope } = parseDirectoryScope(input, new Date());
  const filters = parseDirectoryFilters(input, level);

  if (level === "locations") {
    const result = await getLocations({ scope, filters });
    const notice = stateNotice(result, "Locations");
    if (notice) return notice;
    if (result.state !== "ready") return null;
    return <LocationsPhase1 page={result.data} />;
  }

  const result = await getAccounts({ scope, filters });
  const notice = stateNotice(result, "Accounts");
  if (notice) return notice;
  if (result.state !== "ready") return null;
  return <AccountsPhase1 page={result.data} />;
}

function Header({ level, page }: { level: "accounts" | "locations"; page: ListPage<AccountRow | LocationRow> }) {
  const { universe, scope } = page;
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted">
        {level === "accounts"
          ? "One row per ACCOUNT: a chain, or a single store that stands alone."
          : "One row per LOCATION: the HubSpot company an order is attached to."}{" "}
        Region: {scope.region}. Period: {scope.periodLabel}.{" "}
        <Link
          href={level === "accounts" ? "/accounts?level=locations" : "/accounts"}
          className="font-medium text-heading underline"
        >
          {level === "accounts" ? "Show locations" : "Show accounts"}
        </Link>
      </p>
      <TileGrid>
        <Tile label="Accounts" value={formatCount(universe.accounts)} detail="In this region, lifetime" />
        <Tile label="Locations" value={formatCount(universe.locations)} detail="In this region, lifetime" />
        <Tile
          label={level === "accounts" ? "Accounts matching" : "Locations matching"}
          value={formatCount(page.total)}
          detail="After filters"
        />
      </TileGrid>
      <TileGrid>
        {DIRECTORY_STATUSES.map((status) => (
          <Tile
            key={status}
            label={`${DIRECTORY_STATUS_LABELS[status]} (${level === "accounts" ? "accounts" : "locations"})`}
            value={formatCount(page.statusCounts[status])}
            info={level === "accounts" ? DIRECTORY_TIPS.accountStatus : undefined}
          />
        ))}
      </TileGrid>
    </div>
  );
}

function Pager({ page, level }: { page: ListPage<AccountRow | LocationRow>; level: "accounts" | "locations" }) {
  const pages = Math.max(1, Math.ceil(page.total / page.pageSize));
  const link = (target: number) => {
    const query = new URLSearchParams();
    if (level === "locations") query.set("level", "locations");
    if (target > 1) query.set("page", String(target));
    const text = query.toString();
    return text ? `/accounts?${text}` : "/accounts";
  };
  return (
    <div className="mt-3 flex items-center justify-between text-sm text-muted">
      <span>
        Page {page.page} of {pages} · {formatCount(page.total)} {level}
      </span>
      <span className="flex gap-3">
        {page.page > 1 ? (
          <Link href={link(page.page - 1)} className="underline">
            Previous
          </Link>
        ) : null}
        {page.page < pages ? (
          <Link href={link(page.page + 1)} className="underline">
            Next
          </Link>
        ) : null}
      </span>
    </div>
  );
}

function AccountsPhase1({ page }: { page: ListPage<AccountRow> }) {
  return (
    <div className="flex flex-col gap-6">
      <Header level="accounts" page={page} />
      <Panel title="Accounts" action={`${formatCount(page.total)} accounts`}>
        {page.rows.length === 0 ? (
          <EmptyRows>No accounts match.</EmptyRows>
        ) : (
          <DataTable>
            <thead>
              <tr>
                <Th>Account</Th>
                <Th>Industry type</Th>
                <Th info={DIRECTORY_TIPS.accountStatus}>Status</Th>
                <Th>Buys through</Th>
                <Th right info={`${DIRECTORY_TIPS.locationsOrdering} ${DIRECTORY_TIPS.penetration}`}>
                  Locations (ordering / total)
                </Th>
                <Th right>Revenue (period)</Th>
                <Th right>vs prior</Th>
                <Th>Last order</Th>
              </tr>
            </thead>
            <tbody>
              {page.rows.map((row) => (
                <tr key={row.id}>
                  <Td>
                    <NameLink href={`/accounts/${row.id}`}>{row.name}</NameLink>
                    {row.noParentRecord ? (
                      <span className="ml-2 align-middle">
                        <NoParentBadge />
                      </span>
                    ) : null}
                  </Td>
                  <Td muted>{row.industryType ?? "Unclassified"}</Td>
                  <Td>
                    <StatusBadge status={row.status} />
                  </Td>
                  <Td>
                    <BuysThroughText value={row.buysThrough} />
                  </Td>
                  <Td right>
                    {formatCount(row.orderingLocations)} / {formatCount(row.totalLocations)}
                    <span className="block text-xs text-muted">{formatPct(row.penetrationPct, 0)} of locations</span>
                  </Td>
                  <Td right>{formatMoney(row.periodRevenue)}</Td>
                  <Td right>{formatChange(row.changePct)}</Td>
                  <Td>{formatDay(row.lastOrder)}</Td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        )}
        <Pager page={page} level="accounts" />
      </Panel>
    </div>
  );
}

function LocationsPhase1({ page }: { page: ListPage<LocationRow> }) {
  return (
    <div className="flex flex-col gap-6">
      <Header level="locations" page={page} />
      <Panel title="Locations" action={`${formatCount(page.total)} locations`}>
        {page.rows.length === 0 ? (
          <EmptyRows>No locations match.</EmptyRows>
        ) : (
          <DataTable>
            <thead>
              <tr>
                <Th>Location</Th>
                <Th>Account</Th>
                <Th>Industry type</Th>
                <Th>Status</Th>
                <Th>Buys through</Th>
                <Th>State</Th>
                <Th right>Revenue (period)</Th>
                <Th right>vs prior</Th>
                <Th>Last order</Th>
              </tr>
            </thead>
            <tbody>
              {page.rows.map((row) => (
                <tr key={row.id}>
                  <Td>
                    <NameLink href={`/locations/${row.id}`}>{row.name}</NameLink>
                    {row.noParentRecord ? (
                      <span className="ml-2 align-middle">
                        <NoParentBadge />
                      </span>
                    ) : null}
                  </Td>
                  <Td>
                    {row.hasParentAccount ? (
                      <NameLink href={`/accounts/${row.accountId}`}>{row.accountName}</NameLink>
                    ) : (
                      <span className="text-muted">Stands alone</span>
                    )}
                  </Td>
                  <Td muted>{row.industryType ?? "Unclassified"}</Td>
                  <Td>
                    <StatusBadge status={row.status} />
                  </Td>
                  <Td>
                    <BuysThroughText value={row.buysThrough} />
                  </Td>
                  <Td muted>{row.state ?? "—"}</Td>
                  <Td right>{formatMoney(row.periodRevenue)}</Td>
                  <Td right>{formatChange(row.changePct)}</Td>
                  <Td>{formatDay(row.lastOrder)}</Td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        )}
        <Pager page={page} level="locations" />
      </Panel>
    </div>
  );
}
