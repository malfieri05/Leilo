import type { Metadata } from "next";
import { Panel } from "@/components/panel";

export const metadata: Metadata = { title: "Goals" };

/** Placeholder until the 2027 goals are set (backlog item 12). No data. */
export default function GoalsPage() {
  return (
    <Panel title="2027 goals" csv={null}>
      <p className="text-sm text-muted">2027 goals coming soon.</p>
    </Panel>
  );
}
