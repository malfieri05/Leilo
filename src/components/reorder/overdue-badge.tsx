import Link from "next/link";
import { InfoTip } from "@/components/info-tip";
import { formatCount } from "@/components/directory/format";
import { gapText, type ReorderRow } from "@/lib/reorder/model";
import { REORDER_TIP } from "@/lib/reorder/tips";

/**
 * "Overdue to reorder" on account and location pages. `rows` are the overdue locations, most overdue first; nothing
 * shows when there are none. A single store shows its gap, a chain shows how many of its locations are overdue.
 */
export function OverdueBadge({ rows, multi, accountId }: { rows: ReorderRow[]; multi: boolean; accountId?: string }) {
  if (rows.length === 0) return null;
  const [first] = rows;
  const single = !multi || rows.length === 1;
  const detail = single
    ? `${multi ? `${first.name}: ` : ""}usually every ${gapText(first.gapDays)}, ${formatCount(first.daysSince)} days since the last order`
    : `${formatCount(rows.length)} locations`;
  const text = `Overdue to reorder · ${detail}`;
  const badge = "badge badge-warning !whitespace-normal";
  return (
    <>
      {multi && accountId ? (
        <Link href={`/accounts?level=locations&overdue=1&account=${accountId}`} className={`${badge} hover:underline`}>
          {text}
        </Link>
      ) : (
        <span className={badge}>{text}</span>
      )}
      <InfoTip text={REORDER_TIP} ariaLabel="How overdue to reorder is worked out" />
    </>
  );
}
