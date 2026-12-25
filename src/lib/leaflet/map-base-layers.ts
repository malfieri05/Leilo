import type { CircleMarker, LatLngExpression, Map as LeafletMap, TileLayer } from "leaflet";

type LeafletModule = typeof import("leaflet");

export type MapBaseMode = "satellite" | "map";

export const MAP_BASE_OPTIONS: { id: MapBaseMode; label: string }[] = [
  { id: "satellite", label: "Satellite" },
  { id: "map", label: "Map" },
];

/** Pin size, border and ring. Outer size = 2 * (radius + weight / 2). */
export const MAP_PIN_BORDER = "#0f172a";
/** Past customers on the Retailer Map. Far from the sky pins in hue and in lightness, on satellite and street maps. */
export const MAP_PIN_PAST = "#e2562f";
export const MAP_PIN_STORE = "#57c3ee";
export const MAP_PIN_RING = "#fbfaf7";
export const MAP_PIN_RADIUS = 6; // 12px fill + 2px border = 14px
export const MAP_PIN_RADIUS_SELECTED = 9;
export const MAP_PIN_WEIGHT = 2;
const RING_WIDTH = 2;

/**
 * Esri World Imagery with a transparent place-name overlay, or the plain OpenStreetMap street map.
 * Only the visible base layer is attached, so the other one never loads tiles.
 */
export function addMapBaseLayers(L: LeafletModule, map: LeafletMap, initial: MapBaseMode = "satellite") {
  const imagery = L.tileLayer(
    "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    {
      attribution: "Tiles &copy; Esri &mdash; Source: Esri, Maxar, Earthstar Geographics, and the GIS User Community",
      maxZoom: 19,
    },
  );
  const places = L.tileLayer(
    "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}",
    { maxZoom: 19 },
  );
  const streets = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    maxZoom: 19,
  });

  const groups: Record<MapBaseMode, TileLayer[]> = { satellite: [imagery, places], map: [streets] };
  let current: MapBaseMode | null = null;

  function setMode(mode: MapBaseMode) {
    if (mode === current) return;
    if (current) for (const layer of groups[current]) layer.remove();
    for (const layer of groups[mode]) {
      layer.addTo(map);
      layer.bringToBack();
    }
    // Imagery first, place names above it.
    if (mode === "satellite") places.bringToFront();
    current = mode;
    map.getContainer().dataset.base = mode;
  }

  setMode(initial);
  return { setMode };
}

/** Cream ring drawn under a pin. Not interactive. */
export function addPinHalo(L: LeafletModule, latlng: LatLngExpression, radius: number): CircleMarker {
  return L.circleMarker(latlng, {
    radius: radius + MAP_PIN_WEIGHT / 2 + RING_WIDTH,
    stroke: false,
    fillColor: MAP_PIN_RING,
    fillOpacity: 1,
    interactive: false,
  });
}

export function haloRadius(radius: number) {
  return radius + MAP_PIN_WEIGHT / 2 + RING_WIDTH;
}
