export type StockHistoryPoint = {
  capturedAt: string;
  weeksOnHand: number;
  weeksOnPo: number;
  qtyOnHand: number;
  qtyOnPo: number;
};

export type StockHistorySeries = {
  id: string;
  dcCode: string;
  dcName: string;
  upc: string;
  label: string;
  points: StockHistoryPoint[];
};

export type StockHistoryInput = {
  capturedAt: string;
  dcCode: string;
  dcName: string;
  upc: string;
  description: string;
  weeksOnHand: number;
  weeksOnPo: number;
  qtyOnHand: number;
  qtyOnPo: number;
};

/** Keep the SKUs with the most combined weeks on the newest snapshot, then their earlier pulls. */
export function groupStockHistory(rows: StockHistoryInput[], limit = 12): StockHistorySeries[] {
  const stamps = [...new Set(rows.map((row) => row.capturedAt))].sort();
  const latest = stamps[stamps.length - 1];
  const ranked = new Map<string, { row: StockHistoryInput; score: number }>();
  for (const row of rows) {
    if (!row.upc || row.capturedAt !== latest) continue;
    const key = `${row.dcCode}|${row.upc}`;
    const score = row.weeksOnHand + row.weeksOnPo;
    const current = ranked.get(key);
    if (!current || score > current.score) ranked.set(key, { row, score });
  }
  const keep = [...ranked.entries()]
    .sort((a, b) => b[1].score - a[1].score || a[1].row.description.localeCompare(b[1].row.description))
    .slice(0, limit)
    .map(([key]) => key);
  const allowed = new Set(keep);
  const grouped = new Map<string, StockHistorySeries>();
  for (const row of rows) {
    const key = `${row.dcCode}|${row.upc}`;
    if (!allowed.has(key)) continue;
    const series = grouped.get(key) ?? {
      id: key,
      dcCode: row.dcCode,
      dcName: row.dcName,
      upc: row.upc,
      label: row.description || row.upc,
      points: [],
    };
    series.points.push({
      capturedAt: row.capturedAt,
      weeksOnHand: row.weeksOnHand,
      weeksOnPo: row.weeksOnPo,
      qtyOnHand: row.qtyOnHand,
      qtyOnPo: row.qtyOnPo,
    });
    grouped.set(key, series);
  }
  for (const series of grouped.values()) {
    series.points.sort((a, b) => a.capturedAt.localeCompare(b.capturedAt));
  }
  return keep.map((key) => grouped.get(key)).filter((series): series is StockHistorySeries => Boolean(series));
}
