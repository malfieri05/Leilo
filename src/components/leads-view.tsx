import Link from "next/link";
import { LeadsCompetitorForm } from "@/components/leads-competitor-form";
import { NewBusinessOutboundScaffold } from "@/components/new-business-outbound";
import { Panel } from "@/components/panel";
import { ScrollRegion } from "@/components/scroll-region";
import { AccountStatusBadge } from "@/components/account-status-badge";
import type { AccountList } from "@/lib/sources/accounts";
import type { LeadChannel, LeadCohort, LeadsOverview, UpsellAccount } from "@/lib/sources/leads-overview";
import type { ResolvedPeriod } from "@/lib/sources/sales-overview-model";

const CHANNELS: LeadChannel[] = ["KEHE", "Direct", "DSD"];

export async function LeadsView({
  report,
  prospects,
  period,
}: {
  report: Extract<LeadsOverview, { state: "ready" }>;
  prospects: AccountList;
  period: ResolvedPeriod;
}) {
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted">
        At Risk and Past use each channel’s last ship date against today. Past customers rank by{" "}
        <span className="font-medium text-heading">lifetime channel revenue</span> (highest first). At Risk ranks by{" "}
        {period.label.toLowerCase()} revenue. Upsell gaps rank by {period.label.toLowerCase()} revenue on active
        accounts.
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

      <Panel title="Upsell opportunities by channel" action="Active accounts · ranked by revenue">
        <p className="mb-4 text-sm text-muted">
          Highest-revenue active accounts (ordered within 90 days) missing cans or drink mixes on that channel. Sorted by{" "}
          {period.label.toLowerCase()} revenue. Master SKU names from the pricelist when synced.
        </p>
        <div className="grid gap-4 xl:grid-cols-3">
          {CHANNELS.map((channel) => (
            <UpsellPanel key={channel} channel={channel} rows={report.upsells[channel].rows} total={report.upsells[channel].total} />
          ))}
        </div>
      </Panel>

      <Panel title="New leads" action="HubSpot and ZoomInfo">
        <ProspectTable prospects={prospects} />
      </Panel>

      <Panel title="Competitor names" action="No locator scrape yet">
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
      </Panel>

      <Panel title="Lookalikes" action="Waiting on doors">
        <p className="text-sm text-muted">
          A lookalike needs an Industry Type, the same region, and a competitor door. Store-locator lists for these
          brands are not in ARK yet.
        </p>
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
                <th className="py-2 font-medium">Account</th>
                <th className="py-2 font-medium">Last order</th>
                <th className="py-2 text-right font-medium">{revenueHeader}</th>
              </tr>
            </thead>
            <tbody>
              {cohort.rows.map((row, index) => (
                <tr key={row.name} className="border-t border-line">
                  {showRank ? <td className="py-2 pr-1 text-right tabular-nums text-muted">{index + 1}</td> : null}
                  <td className="py-2 pr-2 text-heading">
                    <span className="flex flex-wrap items-center gap-2">
                      <span>{row.name}</span>
                      {row.accountStatus ? <AccountStatusBadge status={row.accountStatus} /> : null}
                    </span>
                    <span className="mt-0.5 block text-xs text-muted">{row.industry}</span>
                  </td>
                  <td className="py-2 text-muted">{row.lastShip ?? "—"}</td>
                  <td className="py-2 text-right tabular-nums text-heading">
                    {money(row.revenue)}
                    {showPeriodRevenue && row.revenueInPeriod != null && periodLabel ? (
                      <span className="mt-0.5 block text-xs font-normal text-muted">
                        {money(row.revenueInPeriod)} {periodLabel}
                      </span>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollRegion>
      )}
    </div>
  );
}

function UpsellPanel({ channel, rows, total }: { channel: LeadChannel; rows: UpsellAccount[]; total: number }) {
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
                {row.highVolume ? (
                  <p className="mt-1 text-xs font-semibold uppercase tracking-[0.14em] text-heading">Display shipper</p>
                ) : null}
                <p className="mt-1 text-xs text-muted">Missing {row.missing.join(", ")}</p>
              </li>
            ))}
          </ul>
        </ScrollRegion>
      )}
    </div>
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
