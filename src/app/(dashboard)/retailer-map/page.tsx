import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { PageHead } from "@/components/page-head";
import { StoreMap } from "@/components/store-map";
import { storeLocatorActiveDays } from "@/lib/sources/locator/config";
import { loadStoreLocations } from "@/lib/store-locations";

export const metadata: Metadata = { title: "Retailer Map" };

export default function RetailerMapPage() {
  return (
    <Suspense fallback={<p className="text-sm text-muted">Loading map…</p>}>
      <RetailerMapBody />
    </Suspense>
  );
}

async function RetailerMapBody() {
  await connection();
  const orderActivityAsOf = new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" });
  const retail = await loadStoreLocations();
  return (
    <div className="flex flex-col gap-4">
      <PageHead>
        <Link href="/dsd-map" className="btn btn-secondary btn-sm">
          Open DSD Map
        </Link>
      </PageHead>
      <StoreMap
        locations={retail.locations}
        source={retail.source}
        syncedAt={retail.syncedAt}
        orderActivityAsOf={orderActivityAsOf}
        locatorActiveDays={storeLocatorActiveDays()}
      />
    </div>
  );
}
