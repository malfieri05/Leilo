import type { Metadata } from "next";
import { connection } from "next/server";
import { MapPageView } from "@/components/map-page-view";
import { loadDsdTerritoryMap } from "@/lib/dsd-territory-map";
import { loadStoreLocations } from "@/lib/store-locations";

export const metadata: Metadata = { title: "Map" };

export default function MapPage() {
  return (
    <MapBody />
  );
}

async function MapBody() {
  await connection();
  const [retail, dsd] = await Promise.all([loadStoreLocations(), loadDsdTerritoryMap()]);
  const orderActivityAsOf = new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" });
  return <MapPageView retail={retail} dsd={dsd} orderActivityAsOf={orderActivityAsOf} />;
}
