"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { LatLngBounds, LayerGroup, Map as LeafletMap } from "leaflet";
import { SERIES_COLORS } from "@/components/analytics/chart-palette";
import { formatMoney } from "@/components/directory/format";
import {
  COUNTY_GEOJSON_URL,
  GEOJSON_URL,
  loadGeoJson,
  loadLeaflet,
  METRO_RADIUS_METERS,
} from "@/components/dsd-territory-map";
import { MapBaseToggle } from "@/components/map-base-toggle";
import { MapCardPanel } from "@/components/map-card-panel";
import { countyMatchKey, STATE_NAME_TO_CODE, stateFromFips } from "@/lib/dsd/territory-states";
import type { DistributorDetail } from "@/lib/directory/types";
import {
  addMapBaseLayers,
  addPinHalo,
  MAP_PIN_BORDER,
  MAP_PIN_RADIUS_SELECTED,
  type MapBaseMode,
} from "@/lib/leaflet/map-base-layers";
import { addMapViewResetControl, MAP_USA_DEFAULT_VIEW, type MapDefaultView } from "@/lib/leaflet/map-view-reset";
import "leaflet/dist/leaflet.css";

const TERRITORY_COLOR = SERIES_COLORS[0];
const STORE_COLOR = SERIES_COLORS[0];
const DISTRIBUTOR_COLOR = SERIES_COLORS[1];
const STORE_RADIUS = 5;
/** Territory shading, as on the DSD coverage map. */
const SHADE = { color: TERRITORY_COLOR, weight: 2, fillColor: TERRITORY_COLOR, fillOpacity: 0.28 };

type Props = {
  name: string;
  territory: DistributorDetail["territoryGeometry"];
  pin: DistributorDetail["pin"];
  stores: DistributorDetail["servedPins"];
};

/** One distributor's territory, its own pin, and the stores it serves. Opens zoomed to the territory. */
export function DistributorTerritoryMap({ name, territory, pin, stores }: Props) {
  const elementRef = useRef<HTMLDivElement>(null);
  const baseRef = useRef<ReturnType<typeof addMapBaseLayers> | null>(null);
  const [baseMode, setBaseMode] = useState<MapBaseMode>("satellite");
  // A clicked store's card shows in a fixed panel, not a popup, so it never pans or zooms the map.
  const [card, setCard] = useState<Store | null>(null);

  useEffect(() => {
    let cancelled = false;
    let map: LeafletMap | null = null;
    (async () => {
      const L = await loadLeaflet();
      if (cancelled || !elementRef.current) return;
      // The reset button reads this when clicked, so it returns to the fitted view.
      const home: MapDefaultView = { ...MAP_USA_DEFAULT_VIEW };
      map = L.map(elementRef.current, { preferCanvas: true, scrollWheelZoom: true, zoomSnap: 0.25 }).setView(home.center, home.zoom);
      baseRef.current = addMapBaseLayers(L, map, "satellite");
      addMapViewResetControl(map, L, home);

      const area = await drawTerritory(L, map, territory);
      if (cancelled) return;
      drawPins(L, map, { name, pin, stores }, setCard);

      const bounds = area?.isValid() ? area : L.latLngBounds(stores.map((store) => [store.lat, store.lng]));
      if (pin) bounds.extend([pin.lat, pin.lng]);
      if (!bounds.isValid()) return;
      map.invalidateSize();
      map.fitBounds(lower48Part(L, bounds), { padding: [24, 24], maxZoom: 10, animate: false });
      const center = map.getCenter();
      home.center = [center.lat, center.lng];
      home.zoom = map.getZoom();
    })();
    return () => {
      cancelled = true;
      baseRef.current = null;
      map?.remove();
    };
  }, [name, territory, pin, stores]);

  useEffect(() => {
    baseRef.current?.setMode(baseMode);
  }, [baseMode]);

  return (
    <div>
      <div className="relative @container">
        <section className="relative isolate z-0 h-[320px] overflow-hidden rounded-2xl border border-line bg-paper">
          <div ref={elementRef} className="store-map h-full w-full" aria-label={`Territory map for ${name}`} />
          <MapBaseToggle value={baseMode} onChange={setBaseMode} />
        </section>
        {card ? (
          <MapCardPanel label={card.name} onClose={() => setCard(null)}>
            <div className="px-4 py-3 pr-10 text-sm">
              <Link href={`/locations/${card.id}`} className="font-semibold text-heading hover:underline">
                {card.name}
              </Link>
              <p className="mt-1 text-xs text-muted">
                {card.state ? `${card.state} · ` : ""}
                {formatMoney(card.salesThrough)} through this distributor
              </p>
            </div>
          </MapCardPanel>
        ) : null}
      </div>
      <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted">
        {pin ? <MapKey color={DISTRIBUTOR_COLOR} label="Distributor" /> : null}
        {stores.length ? <MapKey color={STORE_COLOR} label="Served locations" /> : null}
      </ul>
    </div>
  );
}

/** The lower 48 states. A nationwide territory or one with Alaska, Hawaii or Puerto Rico pins opens on this. */
const LOWER_48 = { south: 24.4, west: -125, north: 49.5, east: -66.9 };

/**
 * The part of the view inside the lower 48, so far-off pins do not shrink the mainland. Pins outside stay on the
 * map, a zoom or pan away. A territory wholly outside the lower 48 keeps its own view.
 */
function lower48Part(L: Leaflet, bounds: LatLngBounds): LatLngBounds {
  const south = Math.max(bounds.getSouth(), LOWER_48.south);
  const north = Math.min(bounds.getNorth(), LOWER_48.north);
  const west = Math.max(bounds.getWest(), LOWER_48.west);
  const east = Math.min(bounds.getEast(), LOWER_48.east);
  if (south >= north || west >= east) return bounds;
  return L.latLngBounds([south, west], [north, east]);
}

function MapKey({ color, label }: { color: string; label: string }) {
  return (
    <li className="inline-flex items-center gap-1.5">
      <span aria-hidden className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: color }} />
      {label}
    </li>
  );
}

type Leaflet = Awaited<ReturnType<typeof loadLeaflet>>;

async function drawTerritory(L: Leaflet, map: LeafletMap, territory: Props["territory"]): Promise<LatLngBounds | null> {
  const bounds = L.latLngBounds([]);
  const shade = async (url: string, keep: (feature: GeoJSON.Feature) => boolean) => {
    try {
      const features = (await loadGeoJson(url)).features.filter(keep);
      // The page may have closed the map while the outlines loaded.
      if (!features.length || !map.getPane("overlayPane")) return;
      const collection: GeoJSON.FeatureCollection = { type: "FeatureCollection", features };
      bounds.extend(L.geoJSON(collection, { style: () => SHADE, interactive: false }).addTo(map).getBounds());
    } catch {
      // Outlines are optional. Pins and the territory text still show.
    }
  };
  if (territory.states.length) {
    await shade(GEOJSON_URL, (feature) =>
      territory.states.includes(STATE_NAME_TO_CODE[String(feature.properties?.name).toLowerCase()]),
    );
  }
  if (territory.counties.length) {
    const wanted = new Set(territory.counties.map((county) => countyMatchKey(county.state, county.name)));
    await shade(COUNTY_GEOJSON_URL, (feature) => {
      const state = stateFromFips(String(feature.properties?.STATE ?? ""));
      return Boolean(state && wanted.has(countyMatchKey(state, String(feature.properties?.NAME))));
    });
  }
  if (!map.getPane("overlayPane")) return null;
  for (const metro of territory.metros) {
    if (metro.lat == null || metro.lng == null) continue;
    const circle = L.circle([metro.lat, metro.lng], { ...SHADE, radius: METRO_RADIUS_METERS, interactive: false });
    bounds.extend(circle.addTo(map).getBounds());
  }
  return bounds;
}

type Store = Props["stores"][number];

function drawPins(
  L: Leaflet,
  map: LeafletMap,
  { name, pin, stores }: Pick<Props, "name" | "pin" | "stores">,
  onPick: (store: Store) => void,
) {
  const layer: LayerGroup = L.layerGroup().addTo(map);
  const border = { color: MAP_PIN_BORDER, fillOpacity: 1 };
  for (const store of stores) {
    L.circleMarker([store.lat, store.lng], { ...border, weight: 1, radius: STORE_RADIUS, fillColor: STORE_COLOR })
      .on("click", () => onPick(store))
      .bindTooltip(textNode(store.name))
      .addTo(layer);
  }
  if (!pin) return;
  addPinHalo(L, [pin.lat, pin.lng], MAP_PIN_RADIUS_SELECTED).addTo(layer);
  L.circleMarker([pin.lat, pin.lng], {
    ...border,
    weight: 2,
    radius: MAP_PIN_RADIUS_SELECTED,
    fillColor: DISTRIBUTOR_COLOR,
  })
    .bindTooltip(textNode(name))
    .addTo(layer);
}

/** Names come from HubSpot, so they go in as text, never as HTML. */
function textNode(text: string) {
  const element = document.createElement("span");
  element.textContent = text;
  return element;
}
