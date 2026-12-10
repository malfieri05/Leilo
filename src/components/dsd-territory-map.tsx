"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { GeoJSON, LayerGroup, Map as LeafletMap } from "leaflet";
import { InfoTip } from "@/components/info-tip";
import { coverageLine, dsdPartnerPopupHtml, type DsdTerritoryPartner } from "@/lib/dsd-territory-map";
import { countyMatchKey, stateFromFips, STATE_NAME_TO_CODE } from "@/lib/dsd/territory-states";
import { addMapViewResetControl, MAP_USA_DEFAULT_VIEW } from "@/lib/leaflet/map-view-reset";
import "leaflet/dist/leaflet.css";

const { center: USA_CENTER, zoom: USA_ZOOM } = MAP_USA_DEFAULT_VIEW;
const GEOJSON_URL = "https://raw.githubusercontent.com/PublicaMundi/MappingAPI/master/data/geojson/us-states.json";
const COUNTY_GEOJSON_URL = "https://raw.githubusercontent.com/plotly/datasets/master/geojson-counties-fips.json";
// shortcut: fixed 40-mile radius, replace when a real metro boundary is needed
const METRO_RADIUS_METERS = 40 * 1609.344;

type GeoCollection = { type: "FeatureCollection"; features: GeoJSON.Feature[] };

const geoCache = new Map<string, Promise<GeoCollection>>();

function loadGeoJson(url: string) {
  let pending = geoCache.get(url);
  if (!pending) {
    pending = fetch(url).then(async (response) => {
      if (!response.ok) throw new Error(`map data ${response.status}`);
      return response.json() as Promise<GeoCollection>;
    });
    pending.catch(() => geoCache.delete(url));
    geoCache.set(url, pending);
  }
  return pending;
}

async function loadLeaflet() {
  const mod = await import("leaflet");
  return mod.default ?? mod;
}

export function DsdTerritoryMap({
  partners,
  stateCoverage,
  hubspotSyncedAt,
  embedded = false,
}: {
  partners: DsdTerritoryPartner[];
  stateCoverage: Record<string, string[]>;
  hubspotSyncedAt: string | null;
  /** Tighter layout for the Sales → DSD tab (full map page keeps the default). */
  embedded?: boolean;
}) {
  const panelHeight = embedded ? "h-[44vh] min-h-[320px]" : "h-[70vh] min-h-[520px]";
  const mapElementRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const stateLayerRef = useRef<GeoJSON | null>(null);
  const countyLayerRef = useRef<GeoJSON | null>(null);
  const markerLayerRef = useRef<LayerGroup | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return partners;
    return partners.filter(
      (partner) =>
        partner.name.toLowerCase().includes(needle) ||
        partner.states.some((code) => code.toLowerCase().includes(needle)) ||
        partner.counties.some((county) => `${county.name} ${county.state}`.toLowerCase().includes(needle)) ||
        partner.metros.some((metro) => metro.place.toLowerCase().includes(needle)),
    );
  }, [partners, query]);

  const partnerById = useMemo(() => new Map(partners.map((row) => [row.id, row])), [partners]);

  const help = `The map includes HubSpot companies whose Industry Type is Regional Distributor, Independent Distributor, or Smoke Shop Cash and Carry/Distributor, and whose Type is Active Distributor. Each pin is the Census match for that company’s HubSpot street, city, state, and postal code. A company with no match stays in the list and is not pinned. Distributor Territory shades a whole state, the named counties, or a circle around a greater-city area. Click a pin for sales to, sales through, retailer count, and SKUs carried. HubSpot ${
    hubspotSyncedAt ? `synced ${formatWhen(hubspotSyncedAt)}` : "not synced recently"
  }. Re-sync HubSpot on Sources after updating territories.`;

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const L = await loadLeaflet();
      if (cancelled || !mapElementRef.current) return;
      const map = L.map(mapElementRef.current, { preferCanvas: true, scrollWheelZoom: true }).setView(
        USA_CENTER,
        USA_ZOOM,
      );
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
        maxZoom: 19,
      }).addTo(map);
      addMapViewResetControl(map, L);
      mapRef.current = map;
      setMapReady(true);
      requestAnimationFrame(() => map.invalidateSize());
    })();
    return () => {
      cancelled = true;
      stateLayerRef.current?.remove();
      countyLayerRef.current?.remove();
      markerLayerRef.current?.remove();
      mapRef.current?.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map) return;
    let cancelled = false;

    (async () => {
      const L = await loadLeaflet();
      if (cancelled) return;

      stateLayerRef.current?.remove();
      countyLayerRef.current?.remove();
      markerLayerRef.current?.remove();

      const collection = await loadGeoJson(GEOJSON_URL);
      if (cancelled) return;
      const partnerByState = buildPartnerByState(filtered, stateCoverage);
      const geo = L.geoJSON(collection, {
        style: (feature) => styleForState(feature, partnerByState, partnerById),
      }).addTo(map);
      stateLayerRef.current = geo;

      if (filtered.some((partner) => partner.counties.length > 0)) {
        try {
          const counties = await loadGeoJson(COUNTY_GEOJSON_URL);
          if (cancelled) return;
          const owners = countyOwners(filtered);
          const features = counties.features.filter((feature) => {
            const state = stateFromFips(feature.properties?.STATE);
            const name = feature.properties?.NAME;
            return Boolean(state && name && owners.has(countyMatchKey(state, name)));
          });
          if (features.length) {
            countyLayerRef.current = L.geoJSON({ type: "FeatureCollection", features } as GeoJSON.GeoJsonObject, {
              style: (feature) => styleForCounty(feature, owners),
            }).addTo(map);
          }
        } catch {
          // A missing county file leaves those names in the popup.
        }
      }

      const markers = L.layerGroup().addTo(map);
      markerLayerRef.current = markers;
      for (const partner of filtered) {
        for (const metro of partner.metros) {
          if (metro.lat == null || metro.lng == null) continue;
          L.circle([metro.lat, metro.lng], {
            radius: METRO_RADIUS_METERS,
            color: partner.color,
            weight: 1,
            fillColor: partner.color,
            fillOpacity: 0.22,
          }).addTo(markers);
        }
        if (partner.lat == null || partner.lng == null) continue;
        const marker = L.circleMarker([partner.lat, partner.lng], {
          radius: partner.id === selectedId ? 9 : 6,
          color: "#0f172a",
          weight: partner.id === selectedId ? 2 : 1,
          fillColor: partner.color,
          fillOpacity: 0.95,
        });
        marker.bindPopup(dsdPartnerPopupHtml(partner), {
          maxWidth: 560,
          minWidth: 536,
          className: "door-popup-wrapper door-popup-wrapper--wide",
        });
        marker.on("click", () => setSelectedId(partner.id));
        marker.addTo(markers);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [filtered, mapReady, partnerById, selectedId, stateCoverage]);

  return (
    <div className="space-y-4">
      {embedded ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-muted">
            Pins are Regional, Independent, or Smoke Shop Cash and Carry distributors whose Type is Active Distributor.
            Each pin uses that company’s HubSpot street address. Distributor Territory shades a state, named counties, or a greater-city area.{" "}
            {partners.length.toLocaleString()} partner{partners.length === 1 ? "" : "s"} ·{" "}
            {Object.keys(stateCoverage).length.toLocaleString()} states.
          </p>
          <InfoTip text={help} />
        </div>
      ) : (
        <div className="rounded-2xl border border-line bg-paper px-4 py-3 sm:px-5 sm:py-4">
          <div className="flex items-center gap-2">
            <p className="text-xs uppercase tracking-[0.14em] text-muted">DSD coverage</p>
            <InfoTip text={help} />
          </div>
          <p className="mt-2 text-xs text-muted">
            {partners.length.toLocaleString()} DSD partner{partners.length === 1 ? "" : "s"} ·{" "}
            {Object.keys(stateCoverage).length.toLocaleString()} states touched
          </p>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
        <aside className={`order-2 flex ${panelHeight} flex-col rounded-2xl border border-line bg-paper lg:order-1`}>
          <div className="shrink-0 space-y-3 border-b border-line px-4 py-3">
            <h2 className="font-display text-xl text-heading">DSD partners</h2>
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Partner, state, or county"
              className="w-full rounded-lg border border-line bg-foam px-3 py-2 text-sm outline-none focus:border-lagoon"
            />
          </div>
          <ul className="min-h-0 flex-1 overflow-y-auto">
            {filtered.map((partner, index) => (
              <li key={`${partner.id}-${index}`} className="border-b border-line last:border-b-0">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedId(partner.id);
                    if (partner.lat == null || partner.lng == null) return;
                    mapRef.current?.flyTo([partner.lat, partner.lng], 11, { duration: 0.45 });
                  }}
                  className={`w-full px-4 py-3 text-left ${partner.id === selectedId ? "bg-lime/40" : "hover:bg-foam"}`}
                >
                  <span className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: partner.color }} />
                    <span className="text-sm font-medium">{partner.name}</span>
                  </span>
                  {partner.lat == null ? (
                    <span className="mt-0.5 block text-xs text-muted">
                      {partner.geocodeQuery ? "Street not geocoded yet" : "No HubSpot street address"}
                    </span>
                  ) : null}
                  {partner.id === selectedId ? (
                    <span className="mt-0.5 block text-xs text-muted">
                      {coverageLine(partner)}
                      {partner.industryWarning ? " · Industry Type missing" : ""}
                    </span>
                  ) : null}
                </button>
              </li>
            ))}
          </ul>
        </aside>

        <section className={`relative isolate z-0 order-1 ${panelHeight} overflow-hidden rounded-2xl border border-line bg-paper lg:order-2`}>
          <div ref={mapElementRef} className="store-map h-full w-full" aria-label="DSD territory coverage map" />
        </section>
      </div>
    </div>
  );
}

function buildPartnerByState(partners: DsdTerritoryPartner[], coverage: Record<string, string[]>) {
  const primary = new Map<string, DsdTerritoryPartner>();
  for (const partner of partners) {
    for (const code of partner.states) {
      if (!primary.has(code)) primary.set(code, partner);
    }
  }
  const names = coverage;
  return { primary, names };
}

function countyOwners(partners: DsdTerritoryPartner[]) {
  const owners = new Map<string, DsdTerritoryPartner[]>();
  for (const partner of partners) {
    for (const county of partner.counties) {
      const key = countyMatchKey(county.state, county.name);
      const list = owners.get(key) ?? [];
      list.push(partner);
      owners.set(key, list);
    }
  }
  return owners;
}

function styleForCounty(feature: GeoJSON.Feature | undefined, owners: ReturnType<typeof countyOwners>) {
  const state = stateFromFips(typeof feature?.properties?.STATE === "string" ? feature.properties.STATE : null);
  const name = typeof feature?.properties?.NAME === "string" ? feature.properties.NAME : "";
  const list = state && name ? owners.get(countyMatchKey(state, name)) : undefined;
  const partner = list?.[0];
  return {
    color: partner?.color ?? "#64748b",
    weight: 1,
    fillColor: partner?.color ?? "#e2e8f0",
    fillOpacity: list && list.length > 1 ? 0.28 : 0.5,
  };
}

function styleForState(
  feature: GeoJSON.Feature | undefined,
  partnerByState: ReturnType<typeof buildPartnerByState>,
  _partnerById: Map<string, DsdTerritoryPartner>,
) {
  const name = feature?.properties?.name;
  const abbrev = typeof name === "string" ? STATE_NAME_TO_CODE[name.toLowerCase()] : undefined;
  const partner = abbrev ? partnerByState.primary.get(abbrev) : undefined;
  const shared = abbrev ? (partnerByState.names[abbrev]?.length ?? 0) > 1 : false;
  return {
    color: "#64748b",
    weight: 1,
    fillColor: partner?.color ?? "#e2e8f0",
    fillOpacity: partner ? (shared ? 0.28 : 0.42) : 0.06,
  };
}

function formatWhen(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", year: "numeric" });
}