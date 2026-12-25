import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { PageHead } from "@/components/page-head";
import { StoreMap } from "@/components/store-map";
import { storeLocatorActiveDays } from "@/lib/sources/locator/config";
import { loadRetailerMap } from "@/lib/retailer-map-load";
import { parseRetailerMapFilters } from "@/lib/retailer-map-filters";
import { todayIso } from "@/lib/sources/sales-overview-model";

export const metadata: Metadata = { title: "Retailer Map" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default function RetailerMapPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<p className="text-sm text-muted">Loading map…</p>}>
      <RetailerMapBody searchParams={searchParams} />
    </Suspense>
  );
}

async function RetailerMapBody({ searchParams }: { searchParams: SearchParams }) {
  await connection();
  // Customer type and the 12-month revenue use the app's day (Pacific), like the Locations list. The 90/150/180-day
  // filter keeps its New York day, as before.
  const orderActivityAsOf = new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" });
  const [map, params] = await Promise.all([loadRetailerMap(todayIso()), searchParams]);
  return (
    <div className="flex flex-col gap-4">
      <PageHead>
        <Link href="/dsd-map" className="btn btn-secondary btn-sm">
          Open DSD Map
        </Link>
      </PageHead>
      {map.state === "ready" ? (
        <StoreMap
          locations={map.doors}
          untyped={map.untyped}
          syncedAt={map.hubspotSyncedAt}
          orderActivityAsOf={orderActivityAsOf}
          locatorActiveDays={storeLocatorActiveDays()}
          initialFilters={parseRetailerMapFilters(params)}
          initialQuery={typeof params.q === "string" ? params.q : ""}
        />
      ) : (
        <p className="text-sm text-muted">
          {map.state === "error" ? `The map could not load: ${map.message}` : "The database is not connected."}
        </p>
      )}
    </div>
  );
}
