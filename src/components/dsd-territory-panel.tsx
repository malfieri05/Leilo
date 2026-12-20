"use client";

import Link from "next/link";
import { Panel } from "@/components/panel";
import { DsdTerritoryMap } from "@/components/dsd-territory-map";
import { DSD_TERRITORY_TIP } from "@/lib/sales-card-info";
import type { DsdTerritoryMapBundle } from "@/lib/dsd-territory-map";

export function DsdTerritoryPanel({ territory }: { territory: Extract<DsdTerritoryMapBundle, { state: "ready" }> }) {
  return (
    <Panel
      title="DSD territory coverage"
      infoTip={DSD_TERRITORY_TIP}
      action={
        <Link href="/map" className="text-xs font-semibold uppercase tracking-[0.08em] text-link underline-offset-2 hover:underline">
          Full map
        </Link>
      }
    >
      <DsdTerritoryMap
        partners={territory.partners}
        stateCoverage={territory.stateCoverage}
        hubspotSyncedAt={territory.hubspotSyncedAt}
        embedded
      />
    </Panel>
  );
}

export function DsdTerritoryPlaceholder({
  state,
  message,
}: {
  state: "no-database" | "error";
  message?: string;
}) {
  return (
    <Panel title="DSD territory coverage" infoTip={DSD_TERRITORY_TIP}>
      {state === "no-database" ? (
        <p className="text-sm text-muted">Connect the database and sync HubSpot on Sources to show coverage.</p>
      ) : (
        <p className="text-sm text-hibiscus">{message}</p>
      )}
    </Panel>
  );
}