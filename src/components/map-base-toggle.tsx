"use client";

import { SlideToggle } from "@/components/slide-toggle";
import { MAP_BASE_OPTIONS, type MapBaseMode } from "@/lib/leaflet/map-base-layers";

/** Satellite | Map switch that sits in the top-right corner of a map panel. */
export function MapBaseToggle({ value, onChange }: { value: MapBaseMode; onChange: (mode: MapBaseMode) => void }) {
  return (
    <div className="map-base-toggle absolute right-3 top-3 z-[1000]">
      <SlideToggle label="Map style" value={value} options={MAP_BASE_OPTIONS} onChange={onChange} size="compact" />
    </div>
  );
}
