"use client";

import { useState } from "react";
import { DsdTerritoryMap } from "@/components/dsd-territory-map";
import { StoreMap } from "@/components/store-map";
import { SlideToggle } from "@/components/slide-toggle";
import type { DsdTerritoryMapBundle } from "@/lib/dsd-territory-map";
import type { StoreLocationBundle } from "@/lib/store-locations";

type MapView = "retail" | "dsd";

export function MapPageView({
  retail,
  dsd,
  orderActivityAsOf,
}: {
  retail: StoreLocationBundle;
  dsd: DsdTerritoryMapBundle;
  orderActivityAsOf: string;
}) {
  const [view, setView] = useState<MapView>("retail");

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-line bg-paper px-4 py-3 sm:px-5 sm:py-4">
        <SlideToggle
          label="Map view"
          value={view}
          options={[
            { id: "retail", label: "Retail doors" },
            { id: "dsd", label: "DSD coverage" },
          ]}
          onChange={setView}
        />
      </div>

      {view === "retail" ? (
        <StoreMap
          locations={retail.locations}
          source={retail.source}
          syncedAt={retail.syncedAt}
          orderActivityAsOf={orderActivityAsOf}
        />
      ) : dsd.state === "ready" ? (
        <DsdTerritoryMap
          partners={dsd.partners}
          stateCoverage={dsd.stateCoverage}
          hubspotSyncedAt={dsd.hubspotSyncedAt}
        />
      ) : (
        <div className="rounded-2xl border border-line bg-paper px-4 py-8 text-sm text-muted">
          {dsd.state === "no-database"
            ? "Connect the database and sync HubSpot to show DSD territory coverage."
            : dsd.state === "error"
              ? dsd.message
              : "DSD coverage is unavailable."}
        </div>
      )}
    </div>
  );
}