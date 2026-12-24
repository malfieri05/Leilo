import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { DirectoryChrome } from "@/components/directory/directory-chrome";
import { DirectoryPager } from "@/components/directory/directory-table";
import { DataTable, EmptyRows, NameLink, StatusBadge, Td, Th, Tile, TileGrid } from "@/components/directory/directory-ui";
import { formatChange, formatCount, formatDay, formatMoney } from "@/components/directory/format";
import { Panel } from "@/components/panel";
import { ListCsv } from "@/components/table-csv";
import { RepPicker } from "@/components/reps/rep-picker";
import { REP_ACTIVITY_DAYS, REP_NO_CONTACT_DAYS } from "@/config/sales-reps";
import { accountHref, directoryHref, locationHref } from "@/lib/directory/links";
import type { SearchInput } from "@/lib/directory/params";
import { POD_KINDS, POD_KIND_LABELS } from "@/lib/pods/events";
import { NO_OWNER, gapText, timesText, type ReorderRow } from "@/lib/reorder/model";
import type { RepViewer } from "@/lib/reps/model";
import {
  changePct,
  daysBetween,
  type RepAccount,
  type RepListKey,
  type RepLists,
  type RepLocation,
  type RepNumbers,
} from "@/lib/reps/model";
import { REP_TIPS } from "@/lib/reps/tips";
import { NC_TIPS } from "@/lib/new-customers/tips";
import { GAP_TIPS } from "@/lib/pod-gaps/tips";
import type { RegionKey } from "@/lib/sources/sales-overview-model";

const BASE = "/my-accounts";
/** Rows shown per list until one is opened. */
const PREVIEW_ROWS = 10;

type Props = {
  viewer: RepViewer;
  /** Whose book this is, or null for every rep. */
  rep: string | null;
  reps: string[];
  numbers: RepNumbers;
  /** From the New Customers page, for the default window; null when it could not be read. */
  newCustomers: { newCustomers: number; newChannel: number; days: number } | null;
  /** Active locations in the book with a POD gap, or null when POD Gaps cannot be read. */
  gapCount: number | null;
  table: { rows: RepNumbers[]; total: RepNumbers } | null;
  lists: RepLists;
  /** The one list shown in full, or null for all four in short. */
  open: RepListKey | null;
  page: number;
  pageSize: number;
  input: SearchInput;
  region: RegionKey;
  periodLabel: string;
  today: string;
  asOf: string;
};

export function MyAccounts(props: Props) {
  const { viewer, rep, numbers, table, lists, input, region, periodLabel, today, asOf } = props;
  const at = (patch: Record<string, string | null>) => directoryHref(BASE, input, patch);
  const regionParam = region === "nationwide" ? null : region;
  const query = (path: string, params: Record<string, string | null>) => {
    const search = new URLSearchParams(Object.entries(params).filter((entry): entry is [string, string] => Boolean(entry[1])));
    return `${path}?${search}`;
  };
  // The Accounts page has no "Unassigned" owner filter, so those tiles stay plain.
  const owner = rep && rep !== NO_OWNER ? rep : null;
  const canLink = rep !== NO_OWNER;
  const ownerColumn = rep ? [] : ["owner"];
  // The Overdue tile counts past customers too, so the link shows them.
  const radarHref = query("/reorder-radar", { owner: rep, region: regionParam, age: "all" });
  const newCustomersHref = query("/new-customers", { owner: rep, region: regionParam });
  const gapsHref = query("/pod-gaps", { owner: rep, region: regionParam });
  const listHref = (level: string | null, status: string | null = null) =>
    canLink ? directoryHref("/accounts", scopeOnly(input), { level, owner, status }) : null;
  const notPast = lists.noContact.filter((row) => row.status !== "past").length;

  return (
    <div className="flex flex-col gap-5">
      <Suspense fallback={null}>
        <DirectoryChrome extra={viewer.admin ? <RepPicker value={rep} reps={props.reps} /> : null} />
      </Suspense>

      <ViewerNote viewer={viewer} />

      <section aria-label={rep ?? "All reps"}>
        <h2 className="mb-3 text-xl font-semibold text-heading">{rep ?? "All reps"}</h2>
        <TileGrid>
          <Tile
            label={`${periodLabel} revenue`}
            info={REP_TIPS.revenue}
            value={formatMoney(numbers.revenue)}
            detail={
              numbers.prior > 0
                ? `${formatChange(changePct(numbers.revenue, numbers.prior))} vs last year (${formatMoney(numbers.prior)})`
                : "No revenue last year to compare"
            }
          />
          <Tile href={listHref(null)} label="Accounts owned" info={REP_TIPS.accounts} value={formatCount(numbers.accounts)} />
          <Tile href={listHref("locations")} label="Locations owned" info={REP_TIPS.locations} value={formatCount(numbers.locations)} />
          <Tile
            href={at({ list: "new", page: null })}
            label="New locations"
            info={REP_TIPS.newLocations}
            value={formatCount(numbers.newLocations)}
            detail={`First order in ${periodLabel}`}
          />
          {props.newCustomers ? (
            <>
              <Tile
                href={newCustomersHref}
                label={`New customers (${props.newCustomers.days} days)`}
                info={NC_TIPS.myAccounts}
                value={formatCount(props.newCustomers.newCustomers)}
                detail="Locations, first order in any channel"
              />
              <Tile
                href={newCustomersHref}
                label={`New to a channel (${props.newCustomers.days} days)`}
                info={NC_TIPS.myAccounts}
                value={formatCount(props.newCustomers.newChannel)}
                detail="Existing locations, first order in a new channel"
              />
            </>
          ) : null}
          <Tile
            href={radarHref}
            label="Overdue locations"
            info={REP_TIPS.overdue}
            value={formatCount(numbers.overdue)}
            detail="Late for their usual reorder"
          />
          {props.gapCount != null ? (
            <Tile
              href={gapsHref}
              label="Gaps in your book"
              info={GAP_TIPS.rep}
              value={formatCount(props.gapCount)}
              detail="Locations with a POD gap"
            />
          ) : null}
          <Tile
            label="Activities logged"
            info={REP_TIPS.activities}
            value={formatCount(numbers.activities)}
            detail={`Last ${REP_ACTIVITY_DAYS} days`}
          />
          <Tile
            href={at({ list: "contact", page: null })}
            label={`Accounts with no contact in ${REP_NO_CONTACT_DAYS}+ days`}
            info={REP_TIPS.noContact}
            value={formatCount(numbers.noContact)}
            detail={`${formatCount(notPast)} are not past customers`}
          />
        </TileGrid>
        <div className="mt-3">
          <TileGrid>
            {POD_KINDS.map((kind) => {
              const { gained, lost } = numbers.pods[kind];
              return (
                <Tile
                  key={kind}
                  label={`${POD_KIND_LABELS[kind]} PODs`}
                  info={REP_TIPS.pods}
                  value={
                    <span className="whitespace-nowrap">
                      +{formatCount(gained)} <span className="text-muted">/</span> −{formatCount(lost)}
                    </span>
                  }
                  detail={`Gained / lost in ${periodLabel}, net ${gained - lost > 0 ? "+" : gained < lost ? "−" : ""}${formatCount(Math.abs(gained - lost))}`}
                />
              );
            })}
          </TileGrid>
        </div>
      </section>

      {table ? <RepTable {...table} admin={viewer.admin} href={at} periodLabel={periodLabel} /> : null}

      <ListPanel {...props} id="overdue" title="Overdue reorders" word="locations" tip={REP_TIPS.overdue} total={lists.overdue.length} href={at}
        more={<Link href={radarHref} className="btn btn-secondary btn-sm">Open in Reorder Radar</Link>}
        empty="No locations are overdue to reorder."
        columns={["name", "account", "state", ...ownerColumn, "channel", "gap", "since", "times", "lastOrder", "average"]}
      >
        {(from, to) => <OverdueList rows={lists.overdue.slice(from, to)} showOwner={!rep} />}
      </ListPanel>
      <ListPanel {...props} id="risk" title="At-risk locations" word="locations" tip={REP_TIPS.atRisk} total={lists.atRisk.length} href={at}
        empty="No locations are at risk."
        columns={["name", "account", "state", ...ownerColumn, "firstOrder", "lastOrder", "days", "revenue"]}
      >
        {(from, to) => <LocationList rows={lists.atRisk.slice(from, to)} showOwner={!rep} periodLabel={periodLabel} asOf={asOf} />}
      </ListPanel>
      <ListPanel {...props} id="new" title="Newest locations" word="locations" tip={REP_TIPS.newest} total={lists.newest.length} href={at}
        empty="No locations with a paid order yet."
        columns={["name", "account", "state", ...ownerColumn, "status", "firstOrder", "lastOrder", "revenue"]}
      >
        {(from, to) => <LocationList rows={lists.newest.slice(from, to)} showOwner={!rep} periodLabel={periodLabel} asOf={asOf} newest />}
      </ListPanel>
      <ListPanel {...props} id="contact" title="Accounts with no recent contact" word="accounts" tip={REP_TIPS.noContact} total={lists.noContact.length} href={at}
        empty={`Every account has a contact logged in the last ${REP_NO_CONTACT_DAYS} days.`}
        columns={["name", ...ownerColumn, "status", "locations", "lastContact", "days", "lastOrder", "revenue"]}
      >
        {(from, to) => <ContactList rows={lists.noContact.slice(from, to)} showOwner={!rep} periodLabel={periodLabel} today={today} />}
      </ListPanel>
    </div>
  );
}

/** Region and period only, for links to other pages. */
function scopeOnly(input: SearchInput): SearchInput {
  return Object.fromEntries(Object.entries(input).filter(([key]) => ["region", "range", "from", "to", "year"].includes(key)));
}

function ViewerNote({ viewer }: { viewer: RepViewer }) {
  if (!viewer.reason) return null;
  return (
    <p className="rounded-[14px] border border-line bg-card px-4 py-3 text-sm text-ink" role="status">
      {viewer.reason === "no-owner"
        ? viewer.admin
          ? "You have no HubSpot owner, so you have no accounts of your own here. Pick any rep at the top."
          : "Your sign-in email does not match a HubSpot owner, so you have no accounts of your own here. This is every rep's book."
        : "The HubSpot owner list could not be read just now, so this shows every rep. Refresh to try again."}
    </p>
  );
}

function Moves({ gained, lost }: { gained: number; lost: number }) {
  if (!gained && !lost) return <span className="text-muted">0</span>;
  return (
    <span className="whitespace-nowrap">
      +{formatCount(gained)} / −{formatCount(lost)}
    </span>
  );
}

function RepTable({
  rows,
  total,
  admin,
  href,
  periodLabel,
}: {
  rows: RepNumbers[];
  total: RepNumbers;
  admin: boolean;
  href: (patch: Record<string, string | null>) => string;
  periodLabel: string;
}) {
  const cells = (row: RepNumbers) => (
    <>
      <Td right>{formatMoney(row.revenue)}</Td>
      <Td right>{formatChange(changePct(row.revenue, row.prior))}</Td>
      <Td right>{formatCount(row.accounts)}</Td>
      <Td right>{formatCount(row.locations)}</Td>
      <Td right>{formatCount(row.newLocations)}</Td>
      {POD_KINDS.map((kind) => (
        <Td key={kind} right>
          <Moves {...row.pods[kind]} />
        </Td>
      ))}
      <Td right>{formatCount(row.overdue)}</Td>
      <Td right>{formatCount(row.activities)}</Td>
      <Td right>{formatCount(row.noContact)}</Td>
    </>
  );
  return (
    <Panel
      title="All reps"
      infoTip="One row for everyone who owns a location or account that has ordered, or logged an activity in the last 30 days. Unassigned is records with no HubSpot owner. The rows add up to the total."
    >
      <DataTable>
        <thead>
          <tr>
            <Th>Rep</Th>
            <Th right info={REP_TIPS.revenue}>{periodLabel} revenue</Th>
            <Th right>vs last year</Th>
            <Th right info={REP_TIPS.accounts}>Accounts</Th>
            <Th right info={REP_TIPS.locations}>Locations</Th>
            <Th right info={REP_TIPS.newLocations}>New locations</Th>
            {POD_KINDS.map((kind) => (
              <Th key={kind} right info={kind === "can" ? REP_TIPS.pods : undefined}>{POD_KIND_LABELS[kind]} PODs +/−</Th>
            ))}
            <Th right info={REP_TIPS.overdue}>Overdue locations</Th>
            <Th right info={REP_TIPS.activities}>Activities, {REP_ACTIVITY_DAYS} days</Th>
            <Th right info={REP_TIPS.noContact}>Accounts, no contact {REP_NO_CONTACT_DAYS}+ days</Th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.owner}>
              <Td>{admin ? <NameLink href={href({ rep: row.owner, list: null, page: null })}>{row.owner}</NameLink> : row.owner}</Td>
              {cells(row)}
            </tr>
          ))}
          <tr className="font-semibold text-heading">
            <Td>Total</Td>
            {cells(total)}
          </tr>
        </tbody>
      </DataTable>
    </Panel>
  );
}

function ListPanel({
  id,
  title,
  word,
  tip,
  total,
  open,
  page,
  pageSize,
  href,
  more,
  empty,
  columns,
  children,
}: Pick<Props, "open" | "page" | "pageSize"> & {
  id: RepListKey;
  title: string;
  word: string;
  tip: string;
  total: number;
  href: (patch: Record<string, string | null>) => string;
  more?: ReactNode;
  empty: string;
  /** Export columns that match the ones showing. */
  columns: string[];
  children: (from: number, to: number) => ReactNode;
}) {
  if (open && open !== id) return null;
  const current = Math.min(page, Math.max(1, Math.ceil(total / pageSize)));
  const from = open ? (current - 1) * pageSize : 0;
  return (
    <Panel
      title={title}
      csv={total ? <ListCsv title={title} sheet={title} columns={columns} /> : false}
      infoTip={tip}
      titleAside={<span className="text-sm text-muted">{formatCount(total)} {word}</span>}
    >
      {total === 0 ? <EmptyRows>{empty}</EmptyRows> : children(from, open ? from + pageSize : PREVIEW_ROWS)}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {open ? (
          <Link href={href({ list: null, page: null })} scroll={false} className="btn btn-secondary btn-sm">Back to every list</Link>
        ) : total > PREVIEW_ROWS ? (
          <Link href={href({ list: id, page: null })} className="btn btn-secondary btn-sm">Show all {formatCount(total)}</Link>
        ) : null}
        {more}
      </div>
      {open ? <DirectoryPager page={current} pageSize={pageSize} total={total} word={word} href={href} /> : null}
    </Panel>
  );
}

function Owner({ name }: { name: string | null }) {
  return <Td>{name ?? <span className="text-muted">{NO_OWNER}</span>}</Td>;
}

function AccountCell({ row }: { row: { hasParent: boolean; accountId: string; accountName: string } }) {
  return (
    <Td>
      {row.hasParent ? <NameLink href={accountHref(row.accountId)}>{row.accountName}</NameLink> : <span className="text-muted">Stands alone</span>}
    </Td>
  );
}

function OverdueList({ rows, showOwner }: { rows: ReorderRow[]; showOwner: boolean }) {
  return (
    <DataTable>
      <thead>
        <tr>
          <Th>Location</Th>
          <Th>Account</Th>
          <Th>State</Th>
          {showOwner ? <Th>Owner</Th> : null}
          <Th>Channel</Th>
          <Th right>Typical gap</Th>
          <Th right>Days since last order</Th>
          <Th right>How overdue</Th>
          <Th>Last order</Th>
          <Th right>Average order</Th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.id}>
            <Td><NameLink href={locationHref(row.id)}>{row.name}</NameLink></Td>
            <AccountCell row={row} />
            <Td muted>{row.state ?? "—"}</Td>
            {showOwner ? <Owner name={row.owner} /> : null}
            <Td>{row.channel}</Td>
            <Td right nowrap>{gapText(row.gapDays)}</Td>
            <Td right>{formatCount(row.daysSince)}</Td>
            <Td right>{timesText(row.times)}</Td>
            <Td nowrap>{formatDay(row.lastOrder)}</Td>
            <Td right>{formatMoney(row.averageOrder)}</Td>
          </tr>
        ))}
      </tbody>
    </DataTable>
  );
}

function LocationList({
  rows,
  showOwner,
  periodLabel,
  asOf,
  newest,
}: {
  rows: RepLocation[];
  showOwner: boolean;
  periodLabel: string;
  asOf: string;
  newest?: boolean;
}) {
  return (
    <DataTable>
      <thead>
        <tr>
          <Th>Location</Th>
          <Th>Account</Th>
          <Th>State</Th>
          {showOwner ? <Th>Owner</Th> : null}
          {newest ? <Th>Status</Th> : null}
          <Th>First order</Th>
          <Th>Last order</Th>
          {newest ? null : <Th right>Days since last order</Th>}
          <Th right>{periodLabel} revenue</Th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.id}>
            <Td><NameLink href={locationHref(row.id)}>{row.name}</NameLink></Td>
            <AccountCell row={row} />
            <Td muted>{row.state ?? "—"}</Td>
            {showOwner ? <Owner name={row.owner} /> : null}
            {newest ? <Td><StatusBadge status={row.status} /></Td> : null}
            <Td nowrap>{formatDay(row.firstOrder)}</Td>
            <Td nowrap>{formatDay(row.lastOrder)}</Td>
            {newest ? null : <Td right>{row.lastOrder ? formatCount(daysBetween(row.lastOrder, asOf)) : "—"}</Td>}
            <Td right>{formatMoney(row.revenue)}</Td>
          </tr>
        ))}
      </tbody>
    </DataTable>
  );
}

function ContactList({
  rows,
  showOwner,
  periodLabel,
  today,
}: {
  rows: RepAccount[];
  showOwner: boolean;
  periodLabel: string;
  today: string;
}) {
  return (
    <DataTable>
      <thead>
        <tr>
          <Th>Account</Th>
          {showOwner ? <Th>Owner</Th> : null}
          <Th>Status</Th>
          <Th right>Locations</Th>
          <Th>Last contact</Th>
          <Th right>Days since contact</Th>
          <Th>Last order</Th>
          <Th right>{periodLabel} revenue</Th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.id}>
            <Td><NameLink href={accountHref(row.id)}>{row.name}</NameLink></Td>
            {showOwner ? <Owner name={row.owner} /> : null}
            <Td><StatusBadge status={row.status} /></Td>
            <Td right>{formatCount(row.locations)}</Td>
            <Td nowrap>{row.lastContact ? formatDay(row.lastContact) : <span className="text-muted">None in 12 months</span>}</Td>
            <Td right>{row.lastContact ? formatCount(daysBetween(row.lastContact, today)) : "—"}</Td>
            <Td nowrap>{formatDay(row.lastOrder)}</Td>
            <Td right>{formatMoney(row.revenue)}</Td>
          </tr>
        ))}
      </tbody>
    </DataTable>
  );
}
