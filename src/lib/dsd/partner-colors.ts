import { US_STATE_CENTROID } from "@/lib/dsd/us-state-centroids";

/**
 * DSD map colors. Saturated mid-tones with no yellow, readable on the street, dark and satellite maps. Order matters:
 * the assignment tries them first to last, and neighbors in this list are the most distinct pairs.
 */
export const PARTNER_COLORS = [
  "#2563eb",
  "#ea580c",
  "#16a34a",
  "#c026d3",
  "#0d9488",
  "#dc2626",
  "#7c3aed",
  "#0891b2",
  "#db2777",
] as const;

/** Two partners whose pins, metro centers or states sit closer than this are neighbors and get different colors. */
export const NEIGHBOR_KM = 700;

export type ColorablePartner = {
  id: string;
  name: string;
  lat: number | null;
  lng: number | null;
  states: string[];
  counties: { state: string }[];
  metros: { lat: number | null; lng: number | null }[];
};

type Point = [number, number];

function points(partner: ColorablePartner): Point[] {
  const list: Point[] = [];
  if (partner.lat != null && partner.lng != null) list.push([partner.lat, partner.lng]);
  for (const metro of partner.metros) if (metro.lat != null && metro.lng != null) list.push([metro.lat, metro.lng]);
  // Statewide partners reach the whole state, so its center counts too (Alabama borders Florida's panhandle).
  for (const code of partner.states) {
    const center = US_STATE_CENTROID[code];
    if (center) list.push(center);
  }
  return list;
}

function coveredStates(partner: ColorablePartner) {
  return new Set([...partner.states, ...partner.counties.map((county) => county.state)]);
}

export function distanceKm([lat1, lng1]: Point, [lat2, lng2]: Point) {
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLng = (lng2 - lng1) * rad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** Closest distance between two partners' footprints; 0 when they cover a state in common. */
export function partnerGapKm(a: ColorablePartner, b: ColorablePartner) {
  const statesA = coveredStates(a);
  for (const code of coveredStates(b)) if (statesA.has(code)) return 0;
  let best = Infinity;
  for (const p of points(a)) for (const q of points(b)) best = Math.min(best, distanceKm(p, q));
  return best;
}

/**
 * One color per partner, keyed by id. Partners are colored in name order; each takes the first color no neighbor
 * already has. When every color is taken nearby, it takes the one whose closest same-colored partner is farthest away.
 * Computed once in the map loader, so the list dot, territory and pin always match.
 */
export function assignPartnerColors(partners: ColorablePartner[]): Map<string, string> {
  const ordered = [...partners].sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  const colors = new Map<string, string>();
  const placed: { partner: ColorablePartner; color: string }[] = [];
  for (const partner of ordered) {
    const gaps = placed.map((item) => ({ color: item.color, km: partnerGapKm(partner, item.partner) }));
    const taken = new Set(gaps.filter((gap) => gap.km < NEIGHBOR_KM).map((gap) => gap.color));
    let color: string | undefined = PARTNER_COLORS.find((candidate) => !taken.has(candidate));
    if (!color) {
      let farthest = -1;
      for (const candidate of PARTNER_COLORS) {
        const nearest = Math.min(...gaps.filter((gap) => gap.color === candidate).map((gap) => gap.km));
        if (nearest > farthest) {
          farthest = nearest;
          color = candidate;
        }
      }
    }
    const chosen = color ?? PARTNER_COLORS[0];
    colors.set(partner.id, chosen);
    placed.push({ partner, color: chosen });
  }
  return colors;
}
