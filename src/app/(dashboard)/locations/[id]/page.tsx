import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { ActivityPanel } from "@/components/activity/activity-panel";
import { DirectoryLoading, EmptyRows, stateNotice } from "@/components/directory/directory-ui";
import { LocationDetail } from "@/components/directory/location-detail";
import { Panel } from "@/components/panel";
import { activityWritesEnabled } from "@/lib/activity/write";
import { loadReorderSnapshot } from "@/lib/reorder/load";
import { isOverdue } from "@/lib/reorder/model";
import { todayIso } from "@/lib/sources/sales-overview-model";
import { getLocation } from "@/lib/directory";
import { firstParam, parseDirectoryScope } from "@/lib/directory/params";
import { fillStoreHref } from "@/lib/sales-channel";

export const metadata: Metadata = { title: "Location" };

export default function LocationDetailPage({ params, searchParams }: PageProps<"/locations/[id]">) {
  return (
    <Suspense fallback={<DirectoryLoading title="Location" />}>
      <LocationDetailResults params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function LocationDetailResults({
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
  const [result, radar] = await Promise.all([getLocation(id, scope), loadReorderSnapshot(todayIso())]);
  if (result.state === "redirect") redirect(result.to);
  const notice = stateNotice(result, "Location");
  if (notice) return notice;
  if (result.state !== "ready") return null;

  return (
    <LocationDetail
      data={result.data}
      input={input}
      fillHref={fillStoreHref(query, result.data.location.id)}
      canAddNote={activityWritesEnabled()}
      overdue={radar.state === "ready" ? radar.data.rows.filter((row) => row.id === result.data.location.id && isOverdue(row)) : []}
      activity={
        <Suspense
          fallback={
            <Panel title="Activity">
              <EmptyRows>Loading activity…</EmptyRows>
            </Panel>
          }
        >
          <ActivityPanel type="location" id={id} openKind={firstParam(input.activity)} />
        </Suspense>
      }
    />
  );
}
