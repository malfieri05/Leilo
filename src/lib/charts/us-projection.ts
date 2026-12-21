/**
 * Albers equal-area map of the US on a 960 x 600 canvas, with Alaska and Hawaii moved below the Southwest (the usual
 * layout, same constants as d3's geoAlbersUsa). Equal area, so a state's shade covers its true share of the map.
 */
const RAD = Math.PI / 180;
export const MAP_WIDTH = 960;
export const MAP_HEIGHT = 600;
const SCALE = 1200;
const X = MAP_WIDTH / 2;
const Y = MAP_HEIGHT / 2 - 10;
const EARTH_MILES = 3959;

type Part = { rotate: number; center: [number, number]; parallels: [number, number]; scale: number; at: [number, number] };

const LOWER_48: Part = { rotate: 96, center: [-0.6, 38.7], parallels: [29.5, 45.5], scale: SCALE, at: [X, Y] };
const ALASKA: Part = {
  rotate: 154,
  center: [-2, 58.5],
  parallels: [55, 65],
  scale: SCALE * 0.35,
  at: [X - 0.307 * SCALE, Y + 0.201 * SCALE],
};
const HAWAII: Part = {
  rotate: 157,
  center: [-3, 19.9],
  parallels: [8, 18],
  scale: SCALE,
  at: [X - 0.205 * SCALE, Y + 0.212 * SCALE],
};

function conic(part: Part) {
  const s0 = Math.sin(part.parallels[0] * RAD);
  const n = (s0 + Math.sin(part.parallels[1] * RAD)) / 2;
  const c = 1 + s0 * (2 * n - s0);
  const r0 = Math.sqrt(c) / n;
  const raw = (lambda: number, phi: number): [number, number] => {
    const r = Math.sqrt(c - 2 * n * Math.sin(phi)) / n;
    return [r * Math.sin(lambda * n), r0 - r * Math.cos(lambda * n)];
  };
  const [cx, cy] = raw(part.center[0] * RAD, part.center[1] * RAD);
  return (lng: number, lat: number): [number, number] => {
    // Past the date line, so the Aleutians stay with Alaska.
    const turned = ((lng + part.rotate + 540) % 360) - 180;
    const [x, y] = raw(turned * RAD, lat * RAD);
    return [part.at[0] + part.scale * (x - cx), part.at[1] - part.scale * (y - cy)];
  };
}

const lower48 = conic(LOWER_48);
const alaska = conic(ALASKA);
const hawaii = conic(HAWAII);

export function projectUs(lng: number, lat: number, state?: string): [number, number] {
  if (state === "AK") return alaska(lng, lat);
  if (state === "HI") return hawaii(lng, lat);
  return lower48(lng, lat);
}

export function milesToMap(miles: number, state?: string) {
  return (miles / EARTH_MILES) * SCALE * (state === "AK" ? 0.35 : 1);
}

type Geometry = { type: string; coordinates?: unknown };

/** SVG path of a GeoJSON polygon or multipolygon. */
export function usPath(geometry: Geometry | null | undefined, state?: string): string {
  if (!geometry) return "";
  const polygons =
    geometry.type === "Polygon"
      ? [geometry.coordinates as number[][][]]
      : geometry.type === "MultiPolygon"
        ? (geometry.coordinates as number[][][][])
        : [];
  return polygons
    .flatMap((rings) =>
      rings.map(
        (ring) =>
          `M${ring
            .map(([lng, lat]) =>
              projectUs(lng, lat, state)
                .map((value) => value.toFixed(1))
                .join(","),
            )
            .join("L")}Z`,
      ),
    )
    .join("");
}

/** Outer border of several shapes drawn as one: an edge two shapes share is inside the group, so it is left out. */
export function outlinePath(shapes: { geometry: Geometry | null | undefined; state?: string }[]): string {
  const edges = new Map<string, string>();
  for (const { geometry, state } of shapes) {
    for (const ring of usPath(geometry, state).split("M").filter(Boolean)) {
      const points = ring.replace("Z", "").split("L");
      for (let index = 1; index < points.length; index += 1) {
        const [a, b] = [points[index - 1], points[index]];
        if (a === b) continue;
        const key = a < b ? `${a} ${b}` : `${b} ${a}`;
        if (edges.has(key)) edges.delete(key);
        else edges.set(key, `M${a}L${b}`);
      }
    }
  }
  return [...edges.values()].join("");
}
