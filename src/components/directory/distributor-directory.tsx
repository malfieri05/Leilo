import Link from "next/link";
import { Suspense } from "react";
import { DirectoryChrome } from "@/components/directory/directory-chrome";
import { CountTile, DirectoryPager, HubSpotLink, SortHeader } from "@/components/directory/directory-table";
import { ColumnsMenu, DirectoryPrefsSync, type FilterChip } from "@/components/directory/directory-toolbar";
import { DataTable, DistributorStatusBadge, EmptyRows, NameLink, Td } from "@/components/directory/directory-ui";
import { DistributorToolbar } from "@/components/directory/distributor-toolbar";
import { formatChange, formatCount, formatDay, formatMoney, formatPct, podDetail } from "@/components/directory/format";
import { InfoTip } from "@/components/info-tip";
import { Panel } from "@/components/panel";
import { columnsFor, type DirectoryColumn } from "@/lib/directory/columns";
import {
  isPastOnly,
  statusWords,
  throughChangePct,
  tileStatuses,
  type DistributorTile,
} from "@/lib/directory/distributor-list";
import { directoryHref } from "@/lib/directory/links";
import type { SearchInput } from "@/lib/directory/params";
import { DIRECTORY_TIPS, NO_THROUGH_DATA } from "@/lib/directory/tooltips";
import { velocityOf, velocityText } from "@/lib/pods/velocity-model";
import { VELOCITY_TIPS } from "@/lib/pods/velocity-tips";
import {
  DISTRIBUTOR_KIND_LABELS,
  type DistributorListPage,
  type DistributorRow,
} from "@/lib/directory/types";
import { stateNameFromCode } from "@/lib/dsd/territory-states";

const BASE = "/distributors";

const TILES: { id: DistributorTile; label: string }[] = [
  { id: "all", label: "All distributors" },
  { id: "dsd", label: "DSD partners" },
  { id: "kehe", label: "KEHE" },
  { id: "unfi", label: "UNFI" },
  { id: "other", label: "Other distributors" },
  { id: "past", label: "Past distributors" },
];

const HEADER_TIPS: Record<string, string> = {
  kind: DIRECTORY_TIPS.distributorType,
  territory: DIRECTORY_TIPS.distributorTerritory,
  status: DIRECTORY_TIPS.distributorStatus,
  accounts: DIRECTORY_TIPS.distributorAccounts,
  locations: DIRECTORY_TIPS.distributorLocations,
  salesTo: DIRECTORY_TIPS.salesTo,
  salesThrough: DIRECTORY_TIPS.salesThrough,
  change: DIRECTORY_TIPS.vsLastYear,
  skus: DIRECTORY_TIPS.distributorSkus,
  canVelocity: VELOCITY_TIPS.distributorCan,
  powderVelocity: VELOCITY_TIPS.distributorPowder,
  fillRate: DIRECTORY_TIPS.fillRate,
  firstOrder: DIRECTORY_TIPS.firstOrderDate,
  lastOrder: DIRECTORY_TIPS.distributorLastOrder,
};

function buildChips({ filters }: DistributorListPage): FilterChip[] {
  const chips: FilterChip[] = [];
  if (filters.q) chips.push({ key: "q", label: `Search: ${filters.q}`, clear: { q: null } });
  const isDefaultStatus = filters.status.length === 1 && filters.status[0] === "active";
  if (!isDefaultStatus) {
    chips.push({ key: "status", label: `Status: ${statusWords(filters.status) || "all"}`, clear: { status: null } });
  }
  for (const kind of filters.kind) {
    chips.push({
      key: `kind-${kind}`,
      label: `Type: ${DISTRIBUTOR_KIND_LABELS[kind]}`,
      clear: { kind: filters.kind.filter((item) => item !== kind).join(",") || null },
    });
  }
  if (filters.state) {
    chips.push({ key: "state", label: `Territory: ${stateNameFromCode(filters.state)}`, clear: { state: null } });
  }
  if (filters.owner) chips.push({ key: "owner", label: `Owner: ${filters.owner}`, clear: { owner: null } });
  return chips;
}

export function DistributorDirectory({
  page,
  input,
  columns,
}: {
  page: DistributorListPage;
  /** The URL params as the user sees them, so every link keeps the other filters. */
  input: SearchInput;
  columns: string[];
}) {
  const { filters, scope, universe } = page;
  const at = (patch: Record<string, string | null>) => directoryHref(BASE, input, patch);
  const visible = columnsFor("distributors").filter((column) => columns.includes(column.id));
  const past = isPastOnly(filters.status);
  const word = page.total === 1 ? "distributor" : "distributors";
  const counted = statusWords(tileStatuses(filters.status));

  function tileActive(id: DistributorTile) {
    if (id === "past") return past;
    if (past) return false;
    return id === "all" ? filters.kind.length === 0 : filters.kind.length === 1 && filters.kind[0] === id;
  }

  function tileHref(id: DistributorTile) {
    if (id === "past") return at({ status: past ? null : "past", kind: null });
    const kind = id === "all" || tileActive(id) ? null : id;
    // Leaving the Past tile goes back to the default status. Otherwise the chosen status stays.
    return at(past ? { kind, status: null } : { kind });
  }

  return (
    <div className="flex flex-col gap-5">
      <Suspense fallback={<div className="h-[4.75rem]" aria-hidden />}>
        <DirectoryChrome />
      </Suspense>

      <div>
        <p className="font-display text-xl text-heading">
          {formatCount(universe.active)} active · {formatCount(universe.past)} past · {formatCount(universe.prospect)}{" "}
          prospect distributors
        </p>
        <p className="mt-1 text-sm text-muted">
          Every distributor company in HubSpot. Sales, accounts served, and locations served use {scope.periodLabel}.
        </p>
      </div>

      <Suspense fallback={<div className="h-24" aria-hidden />}>
        <DirectoryPrefsSync level="distributors" />
        <DistributorToolbar
          chips={buildChips(page)}
          q={filters.q}
          kind={filters.kind}
          status={filters.status}
          state={filters.state}
          owner={filters.owner}
          states={page.stateOptions.map((code) => ({ id: code, label: stateNameFromCode(code) }))}
          owners={page.ownerOptions}
        />
      </Suspense>

      <section aria-label="Distributor counts by type">
        <div className="mb-2 flex items-center gap-1.5 text-sm text-muted">
          <span>
            Type counts are of {counted ? `${counted} ` : "all "}distributors, after the search, territory, and owner
            filters. Past distributors are counted on their own.
          </span>
          <InfoTip text={DIRECTORY_TIPS.distributorType} ariaLabel="How distributor type is decided" />
        </div>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-3">
          {TILES.map((tile) => (
            <CountTile
              key={tile.id}
              href={tileHref(tile.id)}
              label={tile.id === "all" && counted ? `All ${counted} distributors` : tile.label}
              value={page.tileCounts[tile.id]}
              active={tileActive(tile.id)}
            />
          ))}
        </div>
      </section>

      <Panel
        title="Distributors"
        titleAside={<span className="text-sm text-muted">{formatCount(page.total)} {word}</span>}
        action={
          <div className="flex items-center gap-2 normal-case tracking-normal">
            <Suspense fallback={null}>
              <ColumnsMenu level="distributors" visible={columns} />
            </Suspense>
          </div>
        }
      >
        {page.rows.length === 0 ? (
          <EmptyRows>
            No distributors match these filters.{" "}
            <Link
              href={at({ q: null, kind: null, status: null, state: null, owner: null })}
              className="btn btn-secondary btn-sm"
            >
              Clear all
            </Link>
          </EmptyRows>
        ) : (
          <DataTable>
            <thead>
              <tr>
                {visible.map((column) => (
                  <SortHeader
                    key={column.id}
                    column={column}
                    label={column.label}
                    tip={HEADER_TIPS[column.id] ?? null}
                    sort={filters.sort}
                    dir={filters.dir}
                    href={at}
                  />
                ))}
              </tr>
            </thead>
            <tbody>
              {page.rows.map((row) => (
                <tr key={row.id}>
                  {visible.map((column) => (
                    <Cell key={column.id} column={column} row={row} />
                  ))}
                </tr>
              ))}
            </tbody>
          </DataTable>
        )}
        <DirectoryPager
          page={page.page}
          pageSize={page.pageSize}
          total={page.total}
          word={word}
          href={at}
        />
      </Panel>
    </div>
  );
}

/** A served count or a sales-through figure. Missing data reads as missing, not as zero. */
function NoThrough() {
  return (
    <span className="text-muted" title={DIRECTORY_TIPS.noThroughData}>
      —
    </span>
  );
}

/** Dollars per POD per week, with units under it. */
function VelocityCellText({ row, kind, unit }: { row: DistributorRow; kind: "can" | "powder"; unit: string }) {
  const cell = row.velocity?.[kind];
  const dollars = cell ? velocityOf(cell, "dollars") : null;
  const units = cell ? velocityOf(cell, "units") : null;
  if (dollars == null) {
    return (
      <Td right>
        <span className="text-muted" title={
            cell
              ? "No active PODs in this period."
              : row.hasThroughData
                ? "Velocity could not be loaded. Reload the page to try again."
                : DIRECTORY_TIPS.noThroughData
          }>
          —
        </span>
      </Td>
    );
  }
  return (
    <Td right>
      {velocityText(dollars, "dollars")}
      <span className="block text-xs font-normal text-muted">
        {velocityText(units, "units")} {unit}
      </span>
    </Td>
  );
}

function Cell({ column, row }: { column: DirectoryColumn; row: DistributorRow }) {
  switch (column.id) {
    case "name":
      return (
        <Td>
          <NameLink href={`${BASE}/${row.id}`}>{row.name}</NameLink>
        </Td>
      );
    case "kind":
      return <Td muted>{DISTRIBUTOR_KIND_LABELS[row.kind]}</Td>;
    case "territory":
      return (
        <Td muted>
          <span className="line-clamp-2 max-w-md" title={row.territory ?? undefined}>
            {row.territory ?? "—"}
          </span>
        </Td>
      );
    case "status":
      return (
        <Td>
          <DistributorStatusBadge status={row.status} />
        </Td>
      );
    case "accounts":
      return <Td right>{row.hasThroughData ? formatCount(row.accountsServed) : <NoThrough />}</Td>;
    case "locations":
      return <Td right>{row.hasThroughData ? formatCount(row.locationsServed) : <NoThrough />}</Td>;
    case "salesTo":
      return <Td right>{formatMoney(row.salesTo)}</Td>;
    case "salesThrough":
      return (
        <Td right>
          {row.hasThroughData ? (
            formatMoney(row.salesThrough)
          ) : (
            <span className="text-xs italic text-muted" title={DIRECTORY_TIPS.noThroughData}>
              {NO_THROUGH_DATA}
            </span>
          )}
        </Td>
      );
    case "change":
      return <Td right>{formatChange(throughChangePct(row))}</Td>;
    case "skus": {
      const detail = podDetail(row);
      const unreported = row.skusCarried === 0 && row.cansUnreported;
      return (
        <Td right>
          {unreported ? <span className="text-muted">Flavors not reported</span> : formatCount(row.skusCarried)}
          {detail ? <span className="block text-xs font-normal text-muted">{detail}</span> : null}
        </Td>
      );
    }
    case "mixPods":
      return <Td right>{formatCount(row.mixPods)}</Td>;
    case "extractPods":
      return <Td right>{formatCount(row.extractPods)}</Td>;
    case "flakesPods":
      return <Td right>{formatCount(row.flakesPods)}</Td>;
    case "canVelocity":
      return <VelocityCellText row={row} kind="can" unit="cans" />;
    case "powderVelocity":
      return <VelocityCellText row={row} kind="powder" unit="units" />;
    case "fillRate":
      return <Td right>{row.fillRatePct == null ? "Not tracked" : formatPct(row.fillRatePct)}</Td>;
    case "firstOrder":
      return <Td nowrap>{formatDay(row.firstOrderDate)}</Td>;
    case "lastOrder":
      return <Td nowrap>{formatDay(row.lastOrder)}</Td>;
    case "hubspot":
      return (
        <Td>
          <HubSpotLink url={row.hubspotUrl} />
        </Td>
      );
    default:
      return <Td>—</Td>;
  }
}
