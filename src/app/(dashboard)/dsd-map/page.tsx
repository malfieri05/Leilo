import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { DsdTerritoryMap } from "@/components/dsd-territory-map";
import { PageHead } from "@/components/page-head";
import { loadDsdTerritoryMap } from "@/lib/dsd-territory-map-load";

export const metadata: Metadata = { title: "DSD Map" };

export default function DsdMapPage() {
  return (
    <Suspense fallback={<p className="text-sm text-muted">Loading map…</p>}>
      <DsdMapBody />
    </Suspense>
  );
}

async function DsdMapBody() {
  await connection();
  const dsd = await loadDsdTerritoryMap();
  return (
    <div className="flex flex-col gap-4">
      <PageHead>
        <Link href="/retailer-map" className="btn btn-secondary btn-sm">
          Open Retailer Map
        </Link>
      </PageHead>
      {dsd.state === "ready" ? (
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
