import Link from "next/link";
import { RunRateValue } from "@/components/run-rate";
import { Suspense } from "react";
import { DirectoryChrome } from "@/components/directory/directory-chrome";
import { DirectoryPager, SortHeader } from "@/components/directory/directory-table";
import type { FilterChip } from "@/components/directory/directory-toolbar";
import { EmptyRows, NameLink, Td } from "@/components/directory/directory-ui";
import { formatCount, formatDay, formatMoney } from "@/components/directory/format";
import { InfoTip } from "@/components/info-tip";
import { Panel } from "@/components/panel";
import { ListCsv } from "@/components/table-csv";
import { REORDER_FILTER_KEYS, ReorderToolbar } from "@/components/reorder/reorder-toolbar";
import { dsdPartnerBySlug } from "@/config/dsd-partners";
import type { DirectoryColumn } from "@/lib/directory/columns";
import { accountHref, directoryHref, locationHref } from "@/lib/directory/links";
import type { SearchInput } from "@/lib/directory/params";
import {
  NO_INDUSTRY_LABEL,
  NO_OWNER,
  gapText,
  timesText,
  type ReorderFilters,
  type ReorderRow,
  type ReorderSnapshot,
  type ReorderView,
} from "@/lib/reorder/model";
import { REORDER_TIPS } from "@/lib/reorder/tips";

const BASE = "/reorder-radar";

const COLUMNS: (DirectoryColumn & { tip?: string })[] = [
  { id: "name", label: "Location", sort: "name" },
  { id: "account", label: "Account", sort: "account" },
  { id: "channel", label: "Channel", sort: "channel", tip: REORDER_TIPS.channel },
  { id: "partner", label: "DSD partner", sort: "partner", tip: REORDER_TIPS.partner },
  { id: "owner", label: "Owner", sort: "owner" },
  { id: "industry", label: "Industry type", sort: "industry" },
  { id: "state", label: "State", sort: "state" },
  { id: "gap", label: "Typical gap", sort: "gap", right: true, tip: REORDER_TIPS.gap },
  { id: "since", label: "Days since last order", sort: "since", right: true },
  { id: "times", label: "How overdue", sort: "times", right: true, tip: REORDER_TIPS.times },
  { id: "lastOrder", label: "Last order", sort: "lastOrder" },
  { id: "lastAmount", label: "Last order amount", sort: "lastAmount", right: true, tip: REORDER_TIPS.lastAmount },
  { id: "average", label: "Average order", sort: "average", right: true, tip: REORDER_TIPS.average },
  { id: "atRisk", label: "Revenue at risk", sort: "atRisk", right: true, tip: REORDER_TIPS.runRate },
];

function without(values: readonly string[], value: string) {
  return values.filter((item) => item !== value).join(",") || null;
}

function buildChips(filters: ReorderFilters): FilterChip[] {
  const chips: FilterChip[] = [];
  if (filters.q) chips.push({ key: "q", label: `Search: ${filters.q}`, clear: { q: null } });
  for (const channel of filters.channel) {
    const rest = without(filters.channel, channel)?.toLowerCase() ?? null;
    chips.push({ key: `channel-${channel}`, label: `Channel: ${channel}`, clear: { channel: rest } });
  }
  if (filters.owner) chips.push({ key: "owner", label: `Owner: ${filters.owner}`, clear: { owner: null } });
  if (filters.state) chips.push({ key: "state", label: `State: ${filters.state}`, clear: { state: null } });
  for (const industry of filters.industry) {
    chips.push({ key: `industry-${industry}`, label: `Industry: ${industry}`, clear: { industry: without(filters.industry, industry) } });
  }
  for (const partner of filters.partner) {
    const label = dsdPartnerBySlug(partner)?.label ?? partner;
    chips.push({ key: `partner-${partner}`, label: `DSD partner: ${label}`, clear: { partner: without(filters.partner, partner) } });
  }
  if (filters.age !== "recent") {
    const label = filters.age === "past" ? "Past customers only" : "Past customers included";
    chips.push({ key: "age", label, clear: { age: null } });
  }
  return chips;
}

export function ReorderRadar({
  snapshot,
  view,
  filters,
  input,
  partnerHrefs,
}: {
  snapshot: Omit<ReorderSnapshot, "rows">;
  view: ReorderView;
  filters: ReorderFilters;
  input: SearchInput;
  partnerHrefs: Record<string, string>;
}) {
  const at = (patch: Record<string, string | null>) => directoryHref(BASE, input, patch);
  const chips = buildChips(filters);
  const start = (filters.page - 1) * filters.pageSize;
  const pageRows = view.rows.slice(start, start + filters.pageSize);
  const active = filters.channel.length === 1 ? filters.channel[0] : null;
  return (
    <div className="flex flex-col gap-5">
      <Suspense fallback={null}>
        <DirectoryChrome showPeriod={false} extra={<HeaderCounts counts={view.counts} />} />
      </Suspense>

      <Suspense fallback={<div className="h-24" aria-hidden />}>
        <ReorderToolbar filters={filters} options={view.options} chips={chips} />
      </Suspense>

      <section aria-label="Overdue locations">
        <div className="tile-grid grid grid-cols-2 gap-x-3 md:grid-cols-3 xl:grid-cols-6">
          <SummaryTile
            href={at({ channel: null })}
            label="Overdue locations"
            tip={REORDER_TIPS.overdue}
            value={formatCount(view.total.locations)}
            detail={
              filters.age === "past"
                ? "All are past customers (180+ days)"
                : `${formatCount(view.counts.past)} past customers ${filters.age === "all" ? "included" : "not shown"}`
            }
          />
          <SummaryTile
            href={at({ channel: null })}
            label="Revenue at risk"
            tip={REORDER_TIPS.atRisk}
            value={formatMoney(view.total.atRisk)}
            detail="A month of average revenue from each"
          />
          {view.byChannel.map(({ channel, summary }) => (
            <SummaryTile
              key={channel}
              href={at({ channel: active === channel ? null : channel.toLowerCase() })}
              active={active === channel}
              label={`${channel} locations`}
              value={formatCount(summary.locations)}
              detail={`${formatMoney(summary.atRisk)} a month at risk`}
            />
          ))}
        </div>
        <p className="mt-3 text-sm text-muted">
          As of {formatDay(snapshot.today)}. Orders are loaded through{" "}
          {snapshot.loadedThrough.map((entry) => `${formatDay(entry.date)} for ${entry.channel}`).join(", ")}, so a
          distributor order placed since then can make a location look later than it is.{" "}
          {formatCount(snapshot.unscored)} locations have too few orders to score.
        </p>
      </section>

      <Panel
        title="Overdue to reorder"
        csv={pageRows.length ? <ListCsv title="Overdue to reorder" /> : false}
        infoTip={REORDER_TIPS.overdue}
        titleAside={<span className="text-sm text-muted">{formatCount(view.rows.length)} locations</span>}
      >
        {pageRows.length === 0 ? (
          <EmptyRows>
            No overdue locations match these filters.{" "}
            {chips.length ? (
              <Link href={at(Object.fromEntries(REORDER_FILTER_KEYS.map((key) => [key, null])))} className="btn btn-secondary btn-sm">
                Clear all
              </Link>
            ) : null}
          </EmptyRows>
        ) : (
          <ReorderTable rows={pageRows} partnerHrefs={partnerHrefs} filters={filters} href={at} />
        )}
        <DirectoryPager page={filters.page} pageSize={filters.pageSize} total={view.rows.length} word="locations" href={at} />
      </Panel>
    </div>
  );
}

/** Both counts stay in view whichever one the list shows. */
function HeaderCounts({ counts }: { counts: ReorderView["counts"] }) {
  return (
    <span className="flex shrink-0 items-center gap-1.5 whitespace-nowrap text-sm text-muted">
      <span>
        <span className="font-semibold text-heading">{formatCount(counts.current)}</span> overdue
        <span className="max-sm:sr-only"> locations</span> ·{" "}
        <span className="font-semibold text-heading">{formatCount(counts.past)}</span> past
        <span className="max-sm:sr-only"> customers</span>
      </span>
      <InfoTip text={REORDER_TIPS.counts} ariaLabel="How overdue locations and past customers are split" />
    </span>
  );
}

function SummaryTile({
  href,
  label,
  value,
  detail,
  tip,
  active,
}: {
  href: string;
  label: string;
  value: string;
  detail: string;
  tip?: string;
  active?: boolean;
}) {
  return (
    <Link href={href} scroll={false} aria-current={active ? "true" : undefined} className={`tile ${active ? "tile-active" : ""}`}>
      <span className="tile-label flex items-center gap-1.5">
        {label}
        {tip ? <InfoTip text={tip} ariaLabel={`How ${label} is counted`} /> : null}
      </span>
      <span className="tile-value block pt-1.5">{value}</span>
      <span className={`mt-0.5 block text-xs ${active ? "" : "text-muted"}`}>{detail}</span>
    </Link>
  );
}

export function ReorderTable({
  rows,
  partnerHrefs,
  filters,
  href,
}: {
  rows: ReorderRow[];
  partnerHrefs: Record<string, string>;
  filters: Pick<ReorderFilters, "sort" | "dir">;
  href: (patch: Record<string, string | null>) => string;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="data-table w-full min-w-[1180px] text-left text-sm [&_:is(th,td):first-child]:min-w-[11rem]">
        <thead>
          <tr>
            {COLUMNS.map((column) => (
              <SortHeader
                key={column.id}
                column={column}
                label={column.label}
                tip={column.tip ?? null}
                sort={filters.sort}
                dir={filters.dir}
                href={href}
              />
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              <Td>
                <NameLink href={locationHref(row.id)}>{row.name}</NameLink>
              </Td>
              <Td>
                {row.hasParent ? (
                  <NameLink href={accountHref(row.accountId)}>{row.accountName}</NameLink>
                ) : (
                  <span className="text-muted">Stands alone</span>
                )}
              </Td>
              <Td>{row.channel}</Td>
              <Td>{row.partner ? <PartnerName slug={row.partner} hrefs={partnerHrefs} /> : <span className="text-muted">—</span>}</Td>
              <Td>{row.owner ?? <span className="text-muted">{NO_OWNER}</span>}</Td>
              <Td muted>{row.industry ?? NO_INDUSTRY_LABEL}</Td>
              <Td muted>{row.state ?? "—"}</Td>
              <Td right nowrap>{gapText(row.gapDays)}</Td>
              <Td right>{formatCount(row.daysSince)}</Td>
              <Td right>
                <span className="font-semibold text-heading">{timesText(row.times)}</span>
              </Td>
              <Td nowrap>{formatDay(row.lastOrder)}</Td>
              <Td right>{formatMoney(row.lastAmount)}</Td>
              <Td right>{formatMoney(row.averageOrder)}</Td>
              <Td right><RunRateValue monthly={row.revenueAtRisk} tooEarly={row.runRateTooEarly} /></Td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function PartnerName({ slug, hrefs }: { slug: string; hrefs: Record<string, string> }) {
  const label = dsdPartnerBySlug(slug)?.label ?? slug;
  return hrefs[slug] ? <NameLink href={hrefs[slug]}>{label}</NameLink> : <span>{label}</span>;
}
