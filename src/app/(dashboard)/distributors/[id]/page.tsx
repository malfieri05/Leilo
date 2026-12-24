import { Suspense } from "react";
import { connection } from "next/server";
import type { Metadata } from "next";
import { ActivityPanel } from "@/components/activity/activity-panel";
import { DirectoryLoading, EmptyRows, stateNotice } from "@/components/directory/directory-ui";
import { DistributorDetail } from "@/components/directory/distributor-detail";
import { Panel } from "@/components/panel";
import { activityWritesEnabled } from "@/lib/activity/write";
import { getDistributor } from "@/lib/directory";
import { firstParam, parseDirectoryScope } from "@/lib/directory/params";
import { fillInventoryHref } from "@/lib/sales-channel";
import { todayIso } from "@/lib/sources/sales-overview-model";
import { loadWeeksOfSupply } from "@/lib/supply/load";

export const metadata: Metadata = { title: "Distributor" };

export default function DistributorDetailPage({ params, searchParams }: PageProps<"/distributors/[id]">) {
  return (
    <Suspense fallback={<DirectoryLoading title="Distributor" />}>
      <DistributorDetailResults params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function DistributorDetailResults({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await connection();
  const { id } = await params;
  const input = await searchParams;
  const { scope, query } = parseDirectoryScope(input, new Date());
  const [result, supply] = await Promise.all([getDistributor(id, scope), loadWeeksOfSupply(todayIso())]);
  const notice = stateNotice(result, "Distributor");
  if (notice) return notice;
  if (result.state !== "ready") return null;

  return (
    <DistributorDetail
      data={result.data}
      input={input}
      fillHref={`${fillInventoryHref(query)}#kehe-fill`}
      canAddNote={activityWritesEnabled()}
      supply={supply.state === "ready" ? supply.data.rows : undefined}
      activity={
        <Suspense
          fallback={
            <Panel title="Activity">
              <EmptyRows>Loading activity…</EmptyRows>
            </Panel>
          }
        >
          <ActivityPanel type="distributor" id={id} openKind={firstParam(input.activity)} />
        </Suspense>
      }
    />
  );
}
