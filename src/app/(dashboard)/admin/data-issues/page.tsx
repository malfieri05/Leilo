import { PageNote } from "@/components/page-note";
import { Suspense } from "react";
import { connection } from "next/server";
import type { Metadata } from "next";
import { Panel } from "@/components/panel";
import { DataTable, DirectoryLoading, EmptyRows, Td, Th, Tile, TileGrid } from "@/components/directory/directory-ui";
import { formatCount } from "@/components/directory/format";
import { loadIssueReport, type IssueList } from "@/lib/data-issues/detect";

export const metadata: Metadata = { title: "Data issues" };

const PREVIEW_ROWS = 50;

export default function DataIssuesPage() {
  return (
    <Suspense fallback={<DirectoryLoading title="Data issues" />}>
      <DataIssuesResults />
    </Suspense>
  );
}

async function DataIssuesResults() {
  await connection();
  const report = await loadIssueReport();
  if (!report.ok) {
    return (
      <Panel title="Data issues">
        <p className="text-sm text-hibiscus">{report.message}</p>
      </Panel>
    );
  }
  const total = report.lists.reduce((sum, list) => sum + list.count, 0);
  return (
    <div className="flex flex-col gap-6">
      <PageNote>
        The app only reports these. It never edits HubSpot. Each group is the workflow or scheduled task expected to keep that
        field right, so a growing count points at the one that is behind. Scheduled tasks can read the same lists from{" "}
        <code className="rounded-md bg-sand px-1.5 py-0.5 text-xs text-heading">/api/data-issues</code>.
      </PageNote>
      <TileGrid>
        <Tile label="Open issues" value={formatCount(total)} detail={`${report.lists.length} checks`} />
        {report.groups.map((group) => (
          <Tile key={group.owner} label={group.label} value={formatCount(group.total)} detail={group.note} />
        ))}
      </TileGrid>
      {report.groups.map((group) => (
        <section key={group.owner} className="issue-group ark-surface ark-surface-flat flex flex-col gap-4 p-4 sm:p-7">
          <div>
            <h2 className="font-display text-[1.625rem] leading-[1.15] text-heading">{group.label}</h2>
            <p className="text-sm text-muted">{group.note}</p>
          </div>
          {group.issues.map((list) => (
            <IssuePanel key={list.type} list={list} />
          ))}
        </section>
      ))}
      <p className="text-xs text-muted">Checked {new Date(report.generatedAt).toLocaleString("en-US")}.</p>
    </div>
  );
}

function IssuePanel({ list }: { list: IssueList }) {
  const shown = list.rows.slice(0, PREVIEW_ROWS);
  const hasActions = shown.some((row) => row.actions?.length);
  const columns = [...new Set(shown.flatMap((row) => Object.keys(row.fields)))].slice(0, 5);
  return (
    <div id={list.type} className="scroll-mt-4">
    <Panel csv={false} title={list.title} action={`${formatCount(list.count)} ${list.count === 1 ? "record" : "records"}`}>
      <div className="mb-3 flex flex-col gap-1 text-sm">
        <p className="text-muted">{list.explanation}</p>
        <p className="text-muted">
          HubSpot property: <span className="font-medium text-heading">{list.propertyLabel}</span> (
          <code className="text-xs text-heading">{list.property}</code>). Expected owner:{" "}
          <span className="font-medium text-heading">
            {list.owner === "sales-follow-up" ? "the HubSpot company owner (Owner column)" : list.ownerLabel}
          </span>
          .
        </p>
        <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <a
            href={`/admin/data-issues/csv?type=${list.type}`}
            className="btn btn-secondary btn-sm"
          >
            Download CSV
          </a>
          <span className="text-xs text-muted">
            JSON at <code className="[overflow-wrap:anywhere]">/api/data-issues?type={list.type}</code>
          </span>
        </p>
      </div>
      {shown.length === 0 ? (
        <EmptyRows>None found.</EmptyRows>
      ) : (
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
              {shown.map((row) => (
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
                      <a
                        href={row.hubspotUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="name-link whitespace-nowrap"
                      >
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
                          <a
                            key={action.label}
                            href={action.href}
                            className="name-link"
                          >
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
          {list.count > shown.length ? (
            <p className="mt-2 text-xs text-muted">
              Showing the first {formatCount(shown.length)} of {formatCount(list.count)}. Download the CSV for all of them.
            </p>
          ) : null}
        </>
      )}
    </Panel>
    </div>
  );
}
