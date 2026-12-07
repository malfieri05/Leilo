import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { MapPageView } from "@/components/map-page-view";
import { loadDsdTerritoryMap } from "@/lib/dsd-territory-map-load";
import { loadStoreLocations } from "@/lib/store-locations";
import { storeLocatorActiveDays } from "@/lib/sources/locator/config";

export const metadata: Metadata = { title: "Map" };

export default function MapPage({
  searchParams,
}: {
  searchParams?: Promise<{ view?: string | string[] }>;
}) {
  return (
    <Suspense fallback={<p className="text-sm text-muted">Loading map…</p>}>
      <MapBody searchParams={searchParams} />
    </Suspense>
  );
}

async function MapBody({ searchParams }: { searchParams?: Promise<{ view?: string | string[] }> }) {
  await connection();
  const params = searchParams ? await searchParams : {};
  const raw = params.view;
  const view = (Array.isArray(raw) ? raw[0] : raw) === "dsd" ? "dsd" : "retail";
  const orderActivityAsOf = new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" });
  const [retail, dsd] = await Promise.all([
    view === "retail" ? loadStoreLocations() : Promise.resolve(null),
    view === "dsd" ? loadDsdTerritoryMap() : Promise.resolve(null),
  ]);
  return (
    <MapPageView
      retail={retail}
      dsd={dsd}
      view={view}
      orderActivityAsOf={orderActivityAsOf}
      locatorActiveDays={storeLocatorActiveDays()}
    />
  );
}
