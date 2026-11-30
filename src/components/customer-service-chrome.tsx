"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { SlideToggle } from "@/components/slide-toggle";

export type CustomerServicePipeline = "dtc" | "b2b";

export function CustomerServiceChromeLive({
  pipelineLabels,
}: {
  pipelineLabels: { dtc: string; b2b: string };
}) {
  const search = useSearchParams();
  const router = useRouter();
  const pipeline = search.get("pipeline") === "b2b" ? "b2b" : "dtc";

  return (
    <div className="rounded-2xl border border-line bg-paper px-4 py-3 sm:px-5 sm:py-4">
      <SlideToggle<CustomerServicePipeline>
        label="Ticket pipeline"
        value={pipeline}
        options={[
          { id: "dtc", label: pipelineLabels.dtc },
          { id: "b2b", label: pipelineLabels.b2b },
        ]}
        onChange={(next) => {
          const params = new URLSearchParams(search.toString());
          if (next === "dtc") params.delete("pipeline");
          else params.set("pipeline", "b2b");
          const query = params.toString();
          router.push(query ? `/customer-service?${query}` : "/customer-service");
        }}
      />
    </div>
  );
}