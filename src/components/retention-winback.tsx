import { ScrollRegion } from "@/components/scroll-region";
import { formatMoney } from "@/lib/format/money";
import type { RetentionBreakout } from "@/lib/sources/cohort-retention";
import type { WinBackRetailer } from "@/lib/sources/sales-overview";

export function RetentionWinBack({
  winBackCount,
  buyerCount,
  breakout,
  retailers,
}: {
  winBackCount: number;
  buyerCount: number;
  breakout: RetentionBreakout[];
  retailers: WinBackRetailer[];
}) {
  const firstChannel = breakout.findIndex((row) => row.kind === "channel");
  return (
    <div>
      <p className="mb-1 text-xs font-medium uppercase tracking-[0.12em] text-muted">Win-back</p>
      <p className="text-sm text-heading">
        {winBackCount.toLocaleString()} retailers · {share(winBackCount, buyerCount)} of{" "}
        {buyerCount.toLocaleString()} that ordered in the past 365 days
      </p>
      <p className="mb-4 mt-1 text-sm text-muted">
        One or two paid orders ever, and the last one more than 90 days ago. Direct, KEHE, and DSD only. This ignores
        the period filter.
      </p>
      <div className="overflow-x-auto">
        <table className="sales-table w-full min-w-[640px] text-left text-sm">
          <thead>
            <tr>
              <th className="pb-2">Group</th>
              <th className="pb-2 text-right">Win-back</th>
              <th className="pb-2 text-right">Ordered in 365 days</th>
              <th className="pb-2 text-right">Share</th>
            </tr>
          </thead>
          <tbody>
            {breakout.map((row, index) => (
              <tr key={`${row.kind}-${row.group}`} className={index === firstChannel ? "border-t border-line" : ""}>
                <td className="py-3 font-medium">{row.group}</td>
                <td className="py-3 text-right tabular-nums">{row.winBack.toLocaleString()}</td>
                <td className="py-3 text-right tabular-nums">{row.buyers.toLocaleString()}</td>
                <td className="py-3 text-right tabular-nums">{share(row.winBack, row.buyers)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mb-2 mt-6 text-xs font-medium uppercase tracking-[0.12em] text-muted">Retailers</p>
      {retailers.length === 0 ? (
        <p className="text-sm text-muted">No retailers match.</p>
      ) : (
        <ScrollRegion tall>
          <table className="sales-table w-full min-w-[880px] text-left text-sm">
            <thead>
              <tr>
                <th className="pb-2">Retailer</th>
                <th className="pb-2">Industry type</th>
                <th className="pb-2">Channel</th>
                <th className="pb-2">Owner</th>
                <th className="pb-2 text-right">Orders</th>
                <th className="pb-2">Last order</th>
                <th className="pb-2 text-right">Lifetime revenue</th>
              </tr>
            </thead>
            <tbody>
              {retailers.map((retailer) => (
                <tr key={retailer.id}>
                  <td className="py-3 font-medium">
                    {retailer.hubspotUrl ? (
                      <a href={retailer.hubspotUrl} target="_blank" rel="noreferrer" className="text-heading underline">
                        {retailer.name}
                      </a>
                    ) : (
                      retailer.name
                    )}
                  </td>
                  <td className="py-3">{retailer.industryType}</td>
                  <td className="py-3">{retailer.channel}</td>
                  <td className="py-3">{retailer.owner ?? "—"}</td>
                  <td className="py-3 text-right tabular-nums">{retailer.orders}</td>
                  <td className="py-3 tabular-nums">{formatDay(retailer.lastOrder)}</td>
                  <td className="py-3 text-right tabular-nums">{formatMoney(retailer.lifetimeRevenue)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollRegion>
      )}
    </div>
  );
}

function share(part: number, whole: number) {
  if (whole <= 0) return "—";
  return `${Math.round((part / whole) * 100)}%`;
}

function formatDay(iso: string) {
  const [year, month, day] = iso.split("-").map(Number);
  if (!year || !month || !day) return iso;
  return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}
