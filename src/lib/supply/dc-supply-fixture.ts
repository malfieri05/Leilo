import type { HistoryRow } from "@/lib/supply/dc-supply";

/** A small stock history for the DC weeks-of-supply tests: three DC × SKU rows over seven reports. */
const DAYS = ["2026-12-03", "2026-12-05", "2026-12-07", "2026-12-09", "2026-12-11", "2026-12-13", "2026-12-15"];

function sku(day: string, dcCode: string, upc: string, values: Partial<HistoryRow>): HistoryRow {
  return {
    keheTimestamp: `${day}T10:40:00`,
    reportDate: day,
    dcCode,
    dcName: dcCode === "19" ? "Dallas/Fort Worth" : "Romeoville",
    rowKind: "sku",
    upc,
    description: upc === "850031385009" ? "KAVA PINA COLADA RTD 12.00 FO" : "KAVA RELAX BERRY PKT 0.15 OZ",
    qtyOnHand: 0,
    qtyOnPo: 0,
    weeksOnHand: 0,
    weeksOnPo: 0,
    qtyOnSalesOrder: 0,
    ...values,
  };
}

export function history(): HistoryRow[] {
  const rows: HistoryRow[] = [];
  DAYS.forEach((day, index) => {
    // Dallas Piña Colada sells 14 a day (28 per two-day interval) from 196.
    rows.push(sku(day, "19", "850031385009", { qtyOnHand: 196 - 28 * index, weeksOnHand: 5, qtyOnPo: 600, weeksOnPo: 4 }));
    // Dallas Relax Berry: KEHE copies the quantity into its weeks.
    rows.push(sku(day, "19", "850031385689", { qtyOnHand: 250, weeksOnHand: 250 }));
    // Romeoville Piña Colada sits at 288 with zero weeks.
    rows.push(sku(day, "18", "850031385009", { qtyOnHand: 288 }));
    rows.push({ ...sku(day, "19", "", { qtyOnHand: 446, weeksOnHand: 4, weeksOnPo: 13 }), rowKind: "subtotal", description: null });
  });
  return rows;
}
