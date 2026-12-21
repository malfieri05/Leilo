"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { PageHead } from "@/components/page-head";
import { SlideToggle } from "@/components/slide-toggle";

export type CustomerServicePipeline = "dtc" | "b2b";

export function CustomerServiceChromeLive({
  pipelineLabels,
}: {
  pipelineLabels: { dtc: string; b2b: string };
}) {
  const search = useSearchParams();
  const router = useRouter();
  const pipeline: CustomerServicePipeline = search.get("pipeline") === "dtc" ? "dtc" : "b2b";

  return (
    <PageHead>
      <SlideToggle<CustomerServicePipeline>
        label="Ticket pipeline"
        value={pipeline}
        options={[
          { id: "b2b", label: pipelineLabels.b2b },
          { id: "dtc", label: pipelineLabels.dtc },
        ]}
        onChange={(next) => {
          const params = new URLSearchParams(search.toString());
          if (next === "b2b") params.delete("pipeline");
          else params.set("pipeline", "dtc");
          const query = params.toString();
          router.push(query ? `/customer-service?${query}` : "/customer-service");
        }}
      />
    </PageHead>
  );
}