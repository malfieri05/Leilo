import { Suspense } from "react";
import { connection } from "next/server";
import { Panel } from "@/components/panel";
import { HubSpotSyncInfoTip } from "@/components/hubspot-sync-info-tip";
import { SourceInfoLink } from "@/components/source-info-link";
import { ImportForm, SyncAllButton, SyncButton } from "@/components/source-actions";
import { fileSources } from "@/lib/sources/catalog";
import { listSources } from "@/lib/sources/status";

export const metadata = { title: "Data Sources" };

/** HubSpot sync can approach Vercel Hobby’s 300s function cap; Pro allows higher. */
export const maxDuration = 300;

export default function SourcesPage() {
  return (
    <Suspense fallback={<Panel title="Connections">Loading source status.</Panel>}>
      <SourcesBody />
    </Suspense>
  );
}

async function SourcesBody() {
  await connection();
  const { database, error, rows } = await listSources();
  const canSyncAny = rows.some((row) => row.canSync);

  return (
    <>
      {!database ? (
        <p className="mb-4 text-sm text-hibiscus">
          DATABASE_URL is not set, so sync and file import are paused. The list below is the connection plan.
        </p>
      ) : null}
      {error ? <p className="mb-4 text-sm text-hibiscus">{error}</p> : null}

      <Panel title="Connections" action="One Leilo organization">
        <div className="mb-5">
          <SyncAllButton disabled={!canSyncAny} />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="text-xs uppercase tracking-[0.12em] text-muted">
              <tr>
                <th className="pb-3 font-medium">System</th>
                <th className="pb-3 font-medium">Method</th>
                <th className="pb-3 font-medium">Status</th>
                <th className="pb-3 font-medium">Last success</th>
                <th className="pb-3 font-medium">Action</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr
                  key={row.key}
                  className={
                    row.source === "hubspot"
                      ? "sources-hubspot-row border-t align-top"
                      : "border-t border-line align-top"
                  }
                >
                  <td className="py-3 font-medium">
                    <span className="inline-flex items-center gap-0.5">
                      {row.name}
                      {row.infoLink ? (
                        <SourceInfoLink href={row.infoLink.url} label={row.infoLink.label} />
                      ) : null}
                    </span>
                  </td>
                  <td className="max-w-xs py-3 text-muted">{row.method}</td>
                  <td className="py-3">
                    <span className="block">{row.status}</span>
                    {row.detail ? <span className="mt-1 block text-xs text-muted">{row.detail}</span> : null}
                  </td>
                  <td className="py-3 text-muted">
                    <span className="inline-flex items-center gap-2">
                      {row.source === "hubspot" ? <HubSpotSyncInfoTip /> : null}
                      <span>{row.lastSuccess}</span>
                    </span>
                  </td>
                  <td className="py-3">
                    {row.kind === "file" ? (
                      <span className="text-xs uppercase tracking-[0.08em] text-muted">Upload below</span>
                    ) : (
                      <SyncButton source={row.syncSource} disabled={!row.canSync} />
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      <div className="mt-6">
        <Panel title="File inbox" action="KEHE, UNFI, SPINS, DSD, SKU, promos">
          <p className="mb-4 text-sm text-muted">
            Upload the CSV export. Excel files need to be saved as CSV first. For KEHE, choose Chains and
            Stores or Stock Status. On DSD and Encompass, use the same partner name on every file from that
            distributor. For SPINS, choose the report and the 4-, 12-, 24-, or 52-week window. 4-packs and items
            under $2,000 stay out of SPINS views. For the SKU master list, upload the distributor pricelist CSV. For promotions, upload the KEHE and UNFI calendar CSV.
          </p>
          <ImportForm
            sources={fileSources.map((source) => ({ source: source.source, name: source.name }))}
          />
        </Panel>
      </div>
    </>
  );
}
