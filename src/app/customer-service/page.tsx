import { Suspense } from "react";
import { connection } from "next/server";
import type { Metadata } from "next";
import { CustomerServiceChromeLive } from "@/components/customer-service-chrome";
import { CustomerServiceView } from "@/components/customer-service-view";
import { Panel } from "@/components/panel";
import { ResultsFade } from "@/components/results-fade";
import { loadCustomerServiceBoard } from "@/lib/sources/customer-service-overview";

export const metadata: Metadata = { title: "Customer service" };

const defaultPipelineLabels = { dtc: "DTC Support", b2b: "B2B Support" };

export default function CustomerServicePage({ searchParams }: PageProps<"/customer-service">) {
  return (
  <>
      <Suspense
        fallback={
          <div className="rounded-2xl border border-line bg-paper px-5 py-4">
            <p className="text-sm text-muted">Loading pipelines</p>
          </div>
        }
      >
        <PipelineChrome />
      </Suspense>
      <ResultsFade>
        <Suspense fallback={<CustomerServiceFallback />}>
          <CustomerServiceResults searchParams={searchParams} />
        </Suspense>
      </ResultsFade>
    </>
  );
}

async function PipelineChrome() {
  await connection();
  const [dtc, b2b] = await Promise.all([loadCustomerServiceBoard("dtc"), loadCustomerServiceBoard("b2b")]);
  const labels = {
    dtc: dtc.state === "ready" ? dtc.pipelineLabel : defaultPipelineLabels.dtc,
    b2b: b2b.state === "ready" ? b2b.pipelineLabel : defaultPipelineLabels.b2b,
  };
  return <CustomerServiceChromeLive pipelineLabels={labels} />;
}

async function CustomerServiceResults({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await connection();
  const raw = await searchParams;
  const pipeline = raw.pipeline === "b2b" ? "b2b" : "dtc";
  const board = await loadCustomerServiceBoard(pipeline);

  if (board.state === "no-database") {
    return (
      <Panel title="Customer service">
        <p className="text-sm text-muted">Add DATABASE_URL to load HubSpot tickets.</p>
      </Panel>
    );
  }
  if (board.state === "error") {
    return (
      <Panel title="Customer service">
        <p className="text-sm text-hibiscus">{board.message}</p>
      </Panel>
    );
  }
  if (board.state === "empty") {
    return (
      <Panel title="Customer service">
        <p className="text-sm text-muted">{board.message}</p>
        {board.syncNote ? <p className="mt-3 text-sm text-ink">{board.syncNote}</p> : null}
      </Panel>
    );
  }
  return <CustomerServiceView board={board} />;
}

function CustomerServiceFallback() {
  return (
    <div className="flex gap-3 overflow-hidden">
      {["New", "Waiting on contact", "Waiting on us", "Closed"].map((stage) => (
        <div
          key={stage}
          className="h-64 w-72 shrink-0 rounded-xl border border-line bg-[#f0f1f5] px-3 py-4 text-sm text-muted"
        >
          {stage}
        </div>
      ))}
    </div>
  );
}
