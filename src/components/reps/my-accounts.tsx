import Link from "next/link";
import { RunRateValue } from "@/components/run-rate";
import { Suspense, type ReactNode } from "react";
import { DirectoryChrome } from "@/components/directory/directory-chrome";
import { DirectoryPager, SortHeader } from "@/components/directory/directory-table";
import { BuysThroughText, DataTable, EmptyRows, NameLink, StatusBadge, Td, Th, Tile } from "@/components/directory/directory-ui";
import { buysThroughLabel, formatChange, formatCount, formatDay, formatMoney } from "@/components/directory/format";
import { Panel } from "@/components/panel";
import { PodMovesTile } from "@/components/pod-moves-tile";
import { ListCsv } from "@/components/table-csv";
import { HideButton, RestoreButton } from "@/components/reps/hide-buttons";
import { RepPicker } from "@/components/reps/rep-picker";
import { TopList } from "@/components/reps/top-list";
import { REP_ACTIVITY_DAYS, REP_NO_CONTACT_DAYS } from "@/config/sales-reps";
import { accountHref, directoryHref, locationHref } from "@/lib/directory/links";
import type { SearchInput } from "@/lib/directory/params";
import { POD_KINDS, POD_KIND_LABELS } from "@/lib/pods/events";
import { NO_OWNER, gapText, timesText } from "@/lib/reorder/model";
import { HIDE_KIND_LABELS, hiddenCountLabel, type HiddenRow, type HideKind } from "@/lib/reps/hidden";
import type { RepViewer } from "@/lib/reps/model";
import {
  TOP_ROWS_MAX,
  changePct,
  daysBetween,
  type ListSort,
  type OverdueRow,
  type RepAccount,
  type RepListKey,
  type RepLists,
  type RepLocation,
  type RepNumbers,
  type SortableList,
  type TopListKey,
  type TopRow,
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
  sorts: Record<SortableList, ListSort>;
  /** What the signed-in person hid, or null when it could not be read. */
  hidden: HiddenRow[] | null;
  /** Hidden records each list and tile leaves out. */
  left: Record<"overdue" | "risk" | "new" | "contact" | "newLocations" | "newCustomers" | "newChannel" | "gaps" | "topLocations" | "topAccounts", number>;
  top: Record<TopListKey, TopRow[]>;
  topOpen: TopListKey;
  /** The one list shown in full, or null for every list in short. */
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
  const { viewer, rep, numbers, table, lists, sorts, hidden, left, input, region, periodLabel, today, asOf } = props;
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
  const sortHref = (list: SortableList) => (patch: Record<string, string | null>) =>
    at({ [`${list}Sort`]: patch.sort, [`${list}Dir`]: patch.dir });

  return (
    <div className="flex flex-col gap-5">
      <Suspense fallback={null}>
        <DirectoryChrome extra={viewer.admin ? <RepPicker value={rep} reps={props.reps} /> : null} />
      </Suspense>

      <ViewerNote viewer={viewer} />
      {hidden ? null : (
        <p className="rounded-[14px] border border-line bg-card px-4 py-3 text-sm text-ink" role="status">
          Your hidden list could not be read just now, so hidden locations and accounts are showing. Refresh to try again.
        </p>
      )}

      <section aria-label={rep ?? "All reps"} className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xl font-semibold text-heading">{rep ?? "All reps"}</h2>
          {hidden?.length && props.open !== "hidden" ? (
            <Link href={at({ list: "hidden", page: null })} className="btn btn-secondary btn-sm">
              Hidden: {hiddenCountLabel(hidden, formatCount)}
            </Link>
          ) : null}
        </div>
        {props.open ? null : (
          <TopList
            key={rep ?? ""}
            rows={{ locations: props.top.locations.slice(0, TOP_ROWS_MAX), accounts: props.top.accounts.slice(0, TOP_ROWS_MAX) }}
            totals={{ locations: props.top.locations.length, accounts: props.top.accounts.length }}
            hidden={{ locations: left.topLocations, accounts: left.topAccounts }}
            start={props.topOpen}
            revenue={numbers.revenue}
            whose={rep ? "rep's" : "all"}
            periodLabel={periodLabel}
          />
        )}
        {/* Nine tiles. Revenue takes two places at two and five columns, so every row is full. */}
        <div className="tile-grid grid grid-cols-2 gap-x-3 md:grid-cols-3 xl:grid-cols-5 [&>.tile:first-child]:col-span-2 md:[&>.tile:first-child]:col-span-1 xl:[&>.tile:first-child]:col-span-2">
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
            detail={withHidden(`First order in ${periodLabel}`, left.newLocations)}
          />
          {props.newCustomers ? (
            <>
              <Tile
                href={newCustomersHref}
                label={`New customers (${props.newCustomers.days} days)`}
                info={NC_TIPS.myAccounts}
                value={formatCount(props.newCustomers.newCustomers)}
                detail={withHidden("Locations, first order in any channel", left.newCustomers)}
              />
              <Tile
                href={newCustomersHref}
                label={`New to a channel (${props.newCustomers.days} days)`}
                info={NC_TIPS.myAccounts}
                value={formatCount(props.newCustomers.newChannel)}
                detail={withHidden("Existing locations, first order in a new channel", left.newChannel)}
              />
            </>
          ) : null}
          <Tile
            href={radarHref}
            label="Overdue locations"
            info={REP_TIPS.overdue}
            value={formatCount(numbers.overdue)}
            detail={withHidden("Late for their usual reorder", left.overdue)}
          />
          {props.gapCount != null ? (
            <Tile
              href={gapsHref}
              label="Gaps in your book"
              info={GAP_TIPS.rep}
              value={formatCount(props.gapCount)}
              detail={withHidden("Locations with a POD gap", left.gaps)}
            />
          ) : null}
          <Tile
            label="Activities logged"
            info={REP_TIPS.activities}
            value={formatCount(numbers.activities)}
            detail={`Last ${REP_ACTIVITY_DAYS} days`}
          />
        </div>
        <div className="tile-grid grid grid-cols-2 gap-x-3 xl:grid-cols-4">
          {POD_KINDS.map((kind) => (
            <PodMovesTile key={kind} label={`${POD_KIND_LABELS[kind]} PODs`} info={REP_TIPS.pods} periodLabel={periodLabel} {...numbers.pods[kind]} />
          ))}
        </div>
      </section>

      {table ? <RepTable {...table} admin={viewer.admin} href={at} periodLabel={periodLabel} /> : null}

      <ListPanel {...props} id="overdue" title="Overdue reorders" word="locations" hiddenCount={left.overdue} tip={REP_TIPS.overdue} total={lists.overdue.length} href={at}
        more={<Link href={radarHref} className="btn btn-secondary btn-sm">Open in Reorder Radar</Link>}
        empty="No locations are overdue to reorder."
        columns={["name", "account", "state", ...ownerColumn, "channel", "partner", "gap", "since", "times", "lastOrder", "average", "atRisk", "lifetime"]}
      >
        {(from, to) => <OverdueList rows={lists.overdue.slice(from, to)} showOwner={!rep} sort={sorts.overdue} href={sortHref("overdue")} />}
      </ListPanel>
      <ListPanel {...props} id="risk" title="At-risk locations" word="locations" hiddenCount={left.risk} tip={REP_TIPS.atRisk} total={lists.atRisk.length} href={at}
        empty="No locations are at risk."
        columns={["name", "account", "state", ...ownerColumn, "channel", "firstOrder", "lastOrder", "days", "revenue", "runRate", "lifetime"]}
      >
        {(from, to) => <LocationList rows={lists.atRisk.slice(from, to)} showOwner={!rep} periodLabel={periodLabel} asOf={asOf} risk={{ sort: sorts.risk, href: sortHref("risk") }} />}
      </ListPanel>
      <ListPanel {...props} id="new" title="Newest locations" word="locations" hiddenCount={left.new} tip={REP_TIPS.newest} total={lists.newest.length} href={at}
        empty="No locations with a paid order yet."
        columns={["name", "account", "state", ...ownerColumn, "status", "channel", "firstOrder", "lastOrder", "revenue", "runRate"]}
      >
        {(from, to) => <LocationList rows={lists.newest.slice(from, to)} showOwner={!rep} periodLabel={periodLabel} asOf={asOf} />}
      </ListPanel>
      <ListPanel {...props} id="contact" title="Accounts with no recent contact" word="accounts" hiddenCount={left.contact} tip={REP_TIPS.noContact} total={lists.noContact.length} href={at}
        empty={`Every account has a contact logged in the last ${REP_NO_CONTACT_DAYS} days.`}
        columns={["name", ...ownerColumn, "status", "channel", "locations", "lastContact", "days", "lastOrder", "revenue", "runRate"]}
      >
        {(from, to) => <ContactList rows={lists.noContact.slice(from, to)} showOwner={!rep} periodLabel={periodLabel} today={today} />}
      </ListPanel>
      {props.open === "hidden" ? (
        <ListPanel {...props} id="hidden" title="Hidden from my lists" word="hidden" countLabel={`${hiddenCountLabel(hidden ?? [], formatCount)} hidden`} tip={REP_TIPS.hidden} total={hidden?.length ?? 0} href={at}
          empty={hidden ? "You have not hidden anything. Use Remove on a row in any list." : "Your hidden list could not be read."}
          columns={["name", "kind", "state", "owner", "channel", "reason", "hiddenOn"]}
        >
          {(from, to) => <HiddenList rows={(hidden ?? []).slice(from, to)} />}
        </ListPanel>
      ) : null}
    </div>
  );
}

/** A tile's note with how many hidden records the number leaves out. */
function withHidden(note: string, count: number) {
  return count ? `${note} (${formatCount(count)} hidden)` : note;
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
      infoTip="One row for everyone who owns a location or account that has ordered, or logged an activity in the last 30 days. Unassigned is records with no HubSpot owner. The rows add up to the total. Locations and accounts you hid still count here."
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
  countLabel,
  hiddenCount = 0,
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
  /** Replaces "{total} {word}" when the rows are of more than one kind. */
  countLabel?: string;
  /** Rows left out because the person hid them. */
  hiddenCount?: number;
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
      titleAside={<span className="text-sm text-muted">{withHidden(countLabel ?? `${formatCount(total)} ${word}`, hiddenCount)}</span>}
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

function RemoveCell({ kind, row }: { kind: HideKind; row: { id: string; name: string } }) {
  return (
    <td className="text-right">
      <HideButton kind={kind} id={row.id} name={row.name} />
    </td>
  );
}

const REMOVE_HEADER = (
  <th scope="col">
    <span className="relative block"><span className="sr-only">Remove from my list</span></span>
  </th>
);

function HiddenList({ rows }: { rows: HiddenRow[] }) {
  return (
    <DataTable>
      <thead>
        <tr>
          <Th>Name</Th>
          <Th>Hidden as</Th>
          <Th>State</Th>
          <Th>Owner</Th>
          <Th info={REP_TIPS.channel}>Channel</Th>
          <Th>Reason</Th>
          <Th>Hidden on</Th>
          <th scope="col">
            <span className="relative block"><span className="sr-only">Restore</span></span>
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={`${row.kind}:${row.id}`}>
            <Td><NameLink href={row.kind === "account" ? accountHref(row.id) : locationHref(row.id)}>{row.name}</NameLink></Td>
            <Td>{HIDE_KIND_LABELS[row.kind]}</Td>
            <Td muted>{row.state ?? "—"}</Td>
            <Owner name={row.owner} />
            <Td>{row.buys ? <BuysThroughText value={row.buys} /> : <span className="text-muted">—</span>}</Td>
            <td className="[overflow-wrap:anywhere]">{row.reason ?? <span className="text-muted">None given</span>}</td>
            <Td nowrap>{formatDay(row.hiddenOn)}</Td>
            <td className="text-right">
              <RestoreButton kind={row.kind} id={row.id} name={row.name} />
            </td>
          </tr>
        ))}
      </tbody>
    </DataTable>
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

type SortProps = { sort: ListSort; href: (patch: Record<string, string | null>) => string };

function SortTh({ id, label, tip = null, sort, href }: SortProps & { id: string; label: string; tip?: string | null }) {
  return <SortHeader column={{ id, label, sort: id, right: true }} label={label} tip={tip} sort={sort.sort} dir={sort.dir} href={href} />;
}

function OverdueList({ rows, showOwner, ...sort }: SortProps & { rows: OverdueRow[]; showOwner: boolean }) {
  return (
    <DataTable>
      <thead>
        <tr>
          <Th>Location</Th>
          <Th>Account</Th>
          <Th>State</Th>
          {showOwner ? <Th>Owner</Th> : null}
          <Th info={REP_TIPS.overdueChannel}>Channel</Th>
          <Th right>Typical gap</Th>
          <Th right>Days since last order</Th>
          <SortTh id="times" label="How overdue" {...sort} />
          <Th>Last order</Th>
          <Th right>Average order</Th>
          <SortTh id="atRisk" label="Revenue at risk" tip={REP_TIPS.runRate} {...sort} />
          <SortTh id="lifetime" label="Lifetime revenue" tip={REP_TIPS.lifetime} {...sort} />
          {REMOVE_HEADER}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.id}>
            <Td><NameLink href={locationHref(row.id)}>{row.name}</NameLink></Td>
            <AccountCell row={row} />
            <Td muted>{row.state ?? "—"}</Td>
            {showOwner ? <Owner name={row.owner} /> : null}
            <Td>{buysThroughLabel({ channels: [row.channel], dsdPartners: row.partner ? [row.partner] : [] })}</Td>
            <Td right nowrap>{gapText(row.gapDays)}</Td>
            <Td right>{formatCount(row.daysSince)}</Td>
            <Td right>{timesText(row.times)}</Td>
            <Td nowrap>{formatDay(row.lastOrder)}</Td>
            <Td right>{formatMoney(row.averageOrder)}</Td>
            <Td right><RunRateValue monthly={row.revenueAtRisk} tooEarly={row.runRateTooEarly} /></Td>
            <Td right>{row.lifetime == null ? "—" : formatMoney(row.lifetime)}</Td>
            <RemoveCell kind="location" row={row} />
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
  risk,
}: {
  rows: RepLocation[];
  showOwner: boolean;
  periodLabel: string;
  asOf: string;
  /** Sorting for the at-risk list. The newest list leaves it out and shows the status instead. */
  risk?: SortProps;
}) {
  return (
    <DataTable>
      <thead>
        <tr>
          <Th>Location</Th>
          <Th>Account</Th>
          <Th>State</Th>
          {showOwner ? <Th>Owner</Th> : null}
          {risk ? null : <Th>Status</Th>}
          <Th info={REP_TIPS.channel}>Channel</Th>
          <Th>First order</Th>
          <Th>Last order</Th>
          {risk ? (
            <>
              <Th right>Days since last order</Th>
              <SortTh id="revenue" label={`${periodLabel} revenue`} {...risk} />
              <SortTh id="runRate" label="Avg monthly revenue" tip={REP_TIPS.runRate} {...risk} />
              <SortTh id="lifetime" label="Lifetime revenue" tip={REP_TIPS.lifetime} {...risk} />
            </>
          ) : (
            <>
              <Th right>{periodLabel} revenue</Th>
              <Th right info={REP_TIPS.runRate}>Avg monthly revenue</Th>
            </>
          )}
          {REMOVE_HEADER}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.id}>
            <Td><NameLink href={locationHref(row.id)}>{row.name}</NameLink></Td>
            <AccountCell row={row} />
            <Td muted>{row.state ?? "—"}</Td>
            {showOwner ? <Owner name={row.owner} /> : null}
            {risk ? null : <Td><StatusBadge status={row.status} /></Td>}
            <Td><BuysThroughText value={row.buys} /></Td>
            <Td nowrap>{formatDay(row.firstOrder)}</Td>
            <Td nowrap>{formatDay(row.lastOrder)}</Td>
            {risk ? <Td right>{row.lastOrder ? formatCount(daysBetween(row.lastOrder, asOf)) : "—"}</Td> : null}
            <Td right>{formatMoney(row.revenue)}</Td>
            <Td right><RunRateValue monthly={row.runRate} tooEarly={row.runRateTooEarly} /></Td>
            {risk ? <Td right>{formatMoney(row.lifetime)}</Td> : null}
            <RemoveCell kind="location" row={row} />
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
          <Th info={REP_TIPS.channel}>Channel</Th>
          <Th right>Locations</Th>
          <Th>Last contact</Th>
          <Th right>Days since contact</Th>
          <Th>Last order</Th>
          <Th right>{periodLabel} revenue</Th>
          <Th right info={REP_TIPS.accountRunRate}>Avg monthly revenue</Th>
          {REMOVE_HEADER}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.id}>
            <Td><NameLink href={accountHref(row.id)}>{row.name}</NameLink></Td>
            {showOwner ? <Owner name={row.owner} /> : null}
            <Td><StatusBadge status={row.status} /></Td>
            <Td><BuysThroughText value={row.buys} /></Td>
            <Td right>{formatCount(row.locations)}</Td>
            <Td nowrap>{row.lastContact ? formatDay(row.lastContact) : <span className="text-muted">None in 12 months</span>}</Td>
            <Td right>{row.lastContact ? formatCount(daysBetween(row.lastContact, today)) : "—"}</Td>
            <Td nowrap>{formatDay(row.lastOrder)}</Td>
            <Td right>{formatMoney(row.revenue)}</Td>
            <Td right><RunRateValue monthly={row.runRate} tooEarly={row.runRateTooEarly} /></Td>
            <RemoveCell kind="account" row={row} />
          </tr>
        ))}
      </tbody>
    </DataTable>
  );
}
