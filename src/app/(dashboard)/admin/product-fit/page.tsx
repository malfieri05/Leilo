import { Suspense } from "react";
import { connection } from "next/server";
import type { Metadata } from "next";
import { DirectoryLoading } from "@/components/directory/directory-ui";
import { Panel } from "@/components/panel";
import { ProductFitPage } from "@/components/product-fit/product-fit-page";
import { requireAdmin } from "@/lib/auth/admin";
import { ensureSchema, getSql, leiloOrganizationId, publicError } from "@/lib/db";
import { loadPodGaps } from "@/lib/pod-gaps/load";
import { productFitGrid, productFitSheet, type ProductFitGrid } from "@/lib/product-fit/grid";
import { readFitLog, readFitState, type FitLogEntry, type FitState } from "@/lib/product-fit/store";
import { todayIso } from "@/lib/sources/sales-overview-model";

export const metadata: Metadata = { title: "Product Fit" };

export default function AdminProductFitPage() {
  return (
    <Suspense fallback={<DirectoryLoading title="Product Fit" />}>
      <ProductFitResults />
    </Suspense>
  );
}

async function ProductFitResults() {
  await connection();
  const actor = await requireAdmin();
  if ("error" in actor) {
    return (
      <Panel title="Not authorized" csv={false}>
        <p className="text-sm text-muted">{actor.error} Ask an admin if you need a Product Fit rule changed.</p>
      </Panel>
    );
  }
  const data = await loadProductFit();
  if ("message" in data) return <Problem message={data.message} />;
  const { state, log, grid } = data;
  return (
    <ProductFitPage
      grid={grid}
      sheet={productFitSheet(grid)}
      pending={state.version !== state.appliedVersion}
      appliedAt={state.appliedAt}
      appliedBy={state.appliedBy}
      log={log}
    />
  );
}

/** Only after the admin check. The grid shows the rules as edited now; POD Gaps uses the applied ones. */
async function loadProductFit(): Promise<{ message: string } | { state: FitState; log: FitLogEntry[]; grid: ProductFitGrid }> {
  const sql = getSql();
  if (!sql) return { message: "The database is not connected." };
  try {
    await ensureSchema();
    const organizationId = await leiloOrganizationId(sql);
    const [state, log] = await Promise.all([readFitState(sql, organizationId), readFitLog(sql, organizationId)]);
    const gaps = await loadPodGaps(todayIso(), state.config);
    if (gaps.state !== "ready") return { message: gaps.state === "error" ? gaps.message : "The database is not connected." };
    return { state, log, grid: productFitGrid(gaps.data) };
  } catch (error) {
    return { message: publicError(error) };
  }
}

function Problem({ message }: { message: string }) {
  return (
    <Panel title="Product Fit" csv={false}>
      <p className="text-sm text-hibiscus">{message}</p>
    </Panel>
  );
}
