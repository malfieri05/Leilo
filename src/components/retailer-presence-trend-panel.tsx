"use client";

import { useState } from "react";
import { TrendTrackPanel } from "@/components/trend-track-panel";
import { SlideToggle } from "@/components/slide-toggle";
import type { AxisCeiling } from "@/components/revenue-trend-chart";
import type { TrendPoint } from "@/lib/sources/trend-buckets";

type Grain = "locations" | "accounts";

const DEFAULT_CAPTIONS: Record<Grain, string> = {
  locations:
    "Distinct HubSpot store companies with a Direct or through KEHE/DSD/UNFI order in each bucket. Distributor industries and KEHE/UNFI/DSD partner companies are excluded.",
  accounts:
    "Distinct HubSpot parent companies (or standalones with no parent) among those retailers in each bucket. A one-door store counts as one account and one location.",
};

export function RetailerPresenceTrendPanel({
  locations,
  accounts,
  periodLocations,
  periodAccounts,
  periodLabel,
  captions,
  title = "Retailers over time",
  accentColor,
  infoTip,
  axisCeiling,
}: {
  locations: TrendPoint[];
  accounts: TrendPoint[];
  periodLocations: number;
  periodAccounts: number;
  periodLabel: string;
  captions?: Partial<Record<Grain, string>>;
  title?: string;
  accentColor?: string;
  infoTip?: string;
  axisCeiling?: AxisCeiling;
}) {
  const [grain, setGrain] = useState<Grain>("locations");
  const points = grain === "locations" ? locations : accounts;
  const resolvedCaptions = { ...DEFAULT_CAPTIONS, ...captions };

  return (
    <TrendTrackPanel
      title={title}
      infoTip={infoTip}
      periodLabel={periodLabel}
      points={points}
      periodTotal={grain === "locations" ? periodLocations : periodAccounts}
      metric="count"
      valueColumn={grain === "locations" ? "Locations" : "Accounts"}
      caption={resolvedCaptions[grain] || undefined}
      emptyMessage={
        grain === "locations" ? "No ordering locations in this period." : "No ordering accounts in this period."
      }
      variant="refined"
      accentColor={accentColor}
      axisCeiling={axisCeiling}
      actionExtra={
        <SlideToggle
          label="Retailer presence grain"
          size="compact"
          value={grain}
          options={[
            { id: "locations", label: "Locations" },
            { id: "accounts", label: "Accounts" },
          ]}
          onChange={setGrain}
        />
      }
    />
  );
}
