import { formatMoney } from "@/lib/format/money";
import type { ChannelPods } from "@/lib/sources/channel-pods";

export const PODS_BY_FLAVOR_TIP =
  "For each flavor, the LOCATIONS that bought it on a paid line item in this period. Can and Kava powder flavors are listed apart and never added together. A variety pack counts for every flavor in it, its revenue shared between them. What each line item counts as comes from the SKU crosswalk sheet.";

/** Locations per flavor, can flavors first, then Kava powder (drink-mix) flavors, in the crosswalk sheet's order. */
export function PodsByFlavorTable({ pods }: { pods: ChannelPods }) {
  const groups = [
    { label: `Can flavors · ${pods.canPods.toLocaleString("en-US")} PODs`, rows: pods.byFlavor.filter((row) => row.type === "Can") },
    {
      label: `Kava powder flavors · ${pods.mixPods.toLocaleString("en-US")} PODs`,
      rows: pods.byFlavor.filter((row) => row.type === "Drink mix"),
    },
  ].filter((group) => group.rows.length > 0);
  return (
    <table className="sales-table w-full text-center text-sm">
      <thead>
        <tr>
          <th className="pb-2">Flavor</th>
          <th className="pb-2">Locations</th>
          <th className="pb-2">Revenue</th>
        </tr>
      </thead>
      {groups.map((group) => (
        <tbody key={group.label}>
          <tr>
            <th colSpan={3} className="pt-3 pb-1 text-left text-xs font-medium uppercase tracking-wide text-muted">
              {group.label}
            </th>
          </tr>
          {group.rows.map((row) => (
            <tr key={`${row.type}:${row.flavor}`}>
              <td className="py-2 font-medium">{row.flavor}</td>
              <td className="py-2 tabular">{row.locations.toLocaleString("en-US")}</td>
              <td className="py-2 tabular text-muted">{formatMoney(row.revenue)}</td>
            </tr>
          ))}
        </tbody>
      ))}
    </table>
  );
}
