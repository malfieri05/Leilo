import { PageNote } from "@/components/page-note";
import Link from "next/link";
import { Suspense } from "react";
import { DirectoryChrome } from "@/components/directory/directory-chrome";
import { CountTile, DirectoryPager, HubSpotLink, SortHeader } from "@/components/directory/directory-table";
import {
  BuysThroughText,
  DataTable,
  EmptyRows,
  NameLink,
  NoParentBadge,
  StatusBadge,
  Td,
} from "@/components/directory/directory-ui";
import {
  ColumnsMenu,
  DirectoryPrefsSync,
  DirectoryToolbar,
  type FilterChip,
} from "@/components/directory/directory-toolbar";
import { formatChange, formatCount, formatDay, formatMoney, formatPct, podDetail } from "@/components/directory/format";
import { InfoTip } from "@/components/info-tip";
import { Panel } from "@/components/panel";
import { RunRateValue } from "@/components/run-rate";
import { ListCsv } from "@/components/table-csv";
import { DSD_PARTNER_CONFIG } from "@/config/dsd-partners";
import { NO_INDUSTRY, columnLabel, columnsFor, type DirectoryColumn } from "@/lib/directory/columns";
import { directoryHref } from "@/lib/directory/links";
import type { SearchInput } from "@/lib/directory/params";
import { DIRECTORY_TIPS } from "@/lib/directory/tooltips";
import {
  DIRECTORY_STATUS_LABELS,
  DIRECTORY_STATUSES,
  type AccountRow,
  type DirectoryLevel,
  type ListPage,
  type LocationRow,
} from "@/lib/directory/types";

const THROUGH_OPTIONS = [
  { id: "direct", label: "Direct" },
  { id: "kehe", label: "KEHE" },
  { id: "unfi", label: "UNFI" },
  { id: "dsd", label: "DSD (any partner)" },
  ...DSD_PARTNER_CONFIG.map((partner) => ({ id: `dsd:${partner.slug}`, label: `DSD: ${partner.label}` })),
];

function throughLabel(id: string) {
  const key = id.includes(":") || ["direct", "kehe", "unfi", "dsd"].includes(id) ? id : `dsd:${id}`;
  return THROUGH_OPTIONS.find((option) => option.id === key)?.label ?? id;
}

function levelWord(level: DirectoryLevel) {
  return level === "accounts" ? "accounts" : "locations";
}

function buildChips(page: ListPage<AccountRow | LocationRow>, level: DirectoryLevel): FilterChip[] {
  const { filters } = page;
  const chips: FilterChip[] = [];
  if (filters.q) chips.push({ key: "q", label: `Search: ${filters.q}`, clear: { q: null } });
  for (const status of filters.status) {
    chips.push({
      key: `status-${status}`,
      label: `Status: ${DIRECTORY_STATUS_LABELS[status]}`,
      clear: { status: filters.status.filter((item) => item !== status).join(",") || null },
    });
  }
  for (const industry of filters.industry) {
    chips.push({
      key: `industry-${industry}`,
      label: `Industry: ${industry}`,
      clear: { industry: filters.industry.filter((item) => item !== industry).join(",") || null },
    });
  }
  for (const through of filters.through) {
    chips.push({
      key: `through-${through}`,
      label: `Buys through: ${throughLabel(through)}`,
      clear: { through: filters.through.filter((item) => item !== through).join(",") || null },
    });
  }
  if (filters.state) chips.push({ key: "state", label: `State: ${filters.state}`, clear: { state: null } });
  if (filters.owner) chips.push({ key: "owner", label: `Owner: ${filters.owner}`, clear: { owner: null } });
  if (filters.lastOrderWithin) {
    chips.push({
      key: "lastOrder",
      label: `Last order within ${filters.lastOrderWithin} days`,
      clear: { lastOrder: null },
    });
  }
  if (filters.lastOrderFrom || filters.lastOrderTo) {
    const from = filters.lastOrderFrom ? formatDay(filters.lastOrderFrom) : null;
    const to = filters.lastOrderTo ? formatDay(filters.lastOrderTo) : null;
    chips.push({
      key: "lastRange",
      label: from && to ? `Last order: ${from} to ${to}` : from ? `Last order: from ${from}` : `Last order: until ${to}`,
      clear: { lastFrom: null, lastTo: null },
    });
  }
  if (level === "accounts" && filters.structure) {
    chips.push({
      key: "structure",
      label: filters.structure === "multi" ? "Multi-location accounts" : "Single-store accounts",
      clear: { structure: null },
    });
  }
  if (filters.overdue) chips.push({ key: "overdue", label: "Overdue to reorder", clear: { overdue: null } });
  if (level === "locations" && filters.accountId) {
    const first = page.rows[0] as LocationRow | undefined;
    chips.push({
      key: "account",
      label: `Account: ${first?.accountName ?? "one account"}`,
      clear: { account: null },
    });
  }
  return chips;
}

export function DirectoryList({
  base,
  level,
  page,
  input,
  columns,
}: {
  base: string;
  level: DirectoryLevel;
  page: ListPage<AccountRow | LocationRow>;
  /** The URL params as the user sees them, so every link keeps the other filters. */
  input: SearchInput;
  columns: string[];
}) {
  const { universe, scope, filters } = page;
  const word = levelWord(level);
  const chips = buildChips(page, level);
  const allCount = Object.values(page.statusCounts).reduce((sum, value) => sum + value, 0);
  const activeStatus = filters.status.length === 1 ? filters.status[0] : null;
  const visible = columnsFor(level).filter((column) => columns.includes(column.id));
  const at = (patch: Record<string, string | null>) => directoryHref(base, input, patch);

  return (
    <div className="flex flex-col gap-5">
      <Suspense fallback={null}>
        <DirectoryChrome />
      </Suspense>

      <PageNote>
        {formatCount(universe.accounts)} accounts and {formatCount(universe.locations)} locations have ordered in this
        region. Revenue columns use {scope.periodLabel}.
      </PageNote>

      <Suspense fallback={<div className="h-24" aria-hidden />}>
        <DirectoryPrefsSync level={level} />
        <DirectoryToolbar
          level={level}
          options={{
            industries: page.industryOptions,
            states: page.stateOptions,
            owners: page.ownerOptions,
            through: THROUGH_OPTIONS,
          }}
          chips={chips}
          q={filters.q}
          industry={filters.industry}
          through={filters.through}
          state={filters.state}
          owner={filters.owner}
          lastFrom={filters.lastOrderFrom}
          lastTo={filters.lastOrderTo}
          structure={filters.structure}
          overdue={filters.overdue}
        />
      </Suspense>

      <section aria-label={`Status counts, in ${word}`}>
        <div className="mb-2 flex items-center gap-1.5 text-sm text-muted">
          <span>
            Counts below are of {word}, after the filters above.
          </span>
          <InfoTip
            text={level === "accounts" ? DIRECTORY_TIPS.accountStatus : DIRECTORY_TIPS.locationStatus}
            ariaLabel={`How ${level === "accounts" ? "account" : "location"} status is counted`}
          />
        </div>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-3">
          <CountTile
            href={at({ status: null })}
            label={`All ${word}`}
            value={allCount}
            active={activeStatus == null && filters.status.length === 0}
          />
          {DIRECTORY_STATUSES.map((status) => (
            <CountTile
              key={status}
              href={at({ status: activeStatus === status ? null : status })}
              label={`${DIRECTORY_STATUS_LABELS[status]} ${word}`}
              value={page.statusCounts[status]}
              active={activeStatus === status}
            />
          ))}
        </div>
      </section>

      <Panel
        title={level === "accounts" ? "Accounts" : "Locations"}
        csv={page.rows.length ? <ListCsv title={level === "accounts" ? "Accounts" : "Locations"} /> : false}
        titleAside={
          <span className="text-sm text-muted">
            {formatCount(page.total)} {word}
          </span>
        }
        action={
          <div className="flex items-center gap-2 normal-case tracking-normal">
            <Suspense fallback={null}>
              <ColumnsMenu level={level} visible={columns} />
            </Suspense>
          </div>
        }
      >
        {page.rows.length === 0 ? (
          <EmptyRows>
            No {word} match these filters.{" "}
            {chips.length ? (
              <Link
                href={at({
                  q: null,
                  industry: null,
                  status: null,
                  through: null,
                  state: null,
                  owner: null,
                  lastOrder: null,
                  lastFrom: null,
                  lastTo: null,
                  structure: null,
                  account: null,
                  overdue: null,
                })}
                className="btn btn-secondary btn-sm"
              >
                Clear all
              </Link>
            ) : null}
          </EmptyRows>
        ) : (
          <DataTable>
            <thead>
              <tr>
                {visible.map((column) => (
                  <SortHeader
                    key={column.id}
                    column={column}
                    label={columnLabel(column, scope)}
                    tip={headerTip(column.id, level)}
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
                    <Cell key={column.id} column={column} level={level} row={row} />
                  ))}
                </tr>
              ))}
            </tbody>
          </DataTable>
        )}

        <DirectoryPager page={page.page} pageSize={page.pageSize} total={page.total} word={word} href={at} />
      </Panel>
    </div>
  );
}

function headerTip(id: string, level: DirectoryLevel) {
  switch (id) {
    case "status":
      return level === "accounts" ? DIRECTORY_TIPS.accountStatus : DIRECTORY_TIPS.locationStatus;
    case "locations":
      return DIRECTORY_TIPS.locationsOrdering;
    case "penetration":
      return DIRECTORY_TIPS.penetration;
    case "skus":
      return DIRECTORY_TIPS.skusCarried;
    case "change":
      return DIRECTORY_TIPS.vsLastYear;
    case "runRate":
      return level === "accounts" ? DIRECTORY_TIPS.accountRunRate : DIRECTORY_TIPS.locationRunRate;
    case "industry":
      return DIRECTORY_TIPS.industryType;
    default:
      return null;
  }
}

function Cell({
  column,
  level,
  row,
}: {
  column: DirectoryColumn;
  level: DirectoryLevel;
  row: AccountRow | LocationRow;
}) {
  switch (column.id) {
    case "name":
      return (
        <Td>
          <NameLink href={level === "accounts" ? `/accounts/${row.id}` : `/locations/${row.id}`}>{row.name}</NameLink>
          {row.noParentRecord ? (
            <span className="ml-2 align-middle">
              <NoParentBadge />
            </span>
          ) : null}
        </Td>
      );
    case "account": {
      const location = row as LocationRow;
      return (
        <Td>
          {location.hasParentAccount ? (
            <NameLink href={`/accounts/${location.accountId}`}>{location.accountName}</NameLink>
          ) : (
            <span className="text-muted">Stands alone</span>
          )}
        </Td>
      );
    }
    case "industry":
      return <Td muted>{row.industryType ?? NO_INDUSTRY}</Td>;
    case "status":
      return (
        <Td>
          <StatusBadge status={row.status} />
        </Td>
      );
    case "through":
      return (
        <Td>
          <BuysThroughText value={row.buysThrough} />
        </Td>
      );
    case "locations": {
      const account = row as AccountRow;
      return (
        <Td right>
          {formatCount(account.orderingLocations)} / {formatCount(account.totalLocations)}
        </Td>
      );
    }
    case "penetration":
      return <Td right>{formatPct((row as AccountRow).penetrationPct, 0)}</Td>;
    case "state":
      return <Td muted>{(row as LocationRow).state ?? "—"}</Td>;
    case "lastOrder":
      return <Td nowrap>{formatDay(row.lastOrder)}</Td>;
    case "revenue":
      return <Td right>{formatMoney(row.periodRevenue)}</Td>;
    case "runRate":
      return (
        <Td right>
          <RunRateValue monthly={row.runRate?.monthly} tooEarly={row.runRate?.tooEarly} />
        </Td>
      );
    case "change":
      return <Td right>{formatChange(row.changePct)}</Td>;
    case "skus": {
      const detail = podDetail(row);
      const unreported = row.skusCarried === 0 && row.cansUnreported;
      return (
        <Td right>
          <span title={detail ?? undefined} className={unreported ? "text-muted" : undefined}>
            {unreported ? "Flavors not reported" : formatCount(row.skusCarried)}
          </span>
          {detail ? <span className="sr-only">: {detail}</span> : null}
        </Td>
      );
    }
    case "mixPods":
      return <Td right>{formatCount(row.mixPods)}</Td>;
    case "extractPods":
      return <Td right>{formatCount(row.extractPods)}</Td>;
    case "flakesPods":
      return <Td right>{formatCount(row.flakesPods)}</Td>;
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
