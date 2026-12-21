import { Suspense } from "react";
import { connection } from "next/server";
import type { Metadata } from "next";
import { DirectoryLoading, stateNotice } from "@/components/directory/directory-ui";
import { ReorderRadar } from "@/components/reorder/reorder-radar";
import { loadReorderSnapshot } from "@/lib/reorder/load";
import { parseReorderFilters, reorderView } from "@/lib/reorder/model";
import { loadPartnerHrefs } from "@/lib/reorder/partner-links";
import { todayIso } from "@/lib/sources/sales-overview-model";

export const metadata: Metadata = { title: "Reorder Radar" };

export default function ReorderRadarPage({ searchParams }: PageProps<"/reorder-radar">) {
  return (
    <Suspense fallback={<DirectoryLoading title="Reorder Radar" />}>
      <ReorderResults searchParams={searchParams} />
    </Suspense>
  );
}

async function ReorderResults({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  const input = await searchParams;
  const [result, partnerHrefs] = await Promise.all([loadReorderSnapshot(todayIso()), loadPartnerHrefs()]);
  const notice = stateNotice(result, "Reorder Radar");
  if (notice) return notice;
  if (result.state !== "ready") return null;
  const { rows, ...snapshot } = result.data;
  const filters = parseReorderFilters(input);
  const view = reorderView({ rows }, filters);
  // A shared link can point past the last page once the data changes.
  filters.page = Math.min(filters.page, Math.max(1, Math.ceil(view.rows.length / filters.pageSize)));
  return <ReorderRadar snapshot={snapshot} view={view} filters={filters} input={input} partnerHrefs={partnerHrefs} />;
}
