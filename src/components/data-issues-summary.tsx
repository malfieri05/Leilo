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
    <ul className="divide-y divide-line/70 border-t border-line/70">
      {rows.map((row) => (
        <li key={row.type} className="flex flex-wrap items-center gap-3 py-2.5">
          <svg viewBox="0 0 20 20" className="h-4 w-4 shrink-0 text-warm" aria-hidden>
            <path
              fill="currentColor"
              d="M10 2.2 18.4 17H1.6L10 2.2Zm0 5.1c-.5 0-.8.3-.8.8v3.4c0 .5.3.8.8.8s.8-.3.8-.8V8.1c0-.5-.3-.8-.8-.8Zm0 7.3a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z"
            />
          </svg>
          <div className="min-w-0 flex-1">
            <p className="text-sm text-heading">
              {row.title} <span className="font-semibold tabular-nums">{row.count.toLocaleString()}</span>
            </p>
            <p className="text-xs text-muted">Expected owner: {row.type.startsWith("followup_") ? "HubSpot company owner" : row.ownerLabel}</p>
          </div>
          <Link
            href={`/admin/data-issues#${row.type}`}
            className="rounded-[10px] border border-line px-2.5 py-1 text-sm font-medium text-heading outline-none hover:border-heading/30 focus-visible:ring-2 focus-visible:ring-lime"
          >
            View
          </Link>
        </li>
      ))}
    </ul>
  );
}
