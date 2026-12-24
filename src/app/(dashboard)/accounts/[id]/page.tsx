import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { ActivityPanel } from "@/components/activity/activity-panel";
import { AccountDetail } from "@/components/directory/account-detail";
import { DirectoryLoading, EmptyRows, stateNotice } from "@/components/directory/directory-ui";
import { Panel } from "@/components/panel";
import { activityWritesEnabled } from "@/lib/activity/write";
import { NewCustomerBadges } from "@/components/new-customers/new-customer-badge";
import { loadNewCustomerSnapshot } from "@/lib/new-customers/load";
import { accountBadgeView } from "@/lib/new-customers/model";
import { loadReorderSnapshot } from "@/lib/reorder/load";
import { AccountGapsPanel } from "@/components/pod-gaps/gaps-panel";
import { isGapExcludedIndustry, loadPodGaps } from "@/lib/pod-gaps/load";
import { overdueForAccount } from "@/lib/reorder/model";
import { todayIso } from "@/lib/sources/sales-overview-model";
import { getAccount } from "@/lib/directory";
import { firstParam, parseDirectoryScope } from "@/lib/directory/params";

export const metadata: Metadata = { title: "Account" };

export default function AccountDetailPage({ params, searchParams }: PageProps<"/accounts/[id]">) {
  return (
    <Suspense fallback={<DirectoryLoading title="Account" />}>
      <AccountDetailResults params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function AccountDetailResults({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await connection();
  const { id } = await params;
  const input = await searchParams;
  const { scope } = parseDirectoryScope(input, new Date());
  const [result, radar, fresh, gaps] = await Promise.all([
    getAccount(id, scope),
    loadReorderSnapshot(todayIso()),
    loadNewCustomerSnapshot(todayIso()),
    loadPodGaps(todayIso()),
  ]);
  if (result.state === "redirect") redirect(result.to);
  const notice = stateNotice(result, "Account");
  if (notice) return notice;
  if (result.state !== "ready") return null;

  return (
    <AccountDetail
      data={result.data}
      input={input}
      canAddNote={activityWritesEnabled()}
      overdue={radar.state === "ready" ? overdueForAccount(radar.data, result.data.account.id) : []}
      newBadges={
        fresh.state === "ready" ? (
          <NewCustomerBadges {...accountBadgeView(fresh.data, result.data.account.id, result.data.account.isMultiLocation)} />
        ) : null
      }
      gaps={
        gaps.state === "ready" ? (
          <AccountGapsPanel
            snapshot={gaps.data}
            accountId={result.data.account.id}
            accountName={result.data.account.name}
            distributor={isGapExcludedIndustry(result.data.account.industryType)}
          />
        ) : null
      }
      activity={
        <Suspense
          fallback={
            <Panel title="Activity">
              <EmptyRows>Loading activity…</EmptyRows>
            </Panel>
          }
        >
          <ActivityPanel type="account" id={id} openKind={firstParam(input.activity)} />
        </Suspense>
      }
    />
  );
}
