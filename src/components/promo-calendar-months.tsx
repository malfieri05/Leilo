import {
  buildPromoYearSheet,
  monthName,
  PROMO_SHEET_LINES,
  type PromoQuery,
  type PromoSheetCell,
} from "@/lib/sources/promo-model";
import type { PromoAgendaRow } from "@/lib/sources/promo-overview";
import type { PromoMatrixRow } from "@/lib/sources/types";

const MONTHS = Array.from({ length: 12 }, (_, index) => index + 1);

export function PromoCalendarMonths({
  events,
  matrix,
  query,
}: {
  events: PromoAgendaRow[];
  matrix: { months: string[]; rows: PromoMatrixRow[] };
  query: PromoQuery;
}) {
  const accounts = buildPromoYearSheet({
    year: query.year,
    channel: query.channel,
    months: matrix.months,
    rows: matrix.rows,
    events,
  });

  if (accounts.length === 0) {
    return <p className="text-sm text-muted">No promotions in {query.year} for this channel. Sync the calendar on Sources.</p>;
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3 text-xs text-muted">
        <LegendSwatch label="Planned" className="bg-[#d9ead3]" />
        <LegendSwatch label="Submitted" className="bg-[#fff2cc]" />
        <LegendSwatch label="Cancelled" className="bg-[#f4cccc] line-through" />
        <LegendSwatch label="Hold" className="bg-sand" />
      </div>
      <div className="overflow-x-auto">
        <table className="min-w-max border-collapse text-left text-[11px] leading-snug">
          <thead>
            <tr className="bg-heading text-paper">
              <th className="sticky left-0 z-20 w-36 min-w-36 border border-line bg-heading px-2 py-2 font-medium">Key account</th>
              <th className="sticky left-36 z-20 w-28 min-w-28 border border-line bg-heading px-2 py-2 font-medium">Distributor</th>
              <th className="sticky left-64 z-20 w-28 min-w-28 border border-line bg-heading px-2 py-2 font-medium" />
              {MONTHS.map((month) => (
                <th key={month} className="min-w-36 border border-paper/25 px-2 py-2 text-center font-medium">
                  {monthName(month)}
                </th>
              ))}
              <th className="min-w-56 border border-paper/25 px-2 py-2 font-medium">Notes</th>
            </tr>
          </thead>
          <tbody>
            {accounts.map((account, accountIndex) => {
              const stripe = accountIndex % 2 === 1;
              return PROMO_SHEET_LINES.map((line, lineIndex) => (
                <tr key={`${account.key}-${line.id}`}>
                  {lineIndex === 0 ? (
                    <th
                      rowSpan={PROMO_SHEET_LINES.length}
                      className={`sticky left-0 z-10 w-36 min-w-36 border border-line px-2 py-2 align-top font-semibold text-heading ${stripe ? "bg-sand" : "bg-paper"}`}
                    >
                      {account.account}
                    </th>
                  ) : null}
                  {lineIndex === 0 ? (
                    <td
                      rowSpan={PROMO_SHEET_LINES.length}
                      className={`sticky left-36 z-10 w-28 min-w-28 border border-line px-2 py-2 align-top text-muted ${stripe ? "bg-sand" : "bg-paper"}`}
                    >
                      {account.distributor || "—"}
                    </td>
                  ) : null}
                  <th
                    className={`sticky left-64 z-10 w-28 min-w-28 border border-line px-2 py-1.5 text-left font-medium text-muted ${stripe ? "bg-sand" : "bg-paper"}`}
                  >
                    {line.label}
                  </th>
                  {account.months.map((month, monthIndex) => (
                    <SheetCellView key={`${account.key}-${line.id}-${monthIndex}`} cell={month[line.id]} />
                  ))}
                  {lineIndex === 0 ? (
                    <td
                      rowSpan={PROMO_SHEET_LINES.length}
                      className={`max-w-64 border border-line px-2 py-2 align-top whitespace-pre-wrap break-words text-muted ${stripe ? "bg-sand" : "bg-paper"}`}
                    >
                      {account.notes || ""}
                    </td>
                  ) : null}
                </tr>
              ));
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function SheetCellView({ cell }: { cell: PromoSheetCell }) {
  return (
    <td className={`max-w-48 border border-line px-2 py-1.5 align-top whitespace-pre-wrap break-words ${cellTone(cell)}`} title={cell.text}>
      {cell.text}
    </td>
  );
}

function cellTone(cell: PromoSheetCell) {
  if (!cell.text || !cell.status) return "bg-paper text-heading";
  if (cell.status === "cancelled") return "bg-[#f4cccc] text-slate line-through";
  if (cell.status === "submitted") return "bg-[#fff2cc] text-slate";
  if (cell.status === "hold") return "bg-sand text-heading";
  if (cell.status === "planned" || cell.status === "active") return "bg-[#d9ead3] text-slate";
  return "bg-paper text-heading";
}

function LegendSwatch({ label, className }: { label: string; className: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={`inline-block h-3 w-5 rounded-[3px] border border-line ${className}`} />
      {label}
    </span>
  );
}
