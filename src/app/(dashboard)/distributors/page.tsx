import { Suspense } from "react";
import { connection } from "next/server";
import type { Metadata } from "next";
import Link from "next/link";
import { Panel } from "@/components/panel";
import { DistributorStatusToggle } from "@/components/directory/distributor-status-toggle";
import {
  DataTable,
  DirectoryLoading,
  EmptyRows,
  NameLink,
  Td,
  Th,
  Tile,
  TileGrid,
  stateNotice,
} from "@/components/directory/directory-ui";
import { formatChange, formatCount, formatDay, formatMoney, formatPct } from "@/components/directory/format";
import { getDistributors } from "@/lib/directory";
import { parseDirectoryScope, parseDistributorFilters } from "@/lib/directory/params";
import { DIRECTORY_TIPS, NO_THROUGH_DATA } from "@/lib/directory/tooltips";
import { DISTRIBUTOR_KIND_LABELS, DISTRIBUTOR_STATUS_LABELS } from "@/lib/directory/types";

export const metadata: Metadata = { title: "Distributors" };

export default function DistributorsPage({ searchParams }: PageProps<"/distributors">) {
  return (
    <Suspense fallback={<DirectoryLoading title="Distributors" />}>
      <DistributorResults searchParams={searchParams} />
    </Suspense>
  );
}

async function DistributorResults({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await connection();
  const input = await searchParams;
  const { scope } = parseDirectoryScope(input, new Date());
  const filters = parseDistributorFilters(input);
  const result = await getDistributors({ scope, filters });
  const notice = stateNotice(result, "Distributors");
  if (notice) return notice;
  if (result.state !== "ready") return null;
  const page = result.data;
  const status = filters.status[0] ?? "active";
  const pages = Math.max(1, Math.ceil(page.total / page.pageSize));
  const pageLink = (target: number) => {
    const query = new URLSearchParams();
    if (status !== "active") query.set("status", status);
    if (target > 1) query.set("page", String(target));
    const text = query.toString();
    return text ? `/distributors?${text}` : "/distributors";
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <DistributorStatusToggle value={status} />
        <p className="text-sm text-muted">
          Region: {scope.region}. Period: {scope.periodLabel}.
        </p>
      </div>
      <TileGrid>
        {(["active", "past", "prospect"] as const).map((key) => (
          <Tile
            key={key}
            label={`${DISTRIBUTOR_STATUS_LABELS[key]} distributors`}
            value={formatCount(page.statusCounts[key])}
          />
        ))}
        <Tile label="Shown" value={formatCount(page.total)} detail={`${DISTRIBUTOR_STATUS_LABELS[status]} distributors`} />
      </TileGrid>
      <Panel
        title="Distributors"
        action={`${formatCount(page.total)} ${DISTRIBUTOR_STATUS_LABELS[status].toLowerCase()}`}
      >
        {page.rows.length === 0 ? (
          <EmptyRows>No {DISTRIBUTOR_STATUS_LABELS[status].toLowerCase()} distributors match.</EmptyRows>
        ) : (
          <DataTable>
            <thead>
              <tr>
                <Th>Distributor</Th>
                <Th>Type</Th>
                <Th>Territory</Th>
                <Th right>Sales to</Th>
                <Th right>Sales through</Th>
                <Th right>vs prior</Th>
                <Th right>Accounts served</Th>
                <Th right info={`${DIRECTORY_TIPS.keheLocations} ${DIRECTORY_TIPS.locationsOrdering}`}>
                  Locations served
                </Th>
                <Th right info={DIRECTORY_TIPS.fillRate}>
                  Fill rate
                </Th>
                <Th info={DIRECTORY_TIPS.firstOrderDate}>First order date</Th>
                <Th>Last order</Th>
              </tr>
            </thead>
            <tbody>
              {page.rows.map((row) => (
                <tr key={row.id}>
                  <Td>
                    <NameLink href={`/distributors/${row.id}`}>{row.name}</NameLink>
                  </Td>
                  <Td muted>{DISTRIBUTOR_KIND_LABELS[row.kind]}</Td>
                  <Td muted>
                    <span className="line-clamp-2 max-w-md" title={row.territory ?? undefined}>
                      {row.territory ?? "—"}
                    </span>
                  </Td>
                  <Td right>{formatMoney(row.salesTo)}</Td>
                  {row.hasThroughData ? (
                    <>
                      <Td right>{formatMoney(row.salesThrough)}</Td>
                      <Td right>
                        {formatChange(
                          row.priorSalesThrough > 0
                            ? ((row.salesThrough - row.priorSalesThrough) / row.priorSalesThrough) * 100
                            : null,
                        )}
                      </Td>
                      <Td right>{formatCount(row.accountsServed)}</Td>
                      <Td right>{formatCount(row.locationsServed)}</Td>
                    </>
                  ) : (
                    <td colSpan={4} className="py-2 pr-3 text-right text-xs italic text-muted" title={DIRECTORY_TIPS.noThroughData}>
                      {NO_THROUGH_DATA}
                    </td>
                  )}
                  <Td right>{row.fillRatePct == null ? "Not tracked" : formatPct(row.fillRatePct)}</Td>
                  <Td>{formatDay(row.firstOrderDate)}</Td>
                  <Td>{formatDay(row.lastOrder)}</Td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        )}
        <div className="mt-3 flex items-center justify-between text-sm text-muted">
          <span>
            Page {page.page} of {pages}
          </span>
          <span className="flex gap-3">
            {page.page > 1 ? (
              <Link href={pageLink(page.page - 1)} className="underline">
                Previous
              </Link>
            ) : null}
            {page.page < pages ? (
              <Link href={pageLink(page.page + 1)} className="underline">
                Next
              </Link>
            ) : null}
          </span>
        </div>
      </Panel>
    </div>
  );
}
