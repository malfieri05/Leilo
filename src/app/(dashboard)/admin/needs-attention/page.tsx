import { PageNote } from "@/components/page-note";
import { Suspense } from "react";
import { connection } from "next/server";
import type { Metadata } from "next";
import { DirectoryLoading } from "@/components/directory/directory-ui";
import { DataGapsCard } from "@/components/data-gaps-card";
import { DataIssuesSummary } from "@/components/data-issues-summary";
import { SalesMetricProvider } from "@/components/sales-metric-scope";
import { getSessionUser } from "@/lib/auth/server";
import { loadSalesDataGaps } from "@/lib/sources/sales-overview";
import { parseSalesQuery } from "@/lib/sources/sales-overview-model";

export const metadata: Metadata = { title: "Needs Attention" };

/** The Needs attention checks, as an Admin page. Defaults to nationwide, year to date. */
export default function NeedsAttentionPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense fallback={<DirectoryLoading title="Needs Attention" />}>
      <NeedsAttentionResults searchParams={searchParams} />
    </Suspense>
  );
}

async function NeedsAttentionResults({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await connection();
  const params = await searchParams;
  const parsed = parseSalesQuery({ region: params.region, range: params.range, from: params.from, to: params.to, channel: "all" });
  const [gaps, user] = await Promise.all([loadSalesDataGaps(parsed.query, parsed.period), getSessionUser()]);
  return (
    <div className="flex flex-col gap-4">
      <PageNote>
        Everything the app flags in HubSpot and order data, in one place. Unclassified orders are counted
        nationwide for {parsed.period.label}. The app only reports these and never edits HubSpot.
      </PageNote>
      <SalesMetricProvider query={parsed.query} period={parsed.period} today={parsed.today}>
        {gaps ? (
          <DataGapsCard
            alwaysOpen
            counts={gaps}
            userKey={user?.email ?? "anon"}
            extra={
              <Suspense fallback={<p className="py-2 text-xs text-muted">Checking other data issues.</p>}>
                <DataIssuesSummary />
              </Suspense>
            }
          />
        ) : (
          <p className="text-sm text-muted">The database is not connected, so the checks cannot run.</p>
        )}
      </SalesMetricProvider>
    </div>
  );
}
