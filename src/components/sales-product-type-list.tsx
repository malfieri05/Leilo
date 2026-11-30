import { formatMoney as money } from "@/lib/format/money";

export function SalesProductTypeList({
  families,
  total,
  barClassName = "bg-sky/90",
}: {
  families: { family: string; revenue: number }[];
  total: number;
  barClassName?: string;
}) {
  if (families.length === 0) {
    return <p className="text-sm text-muted">No revenue in this period.</p>;
  }
  return (
    <ul className="flex flex-col gap-2.5">
      {families.map((family) => {
        const portion = total > 0 && family.revenue > 0 ? family.revenue / total : 0;
        return (
          <li key={family.family} className="rounded-xl border border-line/80 bg-cream/25 px-4 py-3">
            <div className="flex items-baseline justify-between gap-3">
              <span className="font-medium text-heading">{family.family}</span>
              <span className="tabular-nums text-sm text-ink">
                {family.revenue > 0 ? money(family.revenue) : "—"}
              </span>
            </div>
            {portion > 0 ? (
              <>
                <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-heading/[0.06]">
                  <div
                    className={`h-full rounded-full ${barClassName}`}
                    style={{ width: `${Math.min(100, Math.round(portion * 1000) / 10)}%` }}
                  />
                </div>
                <p className="mt-1.5 text-xs text-muted">{shareLabel(family.revenue, total)} of line revenue</p>
              </>
            ) : (
              <p className="mt-1 text-xs text-muted">No revenue in this period</p>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function shareLabel(part: number, whole: number) {
  if (whole <= 0) return "—";
  return `${Math.round((part / whole) * 100)}%`;
}