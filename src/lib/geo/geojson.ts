/**
 * State and county outlines for the maps and the state heat map. Kept apart from the Leaflet map component so the
 * heat map on the sales pages does not pull in the map code and its stylesheet.
 */
export const GEOJSON_URL = "https://raw.githubusercontent.com/PublicaMundi/MappingAPI/master/data/geojson/us-states.json";
export const COUNTY_GEOJSON_URL = "https://raw.githubusercontent.com/plotly/datasets/master/geojson-counties-fips.json";

export type GeoCollection = { type: "FeatureCollection"; features: GeoJSON.Feature[] };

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
