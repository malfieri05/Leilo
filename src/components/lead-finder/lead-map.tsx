"use client";

import { useEffect, useRef, useState } from "react";
import type { LayerGroup, Map as LeafletMap } from "leaflet";
import { MapBaseToggle } from "@/components/map-base-toggle";
import type { LeadReport } from "@/lib/lead-finder/report";
import { webLink } from "@/lib/lead-finder/columns";
import { addMapBaseLayers, MAP_PIN_BORDER, MAP_PIN_PAST, MAP_PIN_STORE, type MapBaseMode } from "@/lib/leaflet/map-base-layers";
import { addMapViewResetControl } from "@/lib/leaflet/map-view-reset";
import "leaflet/dist/leaflet.css";

const LEAD_COLOR = "#d6f04a";
const MAYBE_COLOR = "#fbfaf7";

type Pin = { lat: number; lng: number; color: string; name: string; kind: string; lines: string[]; href?: string | null; website?: string | null };

export default function LeadMap({ report }: { report: LeadReport }) {
  const element = useRef<HTMLDivElement>(null);
  const base = useRef<ReturnType<typeof addMapBaseLayers> | null>(null);
  const [mode, setMode] = useState<MapBaseMode>("map");
  const shown = [
    { label: "New leads", color: LEAD_COLOR, count: report.leads.length },
    { label: "Current customers", color: MAP_PIN_STORE, count: report.customers.length },
    { label: "Win back", color: MAP_PIN_PAST, count: report.winBack.filter((row) => row.lat != null).length },
    { label: "Possible existing account", color: MAYBE_COLOR, count: report.possible.length },
  ].filter((item) => item.count);

  useEffect(() => {
    let map: LeafletMap | null = null;
    let group: LayerGroup | null = null;
    let gone = false;
    void (async () => {
      const mod = await import("leaflet");
      const L = mod.default ?? mod;
      if (gone || !element.current) return;
      map = L.map(element.current, { preferCanvas: true, scrollWheelZoom: false });
      const pins = pinsOf(report);
      const bounds = L.latLngBounds((report.leads.length ? pins.filter((pin) => pin.kind === "New lead") : pins).map((pin) => [pin.lat, pin.lng] as [number, number]));
      if (bounds.isValid()) map.fitBounds(bounds, { padding: [24, 24], maxZoom: 13 });
      else map.setView([39.5, -96], 4);
      const center = map.getCenter();
      base.current = addMapBaseLayers(L, map, "map");
      addMapViewResetControl(map, L, { center: [center.lat, center.lng], zoom: map.getZoom() });
      group = L.layerGroup().addTo(map);
      for (const pin of pins) {
        L.circleMarker([pin.lat, pin.lng], { radius: pin.kind === "New lead" ? 6 : 5, color: MAP_PIN_BORDER, weight: 1.5, fillColor: pin.color, fillOpacity: 1, bubblingMouseEvents: false })
          .bindPopup(() => popup(pin), { maxWidth: 280 })
          .addTo(group);
      }
    })();
    return () => {
      gone = true;
      group?.remove();
      map?.remove();
      base.current = null;
    };
  }, [report]);

  useEffect(() => base.current?.setMode(mode), [mode]);

  return (
    <section className="relative isolate z-0 h-[60vh] min-h-[420px] overflow-hidden rounded-2xl border border-line bg-paper">
      <div ref={element} className="store-map h-full w-full" aria-label="Map of leads and current customers" />
      <MapBaseToggle value={mode} onChange={setMode} />
      <ul aria-label="Pin colors" className="pointer-events-none absolute bottom-6 left-3 z-[500] space-y-1 rounded-xl border border-line bg-paper px-3 py-2 text-xs text-heading shadow">
        {shown.map((item) => (
          <li key={item.label} className="flex items-center gap-2">
            <span aria-hidden className="h-3 w-3 shrink-0 rounded-full border-2" style={{ backgroundColor: item.color, borderColor: MAP_PIN_BORDER }} />
            {item.label}
            <span className="tabular-nums text-muted">{item.count.toLocaleString()}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function pinsOf(report: LeadReport): Pin[] {
  const where = (row: { address: string | null; city: string | null }) => [row.address, row.city].filter(Boolean).join(", ");
  const near = (row: { customer: { name: string; miles: number } | null }) => (row.customer ? `${row.customer.miles} mi from ${row.customer.name}` : "");
  // Leads first, so the fewer customers sit on top of them.
  return [
    ...report.leads.map((row) => ({ lat: row.lat, lng: row.lng, color: LEAD_COLOR, name: row.name, kind: "New lead", lines: [where(row), row.phone ?? "", near(row)], website: row.website })),
    ...report.customers.map((row) => ({ ...row, color: MAP_PIN_STORE, kind: "Current customer", lines: [] })),
    ...report.winBack.flatMap((row) => (row.lat != null && row.lng != null ? [{ lat: row.lat, lng: row.lng, color: MAP_PIN_PAST, name: row.name, kind: "Win back", lines: [where(row)], href: row.href }] : [])),
    ...report.possible.map((row) => ({ lat: row.lat, lng: row.lng, color: MAYBE_COLOR, name: row.name, kind: "Possible existing account", lines: [where(row), `May be ${row.maybe?.name ?? "a HubSpot company"}`], href: row.maybe?.href })),
  ];
}

/** Built as elements, so text from the store data is never read as HTML. */
function popup(pin: Pin) {
  const box = document.createElement("div");
  box.className = "p-3 text-sm";
  const add = (tag: "p" | "a", text: string, className: string) => {
    const node = document.createElement(tag);
    node.textContent = text;
    node.className = className;
    box.append(node);
    return node;
  };
  add("p", pin.name, "font-semibold text-heading");
  add("p", pin.kind, "text-xs text-muted");
  for (const line of pin.lines) if (line) add("p", line, "text-xs");
  const link = pin.href ?? webLink(pin.website ?? null);
  if (link) {
    const node = add("a", pin.href ? "View location" : "Website", "text-xs text-link underline") as HTMLAnchorElement;
    node.href = link;
    if (!pin.href) {
      node.target = "_blank";
      node.rel = "noopener noreferrer";
    }
  }
  return box;
}
