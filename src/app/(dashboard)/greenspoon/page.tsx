import type { Metadata } from "next";
import { Panel } from "@/components/panel";

export const metadata: Metadata = { title: "Greenspoon" };

/** Placeholder until the page is planned (see docs/backlog.md). No data. */
export default function GreenspoonPage() {
  return (
    <Panel title="Greenspoon" csv={null}>
      <p className="text-sm text-muted">Coming soon.</p>
    </Panel>
  );
}
