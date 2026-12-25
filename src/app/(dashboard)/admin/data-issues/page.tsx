import { PageNote } from "@/components/page-note";
import { Suspense } from "react";
import { connection } from "next/server";
import type { Metadata } from "next";
import { Panel } from "@/components/panel";
import { DataIssuesTable } from "@/components/data-issues-table";
import { OldOrderDuplicates } from "@/components/old-order-duplicates";
import { DirectoryLoading, EmptyRows, Tile, TileGrid } from "@/components/directory/directory-ui";
import { formatCount } from "@/components/directory/format";
import { loadIssuePreview, type IssuePreviewList } from "@/lib/data-issues/detect";

export const metadata: Metadata = { title: "Data Issues" };

export default function DataIssuesPage() {
  return (
    <Suspense fallback={<DirectoryLoading title="Data Issues" />}>
      <DataIssuesResults />
    </Suspense>
  );
}

async function DataIssuesResults() {
  await connection();
  // Every count, and only the first rows of each list; "Show more" and the CSV reach the rest.
  const report = await loadIssuePreview();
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
      <OldOrderDuplicates />
      {report.groups.map((group) => (
        <section key={group.owner} className="issue-group ark-surface ark-surface-flat flex flex-col gap-4 p-4 sm:p-7">
          <div>
            <h2 className="font-display text-[1.625rem] leading-[1.15] text-heading">{group.label}</h2>
            <p className="text-sm text-muted">{group.note}</p>
          </div>
          {group.types.map((type) => {
            const list = report.lists.find((item) => item.type === type);
            return list ? <IssuePanel key={type} list={list} /> : null;
          })}
        </section>
      ))}
      <p className="text-xs text-muted">Checked {new Date(report.generatedAt).toLocaleString("en-US")}.</p>
    </div>
  );
}

function IssuePanel({ list }: { list: IssuePreviewList }) {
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
      {list.rows.length === 0 ? (
        <EmptyRows>None found.</EmptyRows>
      ) : (
        <DataIssuesTable
          type={list.type}
          count={list.count}
          columns={list.columns}
          hasActions={list.hasActions}
          builtAt={list.builtAt}
          rows={list.rows}
        />
      )}
    </Panel>
    </div>
  );
}
