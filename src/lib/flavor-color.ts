/** Can colors from the brand guide. Same flavor keeps one color across pack sizes. */
const FLAVORS: { name: string; color: string }[] = [
  { name: "raspberry hibiscus", color: "#F3B5B0" },
  { name: "tangerine mango", color: "#F0B56A" },
  { name: "tango berry", color: "#F0B56A" },
  { name: "blackberry orange", color: "#B9A7D6" },
  { name: "lime margarita", color: "#9CC57A" },
  { name: "moscow mule", color: "#D98662" },
  { name: "lemon ginger", color: "#D98662" },
  { name: "pina colada", color: "#F2D98A" },
  { name: "pineapple mango", color: "#F2D98A" },
  { name: "lemon lime", color: "#C7DC7A" },
  { name: "berry", color: "#9D8CC0" },
];

export function flavorColor(label: string): string | null {
  const text = label
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  // shortcut: variety packs and flavors with no can color stay on the index palette, upgrade when the brand guide names them
  if (!text || /\bvariety\b/.test(text)) return null;
  const hits = FLAVORS.filter((flavor) => new RegExp(`\\b${flavor.name.replace(/ /g, "\\s+")}\\b`).test(text));
  const specific = hits.filter(
    (hit) => !hits.some((other) => other.color !== hit.color && other.name.includes(hit.name)),
  );
  const colors = new Set(specific.map((hit) => hit.color));
  if (colors.size !== 1) return null;
  return [...colors][0];
}
