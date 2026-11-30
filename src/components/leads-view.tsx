import Link from "next/link";
import { LeadsCompetitorForm } from "@/components/leads-competitor-form";
import { NewBusinessOutboundScaffold } from "@/components/new-business-outbound";
import { Panel } from "@/components/panel";
import { ScrollRegion } from "@/components/scroll-region";
import { AccountStatusBadge } from "@/components/account-status-badge";
import type { AccountList } from "@/lib/sources/accounts";
import type {
  CompetitorDoor,
  LeadChannel,
  LeadCohort,
  LeadsOverview,
  ShipperAccount,
  UpsellAccount,
} from "@/lib/sources/leads-overview";
import type { ResolvedPeriod, SalesQuery } from "@/lib/sources/sales-overview-model";

const CHANNELS: LeadChannel[] = ["KEHE", "Direct", "DSD"];

export async function LeadsView({
  report,
  prospects,
  period,
  doors,
  doorFilters,
  query,
}: {
  report: Extract<LeadsOverview, { state: "ready" }>;
  prospects: AccountList;
  period: ResolvedPeriod;
  doors: CompetitorDoor[];
  doorFilters: { competitor: string; state: string; industry: string };
  query: SalesQuery;
}) {
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted">
        At Risk and Past use each channel’s last ship date against today. Contact is the HubSpot company contact
        with the lowest id. Channel revenue is on that channel. All-channel revenue is lifetime across retailer
        channels. Shipper and upsell lists are the top 30% of an Industry Type that already carry cans or kava powders.
      </p>

      <NewBusinessOutboundScaffold />

      <CohortPanel
        title="At Risk customers"
        note="Last order 90–150 days ago"
        cohorts={report.atRisk}
        revenueHeader={`Revenue (${period.label})`}
        showRank
      />
      <CohortPanel
        title="Past customers"
        note="Last order more than 150 days ago — ranked by lifetime channel revenue"
        cohorts={report.past}
        revenueHeader="Lifetime revenue"
        showRank
        showPeriodRevenue={period.from != null}
        periodLabel={period.label}
      />

      <Panel title="Shipper opportunities" action="Top 30% · cans or powders">
        <p className="mb-4 text-sm text-muted">
          Active accounts in the top 30% of their Industry Type that already carry cans or kava powders. Sorted by{" "}
          {period.label.toLowerCase()} revenue.
        </p>
        <div className="grid gap-4 xl:grid-cols-3">
          {CHANNELS.map((channel) => (
            <AssortmentPanel
              key={channel}
              channel={channel}
              rows={report.shippers[channel].rows}
              total={report.shippers[channel].total}
            />
          ))}
        </div>
      </Panel>

      <Panel title="Upsell opportunities" action="High volume · partial assortment">
        <p className="mb-4 text-sm text-muted">
          The same high-volume accounts when they carry some, but not all, of the can flavors or kava powders on that
          channel.
        </p>
        <div className="grid gap-4 xl:grid-cols-3">
          {CHANNELS.map((channel) => (
            <AssortmentPanel
              key={channel}
              channel={channel}
              rows={report.upsells[channel].rows}
              total={report.upsells[channel].total}
              showMissing
            />
          ))}
        </div>
      </Panel>

      <Panel title="New leads" action="Coming soon">
        <p className="text-sm text-muted">
          Parameterized lead lists, such as liquor stores in Colorado that Leilo does not sell to, are not built yet.
          Synced HubSpot and ZoomInfo prospects stay available as a preview.
        </p>
        <details className="mt-4">
          <summary className="cursor-pointer text-sm font-semibold text-heading">Preview synced prospects</summary>
          <div className="mt-3">
            <ProspectTable prospects={prospects} />
          </div>
        </details>
      </Panel>

      <Panel title="Competitor names" action="SPINS list">
        <p className="mb-3 text-sm text-muted">
          The SPINS comparison brands are the default scrape targets. Add a name only when it is not already on that
          list. Automated store-locator scrapes are not running yet.
        </p>
        <LeadsCompetitorForm />
        <ScrollRegion compact className="mt-4">
          <ul className="flex flex-wrap gap-2">
            {report.competitors.map((name) => (
              <li key={name} className="rounded-full border border-line px-3 py-1 text-sm text-heading">
                {name}
              </li>
            ))}
          </ul>
        </ScrollRegion>
        <CompetitorDoorFilter competitors={report.competitors} filters={doorFilters} doors={doors} query={query} />
      </Panel>
    </div>
  );
}

function CohortPanel({
  title,
  note,
  cohorts,
  revenueHeader,
  showRank,
  showPeriodRevenue = false,
  periodLabel,
}: {
  title: string;
  note: string;
  cohorts: Record<LeadChannel, LeadCohort>;
  revenueHeader: string;
  showRank?: boolean;
  showPeriodRevenue?: boolean;
  periodLabel?: string;
}) {
  return (
    <Panel title={title} action={note}>
      <p className="mb-4 text-sm text-muted">Separate lists for KEHE, Direct, and DSD — highest revenue at the top.</p>
      <div className="grid gap-4 xl:grid-cols-3">
        {CHANNELS.map((channel) => (
          <ChannelTable
            key={channel}
            channel={channel}
            cohort={cohorts[channel]}
            revenueHeader={revenueHeader}
            showRank={showRank}
            showPeriodRevenue={showPeriodRevenue}
            periodLabel={periodLabel}
          />
        ))}
      </div>
    </Panel>
  );
}

function ChannelTable({
  channel,
  cohort,
  revenueHeader,
  showRank,
  showPeriodRevenue,
  periodLabel,
}: {
  channel: LeadChannel;
  cohort: LeadCohort;
  revenueHeader: string;
  showRank?: boolean;
  showPeriodRevenue?: boolean;
  periodLabel?: string;
}) {
  return (
    <div>
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <h3 className="font-display text-lg text-heading">{channel}</h3>
        <p className="text-xs uppercase tracking-[0.14em] text-muted">{shown(cohort.rows.length, cohort.total)}</p>
      </div>
      {cohort.total === 0 ? (
        <EmptyChannel channel={channel} />
      ) : (
        <ScrollRegion>
          <table className="w-full text-left text-sm">
            <thead className="text-xs uppercase tracking-[0.14em] text-muted">
              <tr>
                {showRank ? <th className="w-8 py-2 pr-1 font-medium">#</th> : null}
                <th className="py-2 font-medium">Contact</th>
                <th className="py-2 font-medium">Company</th>
                <th className="py-2 font-medium">Last order</th>
                <th className="py-2 text-right font-medium">{revenueHeader}</th>
                <th className="py-2 text-right font-medium">All channels</th>
              </tr>
            </thead>
            <tbody>
              {cohort.rows.map((row, index) => (
                <tr key={row.name} className="border-t border-line">
                  {showRank ? <td className="py-2 pr-1 text-right tabular-nums text-muted">{index + 1}</td> : null}
                  <td className="py-2 pr-2 text-heading">{row.contactName ?? "—"}</td>
                  <td className="py-2 pr-2 text-heading">
                    <span className="flex flex-wrap items-center gap-2">
                      <span>{row.companyName}</span>
                      {row.accountStatus ? <AccountStatusBadge status={row.accountStatus} /> : null}
                    </span>
                    <span className="mt-0.5 block text-xs text-muted">{row.industry}</span>
                  </td>
                  <td className="py-2 text-muted">{row.lastShip ?? "—"}</td>
                  <td className="py-2 text-right tabular-nums text-heading">
                    {money(row.revenueChannel)}
                    {showPeriodRevenue && row.revenueInPeriod != null && periodLabel ? (
                      <span className="mt-0.5 block text-xs font-normal text-muted">
                        {money(row.revenueInPeriod)} {periodLabel}
                      </span>
                    ) : null}
                  </td>
                  <td className="py-2 text-right tabular-nums text-muted">{money(row.revenueAllChannels)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollRegion>
      )}
    </div>
  );
}

function AssortmentPanel({
  channel,
  rows,
  total,
  showMissing = false,
}: {
  channel: LeadChannel;
  rows: (ShipperAccount | UpsellAccount)[];
  total: number;
  showMissing?: boolean;
}) {
  return (
    <div className="ark-surface px-4 py-3">
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <h3 className="font-display text-lg text-heading">{channel}</h3>
        <p className="text-xs uppercase tracking-[0.14em] text-muted">{shown(rows.length, total)}</p>
      </div>
      {total === 0 ? (
        <EmptyChannel channel={channel} />
      ) : (
        <ScrollRegion>
          <ul className="flex flex-col gap-3">
            {rows.map((row, index) => (
              <li key={row.name} className="border-t border-line pt-3 first:border-t-0 first:pt-0">
                <div className="flex items-baseline justify-between gap-2">
                  <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-heading">
                    <span className="tabular-nums text-muted">{index + 1}.</span>
                    <span>{row.name}</span>
                    {row.accountStatus ? <AccountStatusBadge status={row.accountStatus} /> : null}
                  </p>
                  <p className="text-sm tabular-nums text-heading">{money(row.revenue)}</p>
                </div>
                <p className="text-xs text-muted">{row.industry}</p>
                {row.coverage ? <p className="mt-1 text-xs text-heading">{row.coverage}</p> : null}
                {showMissing && "missing" in row && row.missing.length > 0 ? (
                  <p className="mt-1 text-xs text-muted">Missing {row.missing.join(", ")}</p>
                ) : null}
              </li>
            ))}
          </ul>
        </ScrollRegion>
      )}
    </div>
  );
}

function CompetitorDoorFilter({
  competitors,
  filters,
  doors,
  query,
}: {
  competitors: string[];
  filters: { competitor: string; state: string; industry: string };
  doors: CompetitorDoor[];
  query: SalesQuery;
}) {
  return (
    <form className="mt-4 flex flex-col gap-3 border-t border-line pt-4" method="get">
      <input type="hidden" name="region" value={query.region} />
      <input type="hidden" name="range" value={query.range} />
      {query.from ? <input type="hidden" name="from" value={query.from} /> : null}
      {query.to ? <input type="hidden" name="to" value={query.to} /> : null}
      <p className="text-sm text-muted">
        Doors already in ARK for a competitor, excluding names that match a current account. Industry applies when the
        door row has an industry type.
      </p>
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex min-w-48 flex-col gap-1 text-xs uppercase tracking-[0.14em] text-muted">
          Competitor
          <select
            name="competitor"
            defaultValue={filters.competitor}
            className="rounded-[10px] border border-line bg-paper px-3 py-2 text-sm normal-case tracking-normal text-heading"
          >
            <option value="">Select</option>
            {competitors.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex w-24 flex-col gap-1 text-xs uppercase tracking-[0.14em] text-muted">
          State
          <input
            name="leadState"
            defaultValue={filters.state}
            placeholder="FL"
            className="rounded-[10px] border border-line bg-paper px-3 py-2 text-sm normal-case tracking-normal text-heading"
          />
        </label>
        <label className="flex min-w-48 flex-1 flex-col gap-1 text-xs uppercase tracking-[0.14em] text-muted">
          Industry
          <input
            name="leadIndustry"
            defaultValue={filters.industry}
            placeholder="Liquor store"
            className="rounded-[10px] border border-line bg-paper px-3 py-2 text-sm normal-case tracking-normal text-heading"
          />
        </label>
        <button type="submit" className="rounded-full bg-heading px-4 py-2 text-sm font-semibold text-paper">
          Show doors
        </button>
      </div>
      {filters.competitor ? (
        doors.length === 0 ? (
          <p className="text-sm text-muted">No unmatched doors for that filter. A scrape has not loaded this brand yet.</p>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="text-xs uppercase tracking-[0.14em] text-muted">
              <tr>
                <th className="py-2 font-medium">Company</th>
                <th className="py-2 font-medium">Address</th>
                <th className="py-2 font-medium">Website</th>
                <th className="py-2 font-medium">Phone</th>
              </tr>
            </thead>
            <tbody>
              {doors.map((door) => (
                <tr key={`${door.name}-${door.address}`} className="border-t border-line">
                  <td className="py-2 text-heading">
                    {door.name}
                    <span className="mt-0.5 block text-xs text-muted">{door.industryType ?? door.competitor}</span>
                  </td>
                  <td className="py-2 text-muted">{[door.address, door.city, door.region].filter(Boolean).join(", ") || "—"}</td>
                  <td className="py-2 text-muted">{door.website ?? "—"}</td>
                  <td className="py-2 text-muted">{door.phone ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )
      ) : null}
    </form>
  );
}

function ProspectTable({ prospects }: { prospects: AccountList }) {
  if (prospects.state === "no-database") return <p className="text-sm text-muted">Connect the database to list prospects.</p>;
  if (prospects.state === "error") return <p className="text-sm text-muted">{prospects.message}</p>;
  if (prospects.state === "empty") {
    return (
      <p className="text-sm text-muted">
        No prospect companies yet. Mark companies as Prospect in HubSpot or sync ZoomInfo on Sources.
      </p>
    );
  }
  return (
    <>
      <p className="mb-3 text-xs uppercase tracking-[0.14em] text-muted">{shown(prospects.rows.length, prospects.total)}</p>
      <ScrollRegion tall>
        <table className="w-full min-w-[28rem] text-left text-sm">
          <thead className="text-xs uppercase tracking-[0.14em] text-muted">
            <tr>
              <th className="py-2 font-medium">Company</th>
              <th className="py-2 font-medium">Source</th>
              <th className="py-2 font-medium">Industry</th>
              <th className="py-2 font-medium">Region</th>
            </tr>
          </thead>
          <tbody>
            {prospects.rows.map((row) => (
              <tr key={row.externalId} className="border-t border-line">
                <td className="py-2 text-heading">{row.name}</td>
                <td className="py-2 text-muted">{sourceLabel(row.source)}</td>
                <td className="py-2 text-muted">{row.industryType || "Needs a type"}</td>
                <td className="py-2 text-muted">{row.region || "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollRegion>
    </>
  );
}

function EmptyChannel({ channel }: { channel: LeadChannel }) {
  if (channel === "DSD") {
    return (
      <p className="text-sm text-muted">
        No DSD sales through a partner yet. Upload a partner file on{" "}
        <Link href="/sources" className="font-semibold text-heading underline">
          Sources
        </Link>
        .
      </p>
    );
  }
  if (channel === "KEHE") {
    return (
      <p className="text-sm text-muted">
        No KEHE sales through to stores yet. Upload Chains and Stores on{" "}
        <Link href="/sources" className="font-semibold text-heading underline">
          Sources
        </Link>
        .
      </p>
    );
  }
  return <p className="text-sm text-muted">No Direct accounts in this window for the selected region.</p>;
}

function sourceLabel(source: string) {
  if (source === "zoominfo") return "ZoomInfo";
  if (source === "hubspot") return "HubSpot";
  return source;
}

function shown(visible: number, total: number) {
  return `${count(visible)} of ${count(total)}`;
}

function money(value: number) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(value);
}

function count(value: number) {
  return new Intl.NumberFormat("en-US").format(value);
}
