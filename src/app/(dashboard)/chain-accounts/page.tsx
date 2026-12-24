import { Suspense } from "react";
import type { Metadata } from "next";
import { cacheLife } from "next/cache";
import { ChainAccountsView } from "@/components/chain-accounts-view";
import { Panel } from "@/components/panel";
import { ResultsFade } from "@/components/results-fade";
import { showsZeroChains } from "@/lib/sources/chain-account-industry";
import { loadChainAccounts } from "@/lib/sources/chain-accounts";

export const metadata: Metadata = { title: "Chain Accounts" };

export default function ChainAccountsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <ResultsFade>
      <Suspense fallback={<ResultsPlaceholder />}>
        <ChainAccountsResults searchParams={searchParams} />
      </Suspense>
    </ResultsFade>
  );
}

async function ChainAccountsResults({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const rawIndustry = params.industry;
  const industry = (Array.isArray(rawIndustry) ? rawIndustry[0] : rawIndustry)?.trim() || "all";
  const today = await chainToday();
  const report = await loadChainAccounts(today);

  if (report.state === "no-database") {
    return (
      <Panel title="Chain Accounts">
        <p className="text-sm text-muted">The database is not connected.</p>
      </Panel>
    );
  }
  if (report.state === "error") {
    return (
      <Panel title="Chain Accounts">
        <p className="text-sm text-hibiscus">{report.message}</p>
      </Panel>
    );
  }

  return <ChainAccountsView chains={report.chains} today={report.today} industry={industry} showZero={showsZeroChains(params.zero)} />;
}

async function chainToday() {
  "use cache";
  cacheLife("minutes");
  return new Date().toISOString().slice(0, 10);
}

function ResultsPlaceholder() {
  return (
    <div className="grid gap-4 xl:grid-cols-2" aria-hidden>
      {Array.from({ length: 4 }, (_, index) => (
        <div key={index} className="ark-surface h-56 animate-pulse bg-paper/80" />
      ))}
    </div>
  );
}
