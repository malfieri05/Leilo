"use client";

import Link from "next/link";
import { RunRateValue } from "@/components/run-rate";
import { useCallback, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { CHANNEL_COLORS } from "@/components/analytics";
import { SortHeader } from "@/components/directory/directory-table";
import { EmptyRows, NameLink, Td } from "@/components/directory/directory-ui";
import { formatCount, formatDay, formatMoney, formatPct } from "@/components/directory/format";
import { InfoTip } from "@/components/info-tip";
import { NC_FILTER_KEYS } from "@/components/new-customers/nc-head";
import { NcDrawer, type NcDrawerTarget } from "@/components/new-customers/nc-drawer";
import { NcTrendChart } from "@/components/new-customers/nc-trend-chart";
import { Panel } from "@/components/panel";
import { ListCsv } from "@/components/table-csv";
import { dsdPartnerBySlug } from "@/config/dsd-partners";
import type { DirectoryColumn } from "@/lib/directory/columns";
import { accountHref, directoryHref, locationHref } from "@/lib/directory/links";
import type { SearchInput } from "@/lib/directory/params";
import {
  NO_INDUSTRY_LABEL,
  NO_OWNER,
  boughtText,
  fromLabel,
  type NcChannel,
  type NcFilters,
  type NcSnapshot,
  type NcView,
  type NewChannelRow,
  type NewCustomerRow,
} from "@/lib/new-customers/model";
import { NC_TIPS } from "@/lib/new-customers/tips";

const BASE = "/new-customers";

const CHANNEL_DOT: Record<NcChannel, string> = {
  Direct: CHANNEL_COLORS.direct,
  KEHE: CHANNEL_COLORS.kehe,
  DSD: CHANNEL_COLORS.dsd,
  UNFI: CHANNEL_COLORS.unfi,
};

type Column = DirectoryColumn & { tip?: string };

const NEW_COLUMNS: Column[] = [
  { id: "name", label: "Location", sort: "name" },
  { id: "account", label: "Parent account", sort: "account" },
  { id: "channel", label: "First order channel", sort: "channel", tip: NC_TIPS.byChannel },
  { id: "partner", label: "DSD partner", sort: "partner" },
  { id: "owner", label: "Owner", sort: "owner" },
  { id: "industry", label: "Industry Type", sort: "industry" },
  { id: "place", label: "City, state", sort: "place" },
  { id: "firstDate", label: "First order", sort: "firstDate" },
  { id: "firstAmount", label: "First order amount", sort: "firstAmount", right: true },
  { id: "bought", label: "Bought in first order", tip: NC_TIPS.bought },
  { id: "reordered", label: "Reordered?", sort: "reordered", tip: NC_TIPS.reorderedColumn },
  { id: "ordersSince", label: "Orders since", sort: "ordersSince", right: true, tip: NC_TIPS.since },
  { id: "revenueSince", label: "Revenue since", sort: "revenueSince", right: true, tip: NC_TIPS.since },
  { id: "runRate", label: "Avg monthly revenue", sort: "runRate", right: true, tip: NC_TIPS.runRate },
  { id: "lastDate", label: "Most recent order", sort: "lastDate" },
];

const CHANNEL_HEADERS: { label: string; right?: boolean; tip?: string }[] = [
  { label: "Location" },
  { label: "Parent account" },
  { label: "Existing channels", tip: NC_TIPS.existing },
  { label: "New channel" },
  { label: "First order in new channel" },
  { label: "Amount", right: true },
  { label: "Bought", tip: NC_TIPS.bought },
  { label: "Reordered in new channel?", tip: NC_TIPS.channelReordered },
  { label: "Owner" },
  { label: "Industry Type" },
  { label: "City, state" },
];

export function NewCustomers({
  snapshot,
  view,
  filters,
  input,
  partnerHrefs,
}: {
  snapshot: Pick<NcSnapshot, "today" | "loadedThrough">;
  view: NcView;
  filters: NcFilters;
  input: SearchInput;
  partnerHrefs: Record<string, string>;
}) {
  const at = (patch: Record<string, string | null>) => directoryHref(BASE, input, patch);
  const [drawer, setDrawer] = useState<NcDrawerTarget | null>(null);
  const close = useCallback(() => setDrawer(null), []);
  const { summary, channelSummary } = view;
  const window = `${filters.days} days`;
  const change = summary.count - summary.prior;
  const filtered = NC_FILTER_KEYS.some((key) => (key === "region" ? filters.region !== "nationwide" : Boolean(input[key])));
  const clearAll = at(Object.fromEntries(NC_FILTER_KEYS.map((key) => [key, null])));
  const active = filters.channel.length === 1 ? filters.channel[0] : null;
  const shownChannels = summary.byChannel.filter((entry) => entry.channel !== "UNFI" || entry.count > 0);

  return (
    <div className="flex flex-col gap-5">
      <section aria-label="New customers summary" className="flex flex-col gap-3">
        <div className="tile-grid grid grid-cols-2 gap-x-3 md:grid-cols-3 xl:grid-cols-5">
          <Tile
            label="New customers"
            tip={NC_TIPS.count}
            value={formatCount(summary.count)}
            detail={`Locations · ${change === 0 ? "same as" : `${change > 0 ? "+" : "−"}${formatCount(Math.abs(change))} vs`} the ${window} before (${formatCount(summary.prior)})`}
          />
          <Tile label="First-order revenue" tip={NC_TIPS.firstRevenue} value={formatMoney(summary.firstRevenue)} detail={`Last ${window}`} />
          <Tile
            label="Average first order"
            tip={NC_TIPS.averageFirst}
            value={summary.averageFirst == null ? "—" : formatMoney(summary.averageFirst)}
            detail="Per location"
          />
          <Tile
            label="Reordered"
            tip={NC_TIPS.reordered}
            value={summary.reorderedShare == null ? "—" : formatPct(summary.reorderedShare * 100, 0)}
            detail={`${formatCount(summary.reordered)} of ${formatCount(summary.count)} locations`}
          />
          <div className="tile">
            <span className="tile-label flex items-center gap-1.5">
              By channel
              <InfoTip text={NC_TIPS.byChannel} ariaLabel="How new customers are split by channel" />
            </span>
            <ul className="mt-1.5 flex flex-col gap-0.5 text-sm">
              {shownChannels.map((entry) => (
                <li key={entry.channel}>
                  <Link
                    href={at({ channel: active === entry.channel ? null : entry.channel.toLowerCase() })}
                    scroll={false}
                    aria-current={active === entry.channel ? "true" : undefined}
                    className="flex items-center gap-2 rounded-md hover:text-heading aria-[current=true]:font-semibold aria-[current=true]:text-heading"
                  >
                    <span className="inline-block size-2.5 shrink-0 rounded-[3px]" style={{ backgroundColor: CHANNEL_DOT[entry.channel] }} aria-hidden />
                    <span className="flex-1">{entry.channel}</span>
                    <span className="font-semibold tabular-nums text-heading">{formatCount(entry.count)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </div>
        <p className="text-sm text-muted">
          As of {formatDay(snapshot.today)}. Orders are loaded through{" "}
          {snapshot.loadedThrough.map((entry) => `${formatDay(entry.date)} for ${entry.channel}`).join(", ")}.{" "}
          <InfoTip text={NC_TIPS.loaded} ariaLabel="Why channels are loaded through different dates" />
        </p>
      </section>

      <Panel title="New customers per week" infoTip={NC_TIPS.trend} csv={false} titleAside={<span className="text-sm text-muted">Locations, last 13 weeks</span>}>
        <NcTrendChart weeks={view.trend} />
      </Panel>

      <Panel
        title="New customers"
        infoTip={NC_TIPS.count}
        csv={view.newCustomers.length ? <ListCsv title="New customers" sheet="New customers" /> : false}
        titleAside={<span className="text-sm text-muted">{formatCount(view.newCustomers.length)} locations · first order in the last {window}</span>}
      >
        {view.newCustomers.length === 0 ? (
          <Empty filtered={filtered} clear={clearAll}>
            No new customers in the last {window}
          </Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="data-table w-full min-w-[1500px] text-left text-sm [&_:is(th,td):first-child]:min-w-[11rem]">
              <thead>
                <tr>
                  {NEW_COLUMNS.map((column) => (
                    <SortHeader
                      key={column.id}
                      column={column}
                      label={column.label}
                      tip={column.tip ?? null}
                      sort={filters.sort}
                      dir={filters.dir}
                      href={at}
                    />
                  ))}
                </tr>
              </thead>
              <tbody>
                {view.newCustomers.map((row) => (
                  <NewRow key={row.id} row={row} partnerHrefs={partnerHrefs} onOpen={setDrawer} />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <section aria-label="New to a channel" className="flex flex-col gap-3">
        <div className="tile-grid grid grid-cols-2 gap-x-3 md:grid-cols-3 xl:grid-cols-5">
          <Tile
            label="New to a channel"
            tip={NC_TIPS.channelCount}
            value={formatCount(channelSummary.count)}
            detail={`Existing locations · last ${window}`}
          />
          <Tile label="First new-channel revenue" tip={NC_TIPS.channelRevenue} value={formatMoney(channelSummary.revenue)} detail={`Last ${window}`} />
          <div className="tile col-span-2 xl:col-span-3">
            <span className="tile-label flex items-center gap-1.5">
              From → to
              <InfoTip text={NC_TIPS.moves} ariaLabel="How channel moves are counted" />
            </span>
            {channelSummary.moves.length ? (
              <ul className="mt-1.5 grid gap-x-6 gap-y-0.5 text-sm sm:grid-cols-2 2xl:grid-cols-3">
                {channelSummary.moves.map((move) => (
                  <li key={`${move.from}-${move.to}`} className="flex items-baseline gap-2">
                    <span className="flex-1 whitespace-nowrap">
                      {move.from} → {move.to}
                    </span>
                    <span className="font-semibold tabular-nums text-heading">{formatCount(move.count)}</span>
                    <span className="w-20 text-right text-xs tabular-nums text-muted">{formatMoney(move.revenue)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-1.5 text-sm text-muted">None in this window.</p>
            )}
          </div>
        </div>
      </section>

      <Panel
        title="New to a channel"
        infoTip={NC_TIPS.channelCount}
        csv={view.newChannel.length ? <ListCsv title="New to a channel" sheet="New to a channel" /> : false}
        titleAside={<span className="text-sm text-muted">{formatCount(view.newChannel.length)} locations · newest first</span>}
      >
        {view.newChannel.length === 0 ? (
          <Empty filtered={filtered} clear={clearAll}>
            No existing customer started a new channel in the last {window}
          </Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="data-table w-full min-w-[1400px] text-left text-sm [&_:is(th,td):first-child]:min-w-[11rem]">
              <thead>
                <tr>
                  {CHANNEL_HEADERS.map((header) => (
                    <th key={header.label} scope="col" className={header.right ? "text-right" : ""}>
                      <span className={`inline-flex items-center gap-1.5 ${header.right ? "justify-end" : ""}`}>
                        {header.label}
                        {header.tip ? <InfoTip text={header.tip} ariaLabel={`How ${header.label} is counted`} placement="below" /> : null}
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {view.newChannel.map((row) => (
                  <ChannelRow key={row.id} row={row} onOpen={setDrawer} />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {drawer ? <NcDrawer target={drawer} onClose={close} /> : null}
    </div>
  );
}

function Tile({ label, value, detail, tip }: { label: string; value: string; detail: string; tip: string }) {
  return (
    <div className="tile">
      <span className="tile-label flex items-center gap-1.5">
        {label}
        <InfoTip text={tip} ariaLabel={`How ${label} is counted`} />
      </span>
      <span className="tile-value block pt-1.5">{value}</span>
      <span className="mt-0.5 block text-xs text-muted">{detail}</span>
    </div>
  );
}

function Empty({ filtered, clear, children }: { filtered: boolean; clear: string; children: ReactNode }) {
  return (
    <EmptyRows>
      {children}
      {filtered ? " that match these filters. " : ". "}
      {filtered ? (
        <Link href={clear} className="btn btn-secondary btn-sm">
          Clear filters
        </Link>
      ) : null}
    </EmptyRows>
  );
}

/** Rows open the drawer on click or Enter, except when the click is on a link inside them. */
function rowHandlers(open: () => void) {
  return {
    tabIndex: 0,
    className: "cursor-pointer hover:bg-cream/50 focus-visible:bg-cream/50 focus-visible:outline-none",
    onClick: (event: MouseEvent<HTMLTableRowElement>) => {
      if ((event.target as HTMLElement).closest("a, button")) return;
      open();
    },
    onKeyDown: (event: KeyboardEvent<HTMLTableRowElement>) => {
      if (event.target !== event.currentTarget) return;
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        open();
      }
    },
  };
}

function Parent({ row }: { row: Pick<NewCustomerRow, "hasParent" | "accountId" | "accountName"> }) {
  return row.hasParent ? <NameLink href={accountHref(row.accountId)}>{row.accountName}</NameLink> : <span className="text-muted">Stands alone</span>;
}

function Place({ row }: { row: Pick<NewCustomerRow, "city" | "state"> }) {
  const text = [row.city, row.state].filter(Boolean).join(", ");
  return <>{text || <span className="text-muted">—</span>}</>;
}

function Channel({ channel }: { channel: NcChannel }) {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <span className="inline-block size-2 rounded-full" style={{ backgroundColor: CHANNEL_DOT[channel] }} aria-hidden />
      {channel}
    </span>
  );
}

function Reordered({ date }: { date: string | null }) {
  return date ? (
    <span className="whitespace-nowrap">
      <span className="badge badge-good">Yes</span> <span className="text-muted">{formatDay(date)}</span>
    </span>
  ) : (
    <span className="badge badge-neutral">No</span>
  );
}

function NewRow({
  row,
  partnerHrefs,
  onOpen,
}: {
  row: NewCustomerRow;
  partnerHrefs: Record<string, string>;
  onOpen: (target: NcDrawerTarget) => void;
}) {
  const partner = row.partner ? (dsdPartnerBySlug(row.partner)?.label ?? row.partner) : null;
  return (
    <tr
      {...rowHandlers(() =>
        onOpen({
          id: row.id,
          name: row.name,
          from: row.firstDate,
          channel: null,
          subtitle: `New customer · first order ${formatDay(row.firstDate)} through ${row.channel}, ${formatMoney(row.firstAmount)}`,
        }),
      )}
      aria-label={`${row.name}: open orders`}
    >
      <Td>
        <NameLink href={locationHref(row.id)}>{row.name}</NameLink>
      </Td>
      <Td>
        <Parent row={row} />
      </Td>
      <Td>
        <Channel channel={row.channel} />
      </Td>
      <Td>
        {partner ? (
          partnerHrefs[row.partner!] ? (
            <NameLink href={partnerHrefs[row.partner!]}>{partner}</NameLink>
          ) : (
            partner
          )
        ) : (
          <span className="text-muted">—</span>
        )}
      </Td>
      <Td>{row.owner ?? <span className="text-muted">{NO_OWNER}</span>}</Td>
      <Td muted>{row.industry ?? NO_INDUSTRY_LABEL}</Td>
      <Td muted>
        <Place row={row} />
      </Td>
      <Td nowrap>
        {formatDay(row.firstDate)}
        <span className="block text-xs text-muted">{row.daysAgo === 0 ? "today" : `${formatCount(row.daysAgo)} days ago`}</span>
      </Td>
      <Td right>{formatMoney(row.firstAmount)}</Td>
      <Td muted>{boughtText(row.bought)}</Td>
      <Td>
        <Reordered date={row.secondDate} />
      </Td>
      <Td right>{formatCount(row.ordersSince)}</Td>
      <Td right>{formatMoney(row.revenueSince)}</Td>
      <Td right><RunRateValue monthly={row.runRate?.monthly} tooEarly={row.runRate?.tooEarly} /></Td>
      <Td nowrap>{formatDay(row.lastDate)}</Td>
    </tr>
  );
}

function ChannelRow({ row, onOpen }: { row: NewChannelRow; onOpen: (target: NcDrawerTarget) => void }) {
  return (
    <tr
      {...rowHandlers(() =>
        onOpen({
          id: row.id,
          name: row.name,
          from: row.firstDate,
          channel: row.channel,
          subtitle: `${fromLabel(row.existing)} → ${row.channel} · first ${row.channel} order ${formatDay(row.firstDate)}, ${formatMoney(row.firstAmount)}`,
        }),
      )}
      aria-label={`${row.name}: open orders`}
    >
      <Td>
        <NameLink href={locationHref(row.id)}>{row.name}</NameLink>
      </Td>
      <Td>
        <Parent row={row} />
      </Td>
      <Td>
        {row.existing.map((entry) => (
          <span key={entry.channel} className="block whitespace-nowrap">
            <Channel channel={entry.channel} /> <span className="text-xs text-muted">since {formatDay(entry.firstDate)}</span>
          </span>
        ))}
      </Td>
      <Td>
        <Channel channel={row.channel} />
        {row.partner ? <span className="block text-xs text-muted">{dsdPartnerBySlug(row.partner)?.label ?? row.partner}</span> : null}
        {row.alsoNew.length ? <span className="block text-xs text-muted">Also new: {row.alsoNew.join(", ")}</span> : null}
      </Td>
      <Td nowrap>
        {formatDay(row.firstDate)}
        <span className="block text-xs text-muted">{row.daysAgo === 0 ? "today" : `${formatCount(row.daysAgo)} days ago`}</span>
      </Td>
      <Td right>{formatMoney(row.firstAmount)}</Td>
      <Td muted>{boughtText(row.bought)}</Td>
      <Td>
        <Reordered date={row.secondDate} />
      </Td>
      <Td>{row.owner ?? <span className="text-muted">{NO_OWNER}</span>}</Td>
      <Td muted>{row.industry ?? NO_INDUSTRY_LABEL}</Td>
      <Td muted>
        <Place row={row} />
      </Td>
    </tr>
  );
}
