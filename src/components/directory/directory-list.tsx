import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { DirectoryChrome } from "@/components/directory/directory-chrome";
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
  PageSizeToggle,
  type FilterChip,
} from "@/components/directory/directory-toolbar";
import { formatChange, formatCount, formatDay, formatMoney, formatPct } from "@/components/directory/format";
import { InfoTip } from "@/components/info-tip";
import { Panel } from "@/components/panel";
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
  type DirectoryScope,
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
  const lastPage = Math.max(1, Math.ceil(page.total / page.pageSize));
  const from = page.total === 0 ? 0 : (page.page - 1) * page.pageSize + 1;
  const to = Math.min(page.total, page.page * page.pageSize);
  const at = (patch: Record<string, string | null>) => directoryHref(base, input, patch);

  return (
    <div className="flex flex-col gap-5">
      <Suspense fallback={<div className="h-[4.75rem]" aria-hidden />}>
        <DirectoryChrome />
      </Suspense>

      <div>
        <p className="font-display text-xl text-heading">
          {formatCount(universe.accounts)} accounts · {formatCount(universe.locations)} locations
        </p>
        <p className="mt-1 text-sm text-muted">
          Every account and location that has ordered, in this region. Revenue columns use {scope.periodLabel}.
        </p>
      </div>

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
          <StatusTile
            href={at({ status: null })}
            label={`All ${word}`}
            value={allCount}
            active={activeStatus == null && filters.status.length === 0}
          />
          {DIRECTORY_STATUSES.map((status) => (
            <StatusTile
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
                })}
                className="font-medium text-heading underline"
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
                    level={level}
                    scope={scope}
                    sort={filters.sort}
                    dir={filters.dir}
                    href={(patch) => at(patch)}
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

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm text-muted">
          <span>
            Showing {formatCount(from)}–{formatCount(to)} of {formatCount(page.total)} {word}
          </span>
          <div className="flex flex-wrap items-center gap-3">
            <Suspense fallback={null}>
              <PageSizeToggle value={page.pageSize} />
            </Suspense>
            <nav aria-label="Pages" className="flex items-center gap-1">
              <PagerLink href={page.page > 1 ? at({ page: String(page.page - 1) }) : null}>Previous</PagerLink>
              {pageWindow(page.page, lastPage).map((entry, index) =>
                entry == null ? (
                  <span key={`gap-${index}`} className="px-1">
                    …
                  </span>
                ) : (
                  <PagerLink
                    key={entry}
                    href={entry === page.page ? null : at({ page: String(entry) })}
                    current={entry === page.page}
                  >
                    {entry}
                  </PagerLink>
                ),
              )}
              <PagerLink href={page.page < lastPage ? at({ page: String(page.page + 1) }) : null}>Next</PagerLink>
            </nav>
          </div>
        </div>
      </Panel>
    </div>
  );
}

function StatusTile({
  href,
  label,
  value,
  active,
}: {
  href: string;
  label: string;
  value: number;
  active: boolean;
}) {
  return (
    <Link href={href} scroll={false} aria-current={active ? "true" : undefined} className={`tile ${active ? "tile-active" : ""}`}>
      <span className="tile-label block">{label}</span>
      <span className="tile-value mt-1.5 block">{formatCount(value)}</span>
    </Link>
  );
}

function PagerLink({
  href,
  current,
  children,
}: {
  href: string | null;
  current?: boolean;
  children: ReactNode;
}) {
  const base = "inline-flex h-8 min-w-8 items-center justify-center rounded-full px-2.5 text-sm";
  if (current) {
    return (
      <span aria-current="page" className={`${base} bg-heading font-semibold text-canvas`}>
        {children}
      </span>
    );
  }
  if (!href) return <span className={`${base} opacity-40`}>{children}</span>;
  return (
    <Link href={href} scroll={false} className={`${base} text-heading hover:bg-sand`}>
      {children}
    </Link>
  );
}

/** Page numbers with the first, last, and a window around the current page. */
export function pageWindow(current: number, last: number): (number | null)[] {
  const wanted = new Set<number>([1, last, current - 1, current, current + 1]);
  const pages = [...wanted].filter((value) => value >= 1 && value <= last).sort((a, b) => a - b);
  const out: (number | null)[] = [];
  pages.forEach((value, index) => {
    if (index > 0 && value - pages[index - 1] > 1) out.push(null);
    out.push(value);
  });
  return out;
}

function SortHeader({
  column,
  level,
  scope,
  sort,
  dir,
  href,
}: {
  column: DirectoryColumn;
  level: DirectoryLevel;
  scope: Pick<DirectoryScope, "range">;
  sort: string;
  dir: "asc" | "desc";
  href: (patch: Record<string, string | null>) => string;
}) {
  const label = columnLabel(column, scope);
  const tip = headerTip(column.id, level);
  const content = (
    <span className={`inline-flex items-center gap-1.5 ${column.right ? "justify-end" : ""}`}>
      {label}
      {column.sort && sort === column.sort ? (
        <span aria-hidden className="text-heading">
          {dir === "asc" ? "↑" : "↓"}
        </span>
      ) : null}
      {tip ? <InfoTip text={tip} ariaLabel={`How ${label} is counted`} placement={column.right ? "below-end" : "below"} /> : null}
    </span>
  );
  const ariaSort =
    column.sort && sort === column.sort ? (dir === "asc" ? "ascending" : "descending") : column.sort ? "none" : undefined;
  if (!column.sort) {
    return (
      <th className={column.right ? "text-right" : ""} scope="col">
        {content}
      </th>
    );
  }
  const natural = column.sort === "name" ? "asc" : "desc";
  const nextDir = sort === column.sort ? (dir === "asc" ? "desc" : "asc") : natural;
  return (
    <th className={column.right ? "text-right" : ""} scope="col" aria-sort={ariaSort}>
      <Link
        href={href({ sort: column.sort, dir: nextDir })}
        scroll={false}
        className="hover:text-heading"
        title={`Sort by ${label}`}
      >
        {content}
      </Link>
    </th>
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
    case "industry":
      return DIRECTORY_TIPS.industryType;
    default:
      return null;
  }
}

function HubSpotLink({ url }: { url: string | null }) {
  if (!url) return <span className="text-muted" title="No HubSpot record">—</span>;
  return (
    <a href={url} target="_blank" rel="noreferrer" className="whitespace-nowrap text-sm font-medium text-heading underline">
      Open in HubSpot
    </a>
  );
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
      return <Td>{formatDay(row.lastOrder)}</Td>;
    case "revenue":
      return <Td right>{formatMoney(row.periodRevenue)}</Td>;
    case "change":
      return <Td right>{formatChange(row.changePct)}</Td>;
    case "skus":
      return <Td right>{formatCount(row.skusCarried)}</Td>;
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
