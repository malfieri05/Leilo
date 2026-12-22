"use client";

import { useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent } from "react";
import { useRouter } from "next/navigation";
import type { CircleMarker, GeoJSON, Layer, LayerGroup, Map as LeafletMap } from "leaflet";
import { InfoTip } from "@/components/info-tip";
import { MapCardPanel } from "@/components/map-card-panel";
import { coverageLine, dsdPartnerPopupHtml, type DsdTerritoryPartner } from "@/lib/dsd-territory-map";
import { countyMatchKey, stateFromFips, STATE_NAME_TO_CODE } from "@/lib/dsd/territory-states";
import { MapBaseToggle } from "@/components/map-base-toggle";
import {
  addMapBaseLayers,
  addPinHalo,
  haloRadius,
  MAP_PIN_BORDER,
  MAP_PIN_RADIUS,
  MAP_PIN_RADIUS_SELECTED,
  type MapBaseMode,
} from "@/lib/leaflet/map-base-layers";
import { addMapViewResetControl, MAP_USA_DEFAULT_VIEW } from "@/lib/leaflet/map-view-reset";
import { restoredView, saveView } from "@/lib/view-restore";
import "leaflet/dist/leaflet.css";

const { center: USA_CENTER, zoom: USA_ZOOM } = MAP_USA_DEFAULT_VIEW;
export const GEOJSON_URL = "https://raw.githubusercontent.com/PublicaMundi/MappingAPI/master/data/geojson/us-states.json";
export const COUNTY_GEOJSON_URL = "https://raw.githubusercontent.com/plotly/datasets/master/geojson-counties-fips.json";
// shortcut: fixed 40-mile radius, replace when a real metro boundary is needed
export const METRO_RADIUS_METERS = 40 * 1609.344;
const PIN_RADIUS = MAP_PIN_RADIUS;
const PIN_RADIUS_SELECTED = MAP_PIN_RADIUS_SELECTED;
const PIN_HIT_RADIUS = 12;
const PIN_HIT_RADIUS_SELECTED = 18;

type GeoCollection = { type: "FeatureCollection"; features: GeoJSON.Feature[] };

const geoCache = new Map<string, Promise<GeoCollection>>();

export function loadGeoJson(url: string) {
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

export async function loadLeaflet() {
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
  const router = useRouter();
  const panelHeight = embedded ? "h-[44vh] min-h-[320px]" : "h-[70vh] min-h-[520px]";
  const mapElementRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const stateLayerRef = useRef<GeoJSON | null>(null);
  const countyLayerRef = useRef<GeoJSON | null>(null);
  const markerLayerRef = useRef<LayerGroup | null>(null);
  const baseRef = useRef<ReturnType<typeof addMapBaseLayers> | null>(null);
  const pinByIdRef = useRef(new Map<string, CircleMarker>());
  const pinHaloByIdRef = useRef(new Map<string, CircleMarker>());
  const pinHitByIdRef = useRef(new Map<string, CircleMarker>());
  const selectedIdRef = useRef<string | null>(null);
  const [mapReady, setMapReady] = useState(false);
  // Back from a distributor page opened in a popup returns to the same search, pin, base map and position.
  const [savedView] = useState(() => restoredView<DsdMapView>(MAP_VIEW));
  const [selectedId, setSelectedId] = useState<string | null>(savedView?.selectedId ?? null);
  const [query, setQuery] = useState(savedView?.query ?? "");
  const [baseMode, setBaseMode] = useState<MapBaseMode>(savedView?.baseMode ?? "satellite");
  const viewRef = useRef<DsdMapView>(
    savedView ?? { query: "", selectedId: null, baseMode: "satellite", center: null, zoom: null },
  );
  // The partner card shows in a fixed panel, never as a popup, so it never pans or zooms the map. Hover shows a
  // partner for a moment; a click keeps it until closed. Back to the map shows the selected partner's card again.
  const [pinnedCard, setPinnedCard] = useState<DsdTerritoryPartner | null>(() =>
    savedView?.selectedId ? (partners.find((row) => row.id === savedView.selectedId) ?? null) : null,
  );
  const [hoveredCard, setHoveredCard] = useState<DsdTerritoryPartner | null>(null);
  const hideTimerRef = useRef(0);
  const card = hoveredCard ?? pinnedCard;
  const cardActionsRef = useRef<CardActions>({ hover: () => undefined, leave: () => undefined, pin: () => undefined });
  useEffect(() => {
    cardActionsRef.current = {
      hover: (partner) => {
        window.clearTimeout(hideTimerRef.current);
        setHoveredCard(partner);
      },
      leave: () => {
        window.clearTimeout(hideTimerRef.current);
        hideTimerRef.current = window.setTimeout(() => setHoveredCard(null), 220);
      },
      pin: (partner) => {
        window.clearTimeout(hideTimerRef.current);
        setHoveredCard(null);
        setPinnedCard(partner);
      },
    };
  }, []);
  useEffect(() => () => window.clearTimeout(hideTimerRef.current), []);

  useEffect(() => {
    viewRef.current = { ...viewRef.current, query, selectedId, baseMode };
    saveView(MAP_VIEW, viewRef.current);
  }, [query, selectedId, baseMode]);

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

  const help = `The map includes HubSpot companies whose Industry Type is Regional Distributor, Independent Distributor, or Smoke Shop Cash and Carry/Distributor, and whose Type is Active Distributor. Each pin is the Census match for that company's HubSpot street, city, state, and postal code. A company with no match stays in the list and is not pinned. Distributor Territory shades a whole state, the named counties, or a circle around a greater-city area. Hover a pin or a shaded territory for industry type, sales to, sales through, total accounts, first order date, and SKUs. First order date is the date of the first paid order from Leilo to that distributor. SKUs are sales through when the partner has through lines, otherwise the SKUs on that distributor's orders from Leilo. HubSpot ${
    hubspotSyncedAt ? `synced ${formatWhen(hubspotSyncedAt)}` : "not synced recently"
  }. Re-sync HubSpot on Sources after updating territories.`;

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const L = await loadLeaflet();
      if (cancelled || !mapElementRef.current) return;
      const saved = viewRef.current;
      const map = L.map(mapElementRef.current, { preferCanvas: true, scrollWheelZoom: true }).setView(
        saved?.center ?? USA_CENTER,
        saved?.zoom ?? USA_ZOOM,
      );
      map.on("moveend", () => {
        const center = map.getCenter();
        viewRef.current = { ...viewRef.current, center: [center.lat, center.lng], zoom: map.getZoom() };
        saveView(MAP_VIEW, viewRef.current);
      });
      baseRef.current = addMapBaseLayers(L, map, "satellite");
      addMapViewResetControl(map, L);
      mapRef.current = map;
      setMapReady(true);
      requestAnimationFrame(() => map.invalidateSize());
    })();
    return () => {
      cancelled = true;
      // Next keeps this page's state when you leave it, so the map made on return must redraw its pins and base style.
      setMapReady(false);
      stateLayerRef.current?.remove();
      countyLayerRef.current?.remove();
      markerLayerRef.current?.remove();
      mapRef.current?.remove();
      mapRef.current = null;
      baseRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (mapReady) baseRef.current?.setMode(baseMode);
  }, [baseMode, mapReady]);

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
        onEachFeature: (feature, layer) => {
          const name = feature.properties?.name;
          const abbrev = typeof name === "string" ? STATE_NAME_TO_CODE[name.toLowerCase()] : undefined;
          const partner = abbrev ? partnerByState.primary.get(abbrev) : undefined;
          if (!partner) return;
          bindTerritoryHover(layer, partner, cardActionsRef);
        },
      }).addTo(map);
      stateLayerRef.current = geo;

      if (filtered.some((partner) => partner.counties.length > 0)) {
        try {
          const counties = await loadGeoJson(COUNTY_GEOJSON_URL);
          if (cancelled) return;
          const owners = countyOwners(filtered);
          const features = counties.features.filter((feature) => {
            const stateCode = feature.properties?.STATE;
            const state = stateFromFips(stateCode == null ? null : String(stateCode));
            const name = feature.properties?.NAME;
            return Boolean(state && name && owners.has(countyMatchKey(state, name)));
          });
          if (features.length) {
            const countyLayer = L.geoJSON({ type: "FeatureCollection", features } as GeoJSON.GeoJsonObject, {
              style: (feature) => styleForCounty(feature, owners),
              onEachFeature: (feature, layer) => {
                const partner = countyPartner(feature, owners);
                if (!partner) return;
                bindTerritoryHover(layer, partner, cardActionsRef);
              },
            }).addTo(map);
            countyLayerRef.current = countyLayer;
          }
        } catch {
          // County outlines are optional. Statewide and metro shading still draw.
        }
      }

      const markers = L.layerGroup().addTo(map);
      markerLayerRef.current = markers;
      pinByIdRef.current.clear();
      pinHaloByIdRef.current.clear();
      pinHitByIdRef.current.clear();
      for (const partner of filtered) {
        for (const metro of partner.metros) {
          if (metro.lat == null || metro.lng == null) continue;
          const circle = L.circle([metro.lat, metro.lng], {
            radius: METRO_RADIUS_METERS,
            color: partner.color,
            weight: 2,
            fillColor: partner.color,
            fillOpacity: 0.28,
          });
          bindTerritoryHover(circle, partner, cardActionsRef);
          circle.addTo(markers);
        }
        if (partner.lat == null || partner.lng == null) continue;
        const selected = partner.id === selectedIdRef.current;
        const halo = addPinHalo(L, [partner.lat, partner.lng], selected ? PIN_RADIUS_SELECTED : PIN_RADIUS);
        const marker = L.circleMarker([partner.lat, partner.lng], {
          radius: selected ? PIN_RADIUS_SELECTED : PIN_RADIUS,
          color: MAP_PIN_BORDER,
          weight: selected ? 3 : 2,
          fillColor: partner.color,
          fillOpacity: 1,
          interactive: false,
        });
        const hit = L.circleMarker([partner.lat, partner.lng], {
          radius: selected ? PIN_HIT_RADIUS_SELECTED : PIN_HIT_RADIUS,
          stroke: false,
          fillOpacity: 0.01,
          interactive: true,
        });
        pinByIdRef.current.set(partner.id, marker);
        pinHaloByIdRef.current.set(partner.id, halo);
        pinHitByIdRef.current.set(partner.id, hit);
        hit.on("mouseover", () => cardActionsRef.current.hover(partner));
        hit.on("mouseout", () => cardActionsRef.current.leave());
        hit.on("click", () => {
          setSelectedId(partner.id);
          cardActionsRef.current.pin(partner);
        });
        halo.addTo(markers);
        marker.addTo(markers);
        hit.addTo(markers);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [filtered, mapReady, partnerById, stateCoverage]);

  // The card is plain HTML: open its "View distributor" link inside the app, so Back returns to this map.
  const onCardClick = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = (event.target as HTMLElement | null)?.closest<HTMLAnchorElement>("a.dsd-popup-link");
    const href = link?.getAttribute("href");
    if (!href) return;
    event.preventDefault();
    router.push(href);
  };

  useEffect(() => {
    selectedIdRef.current = selectedId;
    for (const [id, marker] of pinByIdRef.current) {
      const selected = id === selectedId;
      marker.setRadius(selected ? PIN_RADIUS_SELECTED : PIN_RADIUS);
      marker.setStyle({ weight: selected ? 3 : 2 });
      pinHaloByIdRef.current.get(id)?.setRadius(haloRadius(selected ? PIN_RADIUS_SELECTED : PIN_RADIUS));
    }
    for (const [id, hit] of pinHitByIdRef.current) {
      hit.setRadius(id === selectedId ? PIN_HIT_RADIUS_SELECTED : PIN_HIT_RADIUS);
    }
  }, [selectedId, filtered, mapReady]);

  return (
    <div className="space-y-4">
      {embedded ? null : (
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
        <aside className={`map-list-panel order-2 flex ${panelHeight} flex-col rounded-2xl border border-line lg:order-1`}>
          <div className="shrink-0 space-y-3 border-b border-line px-4 py-3">
            <h2 className="font-display text-xl text-heading">DSD partners</h2>
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Partner, state, or county"
              className="map-search w-full rounded-full border border-line bg-paper px-4 py-2 text-sm text-heading outline-none focus:border-sky"
            />
          </div>
          <ul className="min-h-0 flex-1 overflow-y-auto">
            {filtered.map((partner, index) => (
              <li key={`${partner.id}-${index}`} className="border-b border-line last:border-b-0">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedId(partner.id);
                    cardActionsRef.current.pin(partner);
                    // Picking a partner from the list still flies to its pin; the card itself never moves the map.
                    const map = mapRef.current;
                    if (!map || partner.lat == null || partner.lng == null) return;
                    map.flyTo([partner.lat, partner.lng], 11, { duration: 0.45 });
                  }}
                  className={`map-list-row w-full px-4 py-3 text-left ${partner.id === selectedId ? "is-active" : ""}`}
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

        <div className="relative order-1 @container lg:order-2">
          <section className={`relative isolate z-0 ${panelHeight} overflow-hidden rounded-2xl border border-line bg-paper`}>
            <div ref={mapElementRef} className="store-map h-full w-full" aria-label="DSD territory coverage map" />
            <MapBaseToggle value={baseMode} onChange={setBaseMode} />
          </section>
          {card ? (
            <MapCardPanel
              label={card.name}
              onClose={() => {
                window.clearTimeout(hideTimerRef.current);
                setHoveredCard(null);
                setPinnedCard(null);
              }}
              onPointerEnter={() => window.clearTimeout(hideTimerRef.current)}
              onPointerLeave={() => {
                if (hoveredCard) cardActionsRef.current.leave();
              }}
              onClick={onCardClick}
            >
              <div className="store-map map-card-body">
                <div className="dsd-popup-wrapper">
                  {/* The same card HTML the map popup used; names in it are escaped. */}
                  <div className="leaflet-popup-content" dangerouslySetInnerHTML={{ __html: dsdPartnerPopupHtml(card) }} />
                </div>
              </div>
            </MapCardPanel>
          ) : null}
        </div>
      </div>
    </div>
  );
}

const MAP_VIEW = "dsd-map";

type DsdMapView = {
  query: string;
  selectedId: string | null;
  baseMode: MapBaseMode;
  center: [number, number] | null;
  zoom: number | null;
};

type CardActions = {
  hover: (partner: DsdTerritoryPartner) => void;
  leave: () => void;
  pin: (partner: DsdTerritoryPartner) => void;
};

/** Hovering a territory shows its partner's card; clicking keeps it. Neither moves the map. */
function bindTerritoryHover(layer: Layer, partner: DsdTerritoryPartner, actions: { current: CardActions }) {
  layer.on("mouseover", () => actions.current.hover(partner));
  layer.on("mouseout", () => actions.current.leave());
  layer.on("click", () => actions.current.pin(partner));
}

function countyPartner(feature: GeoJSON.Feature | undefined, owners: ReturnType<typeof countyOwners>) {
  const stateCode = feature?.properties?.STATE;
  const state = stateFromFips(stateCode == null ? null : String(stateCode));
  const countyName = typeof feature?.properties?.NAME === "string" ? feature.properties.NAME : "";
  return state && countyName ? owners.get(countyMatchKey(state, countyName))?.[0] : undefined;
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
  const stateCode = feature?.properties?.STATE;
  const state = stateFromFips(stateCode == null ? null : String(stateCode));
  const name = typeof feature?.properties?.NAME === "string" ? feature.properties.NAME : "";
  const list = state && name ? owners.get(countyMatchKey(state, name)) : undefined;
  const partner = list?.[0];
  return {
    color: partner?.color ?? "#94a3b8",
    weight: 2,
    fillColor: partner?.color ?? "#e2e8f0",
    fillOpacity: 0.28,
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
  return {
    color: partner?.color ?? "#94a3b8",
    weight: partner ? 2 : 1,
    fillColor: partner?.color ?? "#e2e8f0",
    fillOpacity: partner ? 0.28 : 0.04,
  };
}

function formatWhen(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", year: "numeric" });
}