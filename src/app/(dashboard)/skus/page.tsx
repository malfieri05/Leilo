import { Suspense } from "react";
import { connection } from "next/server";
import type { Metadata } from "next";
import { Panel } from "@/components/panel";
import { SkusView } from "@/components/skus-view";
import { loadSkuCatalog } from "@/lib/sources/sku-overview";

export const metadata: Metadata = { title: "SKU info" };

export default function SkusPage({ searchParams }: PageProps<"/skus">) {
  return (
    <Suspense fallback={<Panel title="SKU list"><p className="text-sm text-muted">Loading the master list.</p></Panel>}>
      <SkusFrame searchParams={searchParams} />
    </Suspense>
  );
}

async function SkusFrame({ searchParams }: { searchParams: PageProps<"/skus">["searchParams"] }) {
  await connection();
  const q = (await searchParams).q;
  const initialSearch = (Array.isArray(q) ? q[0] : q)?.slice(0, 100) ?? "";
  const report = await loadSkuCatalog();
  if (report.state === "no-database") {
    return (
      <Panel title="Database">
        <p className="text-sm text-muted">Add DATABASE_URL to load the master list.</p>
      </Panel>
    );
  }
  if (report.state === "error") {
    return (
      <Panel title="Could not load SKUs">
        <p className="text-sm text-muted">{report.message}</p>
      </Panel>
    );
  }
  return <SkusView report={report} initialSearch={initialSearch} />;
}
