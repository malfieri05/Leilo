import { Suspense } from "react";
import { connection } from "next/server";
import type { Metadata } from "next";
import { DirectoryLoading, stateNotice } from "@/components/directory/directory-ui";
import { PodGaps } from "@/components/pod-gaps/pod-gaps";
import { loadPodGaps } from "@/lib/pod-gaps/load";
import { gapView, parseGapFilters } from "@/lib/pod-gaps/model";
import { loadPartnerHrefs } from "@/lib/reorder/partner-links";
import { requireAdmin } from "@/lib/auth/admin";
import { todayIso } from "@/lib/sources/sales-overview-model";

export const metadata: Metadata = { title: "POD Gaps" };

export default function PodGapsPage({ searchParams }: PageProps<"/pod-gaps">) {
  return (
    <Suspense fallback={<DirectoryLoading title="POD Gaps" />}>
      <PodGapsResults searchParams={searchParams} />
    </Suspense>
  );
}

async function PodGapsResults({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  const input = await searchParams;
  const [result, partnerHrefs, admin] = await Promise.all([
    loadPodGaps(todayIso()),
    loadPartnerHrefs(),
    // Only shows a link; if the check itself fails, the page still loads without it.
    requireAdmin().then(
      (actor) => !("error" in actor),
      () => false,
    ),
  ]);
  const notice = stateNotice(result, "POD Gaps");
  if (notice) return notice;
  if (result.state !== "ready") return null;
  const { locations, ...snapshot } = result.data;
  const filters = parseGapFilters(input);
  const view = gapView({ ...snapshot, locations }, filters);
  return <PodGaps snapshot={snapshot} view={view} filters={filters} input={input} partnerHrefs={partnerHrefs} admin={admin} />;
}
