import Link from "next/link";
import { Suspense } from "react";
import { DirectoryChrome } from "@/components/directory/directory-chrome";
import { SortHeader } from "@/components/directory/directory-table";
import type { FilterChip } from "@/components/directory/directory-toolbar";
import { EmptyRows, NameLink, Td } from "@/components/directory/directory-ui";
import { formatCount, formatDay, formatMoney } from "@/components/directory/format";
import { InfoTip } from "@/components/info-tip";
import { Panel } from "@/components/panel";
import { PodGapsToolbar } from "@/components/pod-gaps/pod-gaps-toolbar";
import { FlavorDot, LostList, MissingList, OpportunityList } from "@/components/pod-gaps/gap-bits";
import { ListCsv, TableCsv } from "@/components/table-csv";
import { dsdPartnerBySlug } from "@/config/dsd-partners";
import type { DirectoryColumn } from "@/lib/directory/columns";
import { accountHref, directoryHref, locationHref } from "@/lib/directory/links";
import type { SearchInput } from "@/lib/directory/params";
import {
  GAP_FILTER_KEYS,
  GAP_PAGE,
  GAP_TYPE_LABELS,
  NO_INDUSTRY_LABEL,
  NO_OWNER,
  kindLabel,
  neverOrderedNotes,
  type GapFilters,
  type GapRow,
  type GapSnapshot,
  type GapType,
  type GapView,
} from "@/lib/pod-gaps/model";
import { GAP_TIPS } from "@/lib/pod-gaps/tips";
import type { FitTable } from "@/lib/product-fit/model";

const BASE = "/pod-gaps";

const COLUMNS: (DirectoryColumn & { tip?: string })[] = [
  { id: "name", label: "Location", sort: "name" },
  { id: "account", label: "Account", sort: "account" },
  { id: "channel", label: "Channel", tip: GAP_TIPS.channel },
  { id: "partner", label: "DSD partner", tip: GAP_TIPS.partner },
  { id: "owner", label: "Owner", sort: "owner" },
  { id: "industry", label: "Industry type" },
  { id: "state", label: "State", sort: "state" },
  { id: "missing", label: "Missing flavors", sort: "missing", tip: GAP_TIPS.missing },
  { id: "never", label: "Product opportunities", sort: "never", tip: GAP_TIPS.opportunity },
  { id: "lost", label: "Lost PODs", sort: "lost", tip: GAP_TIPS.lost },
  { id: "lastOrder", label: "Last order", sort: "lastOrder", tip: GAP_TIPS.lastOrder },
  { id: "revenue", label: "Revenue, 12 months", sort: "revenue", right: true, tip: GAP_TIPS.revenue },
];

function without(values: readonly string[], value: string) {
  return values.filter((item) => item !== value).join(",") || null;
}

function buildChips(filters: GapFilters): FilterChip[] {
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
  for (const gap of filters.gap) {
    chips.push({ key: `gap-${gap}`, label: `Gap: ${GAP_TYPE_LABELS[gap]}`, clear: { gap: without(filters.gap, gap) } });
  }
  for (const kind of filters.product) {
    chips.push({ key: `product-${kind}`, label: `Product type: ${kindLabel(kind)}`, clear: { product: without(filters.product, kind) } });
  }
  if (filters.types === "all") chips.push({ key: "types", label: "All never-ordered types", clear: { types: null } });
  if (filters.show === "all") chips.push({ key: "show", label: "Past customers included", clear: { show: null } });
  return chips;
}

export function PodGaps({
  snapshot,
  view,
  filters,
  input,
  partnerHrefs,
  admin,
}: {
  snapshot: Omit<GapSnapshot, "locations">;
  view: GapView;
  filters: GapFilters;
  input: SearchInput;
  partnerHrefs: Record<string, string>;
  /** Shows the link to Admin > Product Fit. */
  admin: boolean;
}) {
  const at = (patch: Record<string, string | null>) => directoryHref(BASE, input, { limit: null, ...patch });
  const chips = buildChips(filters);
  const shownRows = view.rows.slice(0, filters.limit);
  const only = filters.gap.length === 1 ? filters.gap[0] : null;
  const tile = (type: GapType) => ({
    href: at({ gap: only === type ? null : type }),
    active: only === type,
  });
  return (
    <div className="flex flex-col gap-5">
      <Suspense fallback={null}>
        <DirectoryChrome showPeriod={false} extra={<HeaderCounts view={view} />} />
      </Suspense>

      <Suspense fallback={<div className="h-24" aria-hidden />}>
        <PodGapsToolbar filters={filters} options={view.options} chips={chips} />
      </Suspense>

      <section aria-label="POD gaps">
        <div className="tile-grid grid grid-cols-2 gap-x-3 md:grid-cols-3 xl:grid-cols-5">
          <SummaryTile
            href={at({ gap: null })}
            label="Locations with gaps"
            tip={GAP_TIPS.locations}
            value={formatCount(view.counts.locations)}
            detail={filters.show === "all" ? "Past customers included" : "Active customers"}
          />
          <SummaryTile {...tile("missing")} label="Missing flavors" tip={GAP_TIPS.missing} value={formatCount(view.counts.missing)} detail="Locations" />
          <SummaryTile
            {...tile("opportunity")}
            label="Product opportunities"
            tip={filters.types === "all" ? GAP_TIPS.allTypes : GAP_TIPS.opportunity}
            value={formatCount(view.counts.opportunity)}
            detail={filters.types === "all" ? "Locations, every never-ordered type" : "Locations"}
          />
          <SummaryTile {...tile("lost")} label="Lost PODs" tip={GAP_TIPS.lost} value={formatCount(view.counts.lost)} detail="Locations" />
          <SummaryTile
            href={at({ show: filters.show === "all" ? null : "all" })}
            active={filters.show === "all"}
            label="Past customers"
            tip={GAP_TIPS.past}
            value={formatCount(view.counts.past)}
            detail={filters.show === "all" ? "Included" : "Not shown"}
          />
        </div>
        <p className="mt-3 text-sm text-muted">
          As of {formatDay(snapshot.asOf)}. Orders are loaded through{" "}
          {snapshot.loadedThrough.map((entry) => `${formatDay(entry.date)} for ${entry.channel}`).join(", ")}, so a
          distributor order since then can make a POD look lost until the next report arrives.
          {admin ? (
            <>
              {" "}
              <Link href="/admin/product-fit" className="underline hover:text-heading">
                Edit product fit rules
              </Link>
            </>
          ) : null}
        </p>
      </section>

      <Panel
        title="Locations with gaps"
        csv={shownRows.length ? <ListCsv title="POD gaps" sheet="POD gaps" /> : false}
        infoTip={GAP_TIPS.page}
        titleAside={<span className="text-sm text-muted">{formatCount(view.rows.length)} locations</span>}
      >
        {shownRows.length === 0 ? (
          <EmptyRows>
            No locations with gaps match these filters.{" "}
            {chips.length ? (
              <Link href={at(Object.fromEntries(GAP_FILTER_KEYS.map((key) => [key, null])))} className="btn btn-secondary btn-sm">
                Clear all
              </Link>
            ) : null}
          </EmptyRows>
        ) : (
          <GapTable rows={shownRows} fit={snapshot.fit} partnerHrefs={partnerHrefs} filters={filters} href={at} />
        )}
        {view.rows.length > shownRows.length ? (
          <div className="mt-4 flex items-center justify-between gap-3 text-sm text-muted">
            <span>
              Showing {formatCount(shownRows.length)} of {formatCount(view.rows.length)} locations
            </span>
            <Link
              href={directoryHref(BASE, input, { limit: String(filters.limit + GAP_PAGE) })}
              scroll={false}
              className="btn btn-secondary btn-sm"
            >
              Show {formatCount(Math.min(GAP_PAGE, view.rows.length - shownRows.length))} more
            </Link>
          </div>
        ) : null}
      </Panel>

      <Panel title="Flavor summary" infoTip={GAP_TIPS.flavors} csv={<TableCsv title="POD gaps flavor summary" />}>
        <div className="overflow-x-auto">
          <table className="data-table w-full min-w-[640px] text-left text-sm">
            <thead>
              <tr>
                <th scope="col">Flavor</th>
                <th scope="col">Product type</th>
                <th scope="col" className="text-right">
                  Carrying
                </th>
                <th scope="col" className="text-right">
                  Not carrying
                </th>
                <th scope="col" className="text-right">
                  Lost in the last 90 days
                </th>
              </tr>
            </thead>
            <tbody>
              {view.flavors.map((row) => (
                <tr key={`${row.kind}-${row.flavor}`}>
                  <Td>
                    <span className="flex items-center gap-2.5">
                      <FlavorDot flavor={row.flavor} />
                      {row.flavor}
                    </span>
                  </Td>
                  <Td muted>{kindLabel(row.kind)}</Td>
                  <Td right>{formatCount(row.carrying)}</Td>
                  <Td right>{formatCount(row.notCarrying)}</Td>
                  <Td right>{formatCount(row.lostRecently)}</Td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}

function HeaderCounts({ view }: { view: GapView }) {
  return (
    <span className="flex shrink-0 items-center gap-1.5 whitespace-nowrap text-sm text-muted">
      <span>
        <span className="font-semibold text-heading">{formatCount(view.counts.locations)}</span>
        <span className="max-sm:sr-only"> locations</span> with gaps
      </span>
      <InfoTip text={GAP_TIPS.locations} ariaLabel="How locations with gaps are counted" />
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
  tip: string;
  active?: boolean;
}) {
  return (
    <Link href={href} scroll={false} aria-current={active ? "true" : undefined} className={`tile ${active ? "tile-active" : ""}`}>
      <span className="tile-label flex items-center gap-1.5">
        {label}
        <InfoTip text={tip} ariaLabel={`How ${label} is counted`} />
      </span>
      <span className="tile-value block pt-1.5">{value}</span>
      <span className={`mt-0.5 block text-xs ${active ? "" : "text-muted"}`}>{detail}</span>
    </Link>
  );
}

function GapTable({
  rows,
  fit,
  partnerHrefs,
  filters,
  href,
}: {
  rows: GapRow[];
  fit: FitTable;
  partnerHrefs: Record<string, string>;
  filters: Pick<GapFilters, "sort" | "dir">;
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
            <tr key={row.id} className="align-top">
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
              <Td>{row.channels.join(", ") || <span className="text-muted">—</span>}</Td>
              <Td>
                {row.partners.length ? (
                  <span className="flex flex-col gap-0.5">
                    {row.partners.map((slug) => (
                      <PartnerName key={slug} slug={slug} hrefs={partnerHrefs} />
                    ))}
                  </span>
                ) : (
                  <span className="text-muted">—</span>
                )}
              </Td>
              <Td>{row.owner ?? <span className="text-muted">{NO_OWNER}</span>}</Td>
              <Td muted>{row.industry ?? NO_INDUSTRY_LABEL}</Td>
              <Td muted>{row.state ?? "—"}</Td>
              <Td>
                <MissingList missing={row.missing} unknown={row.flavorsUnknown} />
              </Td>
              <Td>
                <OpportunityList notes={neverOrderedNotes(row, fit).filter((note) => row.opportunities.includes(note.kind))} />
              </Td>
              <Td>
                <LostList lost={row.lost} />
              </Td>
              <Td nowrap>{row.lastOrder ? formatDay(row.lastOrder) : "—"}</Td>
              <Td right>{formatMoney(row.revenue12m)}</Td>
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
