"use client";

import { useRouter } from "next/navigation";
import { DsdTerritoryMap } from "@/components/dsd-territory-map";
import { StoreMap } from "@/components/store-map";
import { SlideToggle } from "@/components/slide-toggle";
import type { DsdTerritoryMapBundle } from "@/lib/dsd-territory-map";
import type { StoreLocationBundle } from "@/lib/store-location-types";

type MapView = "retail" | "dsd";

export function MapPageView({
  retail,
  dsd,
  view,
  orderActivityAsOf,
  locatorActiveDays,
}: {
  retail: StoreLocationBundle | null;
  dsd: DsdTerritoryMapBundle | null;
  view: MapView;
  orderActivityAsOf: string;
  locatorActiveDays: number;
}) {
  const router = useRouter();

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
          onChange={(next) => {
            const value = next === "dsd" ? "dsd" : "retail";
            router.push(value === "dsd" ? "/map?view=dsd" : "/map");
          }}
        />
      </div>

      {view === "retail" && retail ? (
        <StoreMap
          locations={retail.locations}
          source={retail.source}
          syncedAt={retail.syncedAt}
          orderActivityAsOf={orderActivityAsOf}
          locatorActiveDays={locatorActiveDays}
        />
      ) : null}
      {view === "dsd" && dsd?.state === "ready" ? (
        <DsdTerritoryMap
          partners={dsd.partners}
          stateCoverage={dsd.stateCoverage}
          hubspotSyncedAt={dsd.hubspotSyncedAt}
        />
      ) : null}
      {view === "dsd" && dsd && dsd.state !== "ready" ? (
        <div className="rounded-2xl border border-line bg-paper px-4 py-8 text-sm text-muted">
          {dsd.state === "no-database"
            ? "Connect the database and sync HubSpot to show DSD territory coverage."
            : dsd.state === "error"
              ? dsd.message
              : "DSD coverage is unavailable."}
        </div>
      ) : null}
    </div>
  );
}
