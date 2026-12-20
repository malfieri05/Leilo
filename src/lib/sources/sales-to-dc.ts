import { keheDcFromShipCity } from "@/lib/sources/kehe/dc";

export type SalesToDcIdentity = { id: string; label: string };

/** Ship-to city on a sales-to invoice, named as the distributor DC when the city is known. */
export function salesToDcIdentity(channel: "KEHE" | "UNFI", city: string | null | undefined): SalesToDcIdentity {
  if (channel === "KEHE") return keheDcFromShipCity(city);
  const label = (city ?? "").trim();
  if (!label) return { id: "unknown-dc", label: "Unknown DC" };
  const id = label.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return { id: id || "unknown-dc", label };
}
