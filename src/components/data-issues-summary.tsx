import Link from "next/link";
import { connection } from "next/server";
import { loadIssueCounts } from "@/lib/data-issues/detect";

/** Those two are already rows in the Needs attention card, with their own drill-down. */
const SHOWN_ELSEWHERE = new Set(["missing_industry_type", "unclassified_orders"]);

/** Server-rendered extra rows for the Needs attention card. Read-only; links to the Data issues page. */
export async function DataIssuesSummary() {
  await connection();
  const result = await loadIssueCounts();
  if (!result.ok) return null;
  const rows = result.counts.filter((row) => row.count > 0 && !SHOWN_ELSEWHERE.has(row.type));
  if (rows.length === 0) return null;
  return (
    <ul className="divide-y divide-line border-t border-line">
      {rows.map((row) => (
        <li key={row.type} className="flex flex-wrap items-center gap-3 py-3">
          <svg viewBox="0 0 20 20" className="h-[18px] w-[18px] shrink-0 text-warm" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M10 3 18 16.5H2L10 3ZM10 8.5v3.5M10 14.2v.01" />
          </svg>
          <div className="min-w-0 flex-1">
            <p className="text-sm text-heading">
              {row.title} <span className="font-semibold tabular-nums">{row.count.toLocaleString()}</span>
            </p>
            <p className="text-xs text-muted">Expected owner: {row.type.startsWith("followup_") ? "HubSpot company owner" : row.ownerLabel}</p>
          </div>
          <Link
            href={`/admin/data-issues#${row.type}`}
            className="btn btn-secondary btn-sm"
          >
            View
          </Link>
        </li>
      ))}
    </ul>
  );
}
