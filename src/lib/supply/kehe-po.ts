import {
  KEHE_DC_STATES,
  KEHE_PO_CANCELLED_STAGES,
  KEHE_PO_EXTRA_CITIES,
  KEHE_PO_STAGES,
} from "@/config/kehe-po";
import { keheDcFromShipCity } from "@/lib/sources/kehe/dc";

/** How a PO line maps onto the stock report: a UPC, or why not. */
export type LineMapping = "upc" | "no-crosswalk" | "no-upc" | "sample";

export type KehePoLine = {
  lineName: string;
  masterSku: string | null;
  /** The stock report UPC, or null when the line maps to none. */
  upc: string | null;
  /** Units now, in the stock report's units (4-pack lines in packs). */
  units: number;
  /** Units when ARK first saw the line, from the change log; the same as units when nothing changed. */
  firstUnits: number;
  mapping: LineMapping;
};

export type KehePo = {
  objectId: string;
  name: string;
  /** The day Leilo got the PO (the order's created date). */
  poDate: string;
  stage: string | null;
  canceled: boolean;
  /** The day Leilo shipped it (HubSpot fulfilled date), or null while it has not shipped. */
  shippedOn: string | null;
  note: string | null;
  shipCity: string | null;
  shipState: string | null;
  lines: KehePoLine[];
};

export type PoDc = { code: string; source: "note" | "address" };

const NOTE_DC = /\bdc\s*[-#:]?\s*(\d{1,2})(?!\d)((?:\s*[/,&]\s*\d{1,2}(?!\d))*)/gi;

/** The KEHE DC a PO's Notes name ("DC55", "DC 55", "dc55", "DC-55"), or null when they name none or two. */
export function dcFromNote(note: string | null | undefined): string | null {
  const codes = new Set<string>();
  for (const match of (note ?? "").matchAll(NOTE_DC)) {
    // "DC 33/41" names two DCs: every code in the list counts, so it is ambiguous. An unknown code makes it so too.
    for (const digits of [match[1]!, ...(match[2] ?? "").match(/\d{1,2}/g) ?? []]) codes.add(digits.padStart(2, "0"));
  }
  if (codes.size !== 1) return null;
  const [code] = codes;
  return KEHE_DC_STATES[code!] ? code! : null;
}

/** The KEHE DC at a shipping address: the city must be a DC's city and, when given, in the DC's state. */
export function dcFromAddress(city: string | null | undefined, state: string | null | undefined): string | null {
  const key = (city ?? "").trim().toLowerCase().replace(/\./g, "").replace(/\s+/g, " ");
  if (!key) return null;
  const code = KEHE_PO_EXTRA_CITIES[key] ?? keheDcFromShipCity(key).id;
  if (!KEHE_DC_STATES[code]) return null;
  const st = (state ?? "").trim().toUpperCase();
  return !st || KEHE_DC_STATES[code] === st ? code : null;
}

/** The PO's DC: Notes first, the shipping address when Notes name none. */
export function kehePoDc(po: Pick<KehePo, "note" | "shipCity" | "shipState">): PoDc | null {
  const fromNote = dcFromNote(po.note);
  if (fromNote) return { code: fromNote, source: "note" };
  const fromAddress = dcFromAddress(po.shipCity, po.shipState);
  return fromAddress ? { code: fromAddress, source: "address" } : null;
}

export function isPoCancelled(po: Pick<KehePo, "stage" | "canceled">) {
  return po.canceled || (po.stage != null && KEHE_PO_CANCELLED_STAGES.has(po.stage));
}

/** HubSpot's stage label, with Cancelled when Is Canceled is set. */
export function poStageLabel(po: Pick<KehePo, "stage" | "canceled">) {
  if (isPoCancelled(po)) return "Cancelled";
  return (po.stage && KEHE_PO_STAGES[po.stage]) || "Unknown stage";
}

/** Why a PO cannot be matched to the stock reports, one reason a line: no DC, or a line with no stock report UPC. */
export function kehePoProblems(po: KehePo): string[] {
  const problems: string[] = [];
  if (!kehePoDc(po)) {
    const place = [po.shipCity, po.shipState].filter(Boolean).join(", ");
    problems.push(`No DC: Notes name no KEHE DC${place ? ` and ${place} is not a DC address` : " and there is no shipping address"}.`);
  }
  for (const line of po.lines) {
    if (line.mapping === "no-crosswalk") problems.push(`"${line.lineName}" is not on the SKU crosswalk sheet.`);
    if (line.mapping === "no-upc") problems.push(`"${line.lineName}" (${line.masterSku}) has no KEHE stock report UPC.`);
  }
  return problems;
}
