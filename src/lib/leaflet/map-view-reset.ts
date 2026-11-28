import type { Map as LeafletMap } from "leaflet";

export type MapDefaultView = {
  center: [number, number];
  zoom: number;
};

/** Default continental US view for ARK Leaflet maps. */
export const MAP_USA_DEFAULT_VIEW: MapDefaultView = {
  center: [39.5, -96],
  zoom: 4,
};

/** Standard clockwise circular-arrow reset (same family as a browser reload glyph). */
const RESET_ICON_SVG = `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><polyline points="21 3 21 9 15 9"/></svg>`;

type LeafletModule = typeof import("leaflet");

/**
 * Circular-arrow reset control under Leaflet's +/- zoom (top-left).
 * Call once after the map is created on every map view in ARK.
 */
export function addMapViewResetControl(
  map: LeafletMap,
  L: LeafletModule,
  view: MapDefaultView = MAP_USA_DEFAULT_VIEW,
) {
  const ResetControl = L.Control.extend({
    options: { position: "topleft" },
    onAdd() {
      const container = L.DomUtil.create("div", "leaflet-bar leaflet-control map-view-reset-control");
      const button = L.DomUtil.create("a", "map-view-reset", container);
      button.href = "#";
      button.title = "Reset map view";
      button.setAttribute("role", "button");
      button.setAttribute("aria-label", "Reset map view");
      button.innerHTML = RESET_ICON_SVG;
      L.DomEvent.disableClickPropagation(container);
      L.DomEvent.on(button, "click", (event) => {
        L.DomEvent.preventDefault(event);
        L.DomEvent.stop(event);
        map.flyTo(view.center, view.zoom, { duration: 0.45 });
      });
      return container;
    },
  });
  map.addControl(new ResetControl());
}