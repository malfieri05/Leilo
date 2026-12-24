import { stockDcLabel } from "@/lib/kehe-stock-labels";
import type { KeheStockCell } from "@/lib/sources/kehe-overview";
import type { StockFlag } from "@/lib/sources/kehe-stock-flags";
import { KEHE_DCS } from "@/lib/sources/kehe/dc";

export function KeheStockGrid({ cells }: { cells: KeheStockCell[] }) {
  const skuCells = cells.filter((cell) => cell.upc);
  const upcs = [...new Set(skuCells.map((cell) => cell.upc))];
  const productLabel = new Map(skuCells.map((cell) => [cell.upc, cell.description || cell.upc]));
  const lookup = new Map(skuCells.map((cell) => [`${cell.dcCode}|${cell.upc}`, cell]));
  const presentDcs = new Map(skuCells.map((cell) => [cell.dcCode, cell.dcName]));
  const known = KEHE_DCS.filter((dc) => presentDcs.has(dc.code)).map(
    (dc) => [dc.code, stockDcLabel(dc.code, presentDcs.get(dc.code) ?? dc.name)] as const,
  );
  const extras = [...presentDcs.entries()]
    .filter(([code]) => !known.some(([knownCode]) => knownCode === code))
    .map(([code, name]) => [code, stockDcLabel(code, name)] as const)
    .sort((a, b) => a[0].localeCompare(b[0]));
  const dcs = [...known, ...extras];

  if (upcs.length === 0) {
    return <p className="text-sm text-muted">No SKU stock rows in the latest pull.</p>;
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[720px] border-separate border-spacing-y-2 text-left text-[11px]">
        <thead>
          <tr>
            <th className="pb-1 pr-3 font-medium text-muted">KEHE DC</th>
            {upcs.map((upc) => {
              const label = productLabel.get(upc) ?? upc;
              return (
                <th
                  key={upc}
                  className="max-w-[7.5rem] px-1.5 pb-1 align-bottom text-[10px] font-medium leading-snug text-muted"
                  title={label}
                >
                  <span className="line-clamp-3 break-words">{label}</span>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {dcs.map(([code, name]) => (
            <tr key={code}>
              <th className="rounded-l-xl border border-line/80 bg-cream/40 px-3 py-2 text-left align-middle">
                <span className="block whitespace-nowrap text-[13px] font-semibold text-heading">{name}</span>
              </th>
              {upcs.map((upc, index) => {
                const cell = lookup.get(`${code}|${upc}`);
                const last = index === upcs.length - 1;
                return (
                  <td
                    key={upc}
                    className={`border-y border-line/80 bg-paper px-1.5 py-2 align-middle ${last ? "rounded-r-xl border-r" : ""}`}
                  >
                    {cell ? (
                      <WeeksCell cell={cell} upc={upc} />
                    ) : (
                      <span className="flex min-h-12 items-center justify-center px-1 text-center text-[13px] font-semibold text-muted">
                        Inactive DC
                      </span>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function WeeksCell({ cell, upc }: { cell: KeheStockCell; upc: string }) {
  if (cell.dataError || cell.noMovement) {
    const text = cell.dataError ? "KEHE data error" : "No movement";
    return (
      <span
        title={`${stockDcLabel(cell.dcCode, cell.dcName)} · ${cell.description ?? upc}: ${cell.note ?? text} ${formatQty(cell.qtyOnHand)} units on hand, ${formatQty(cell.qtyOnPo)} on PO.`}
        className="inline-flex min-h-12 min-w-[6.5rem] flex-col items-center justify-center rounded border border-dashed border-heading/50 px-1.5 text-center text-[12px] font-semibold leading-tight text-heading"
      >
        {text}
        <span className="text-[11px] font-normal tabular-nums text-muted">{formatQty(cell.qtyOnHand)} on hand</span>
      </span>
    );
  }
  return (
    <span
      title={`${stockDcLabel(cell.dcCode, cell.dcName)} · ${cell.description ?? upc}: ${formatWeeks(cell.weeksOnHand)} weeks on hand, ${formatWeeks(cell.weeksOnPo)} weeks on PO, ${formatWeeks(cell.combinedWeeks)} combined. ${formatQty(cell.qtyOnHand)} units on hand, ${formatQty(cell.qtyOnPo)} on PO. ${cell.note ?? ""}`}
      className="inline-flex items-stretch overflow-hidden rounded"
    >
      <span
        className={`inline-flex min-w-12 flex-col items-center justify-center gap-0.5 px-1.5 py-1 leading-tight tabular-nums ${flagClass(cell.flag)}`}
      >
        <span className="text-[10px] font-semibold uppercase tracking-wide opacity-85">Wks OH</span>
        <span className="text-[15px] font-semibold">{formatWeeks(cell.weeksOnHand)}</span>
        <span className="text-[10px] font-semibold uppercase tracking-wide opacity-85">Wks PO</span>
        <span className="text-[15px] font-semibold opacity-95">{formatWeeks(cell.weeksOnPo)}</span>
      </span>
      <span
        className={`inline-flex min-w-11 flex-col items-center justify-center border-l border-white/25 px-1.5 text-center tabular-nums ${flagClass(cell.flag)}`}
      >
        <span className="text-[10px] font-semibold uppercase tracking-wide opacity-85">Tot</span>
        <span className="text-[18px] font-semibold">{formatWeeks(cell.combinedWeeks)}</span>
      </span>
    </span>
  );
}

export function KeheStockLegend() {
  const items: { flag: StockFlag; label: string }[] = [
    { flag: "red", label: "Under 3 weeks" },
    { flag: "orange", label: "Under 5" },
    { flag: "yellow", label: "Under 7" },
    { flag: "green", label: "Heavy demand" },
  ];
  return (
    <ul className="mb-4 flex flex-wrap gap-3 text-xs">
      {items.map((item) => (
        <li key={item.flag} className="flex items-center gap-2">
          <span className={`inline-block h-3 w-3 rounded-full ${flagClass(item.flag)}`} />
          {item.label}
        </li>
      ))}
    </ul>
  );
}

function formatQty(value: number) {
  if (!Number.isFinite(value)) return "—";
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(value);
}

function formatWeeks(value: number) {
  if (!Number.isFinite(value)) return "—";
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

function flagClass(flag: StockFlag) {
  if (flag === "red") return "bg-[#e68a8a] text-[#0f172a]";
  if (flag === "orange") return "bg-[#e89b5e] text-[#0f172a]";
  if (flag === "yellow") return "bg-[#f2d98a] text-[#0f172a]";
  if (flag === "green") return "bg-[#9cc57a] text-[#0f172a]";
  return "bg-[#94a3b8] text-[#0f172a]";
}
