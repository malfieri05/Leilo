"use client";

import { useState, useTransition } from "react";
import { loadMoreIssueRowsAction } from "@/app/(dashboard)/admin/data-issues/actions";
import { DataTable, Td, Th } from "@/components/directory/directory-ui";
import { formatCount } from "@/components/directory/format";
import type { IssueRow } from "@/lib/data-issues/detect";

/**
 * One issue list's table. Starts with the rows the page sent; "Show more" adds the next 100 from the same shared report
 * as the CSV, so every row can be reached on the page. The count and the CSV always cover every row.
 */
export function DataIssuesTable({
  type,
  count,
  columns,
  hasActions,
  builtAt,
  rows: initial,
}: {
  type: string;
  count: number;
  columns: string[];
  hasActions: boolean;
  /** When the page's copy of this list was built. Rows from a later build of the list are not mixed in. */
  builtAt: string;
  rows: IssueRow[];
}) {
  const [rows, setRows] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [changed, setChanged] = useState(false);
  const [pending, startTransition] = useTransition();
  const more = () =>
    startTransition(async () => {
      setError(null);
      const result = await loadMoreIssueRowsAction(type, rows.length);
      if (!result.ok) {
        setError(result.message);
        return;
      }
      if (result.builtAt !== builtAt || result.rows.length === 0) {
        setChanged(true);
        setError("This list has changed since the page loaded. Reload the page to see the new list.");
        return;
      }
      setRows((current) => [...current, ...result.rows]);
    });
  return (
    <>
      <DataTable>
        <thead>
          <tr>
            <Th>Record</Th>
            <Th>What is wrong</Th>
            {columns.map((column) => (
              <Th key={column}>{column}</Th>
            ))}
            <Th>HubSpot</Th>
            {hasActions ? <Th>Shortcuts</Th> : null}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              <Td>
                <span className="font-semibold text-heading">{row.name}</span>
              </Td>
              <Td muted>{row.detail}</Td>
              {columns.map((column) => (
                <Td key={column} muted>
                  <span className={/^[-\d.,$%]+$/.test(String(row.fields[column] ?? "")) ? "whitespace-nowrap tabular-nums" : ""}>
                    {row.fields[column] ?? "—"}
                  </span>
                </Td>
              ))}
              <Td>
                {row.hubspotUrl ? (
                  <a href={row.hubspotUrl} target="_blank" rel="noreferrer" className="name-link whitespace-nowrap">
                    Open in HubSpot
                  </a>
                ) : (
                  <span className="text-muted">No HubSpot record</span>
                )}
              </Td>
              {hasActions ? (
                <Td>
                  <span className="flex flex-wrap gap-x-3 gap-y-1">
                    {(row.actions ?? []).map((action) => (
                      <a key={action.label} href={action.href} className="name-link">
                        {action.label}
                      </a>
                    ))}
                  </span>
                </Td>
              ) : null}
            </tr>
          ))}
        </tbody>
      </DataTable>
      {count > rows.length ? (
        <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-muted">
          <span aria-live="polite">
            Showing {formatCount(rows.length)} of {formatCount(count)}. The CSV has all of them.
          </span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={more} disabled={pending || changed}>
            {pending ? "Loading…" : `Show ${formatCount(Math.min(100, count - rows.length))} more`}
          </button>
          {error ? (
            <span role="alert" className="text-hibiscus">
              {error}
            </span>
          ) : null}
        </p>
      ) : null}
    </>
  );
}
