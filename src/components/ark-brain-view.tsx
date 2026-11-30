import Link from "next/link";
import { Panel } from "@/components/panel";
import type { ArkBrainOverview } from "@/lib/sources/ark-brain/overview";

function formatWhen(iso: string | null) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export function ArkBrainView({ overview }: { overview: ArkBrainOverview }) {
  const liveUrl = overview.snapshot?.sourceUrl;

  return (
  <>
    <Panel title="Live document">
      <p className="text-sm text-muted">
        Weston keeps the canonical ARK Brain in Google Docs. Sync on{" "}
        <Link href="/sources" className="font-medium text-lagoon underline-offset-2 hover:underline">
          Sources
        </Link>{" "}
        (ARK Brain row) pulls the latest plain-text export into this workspace.
      </p>
      <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
        <div>
          <dt className="font-semibold text-heading">Google Doc</dt>
          <dd className="mt-1">
            {liveUrl ? (
              <a href={liveUrl} target="_blank" rel="noreferrer" className="text-lagoon underline-offset-2 hover:underline">
                Open in Google Docs
              </a>
            ) : (
              <span className="text-muted">Set GOOGLE_SERVICE_ACCOUNT_JSON and sync once.</span>
            )}
          </dd>
        </div>
        <div>
          <dt className="font-semibold text-heading">Last synced here</dt>
          <dd className="mt-1 text-muted">{formatWhen(overview.snapshot?.updatedAt ?? null)}</dd>
        </div>
        <div>
          <dt className="font-semibold text-heading">Last edited in Drive</dt>
          <dd className="mt-1 text-muted">{formatWhen(overview.snapshot?.driveModifiedAt ?? null)}</dd>
        </div>
        <div>
          <dt className="font-semibold text-heading">Title</dt>
          <dd className="mt-1 text-muted">{overview.snapshot?.title ?? "Not synced yet"}</dd>
        </div>
      </dl>
      {overview.error ? <p className="mt-4 text-sm text-hibiscus">{overview.error}</p> : null}
      {!overview.configured ? (
        <p className="mt-4 text-sm text-muted">ARK Brain sync needs GOOGLE_SERVICE_ACCOUNT_JSON with Viewer access to the doc.</p>
      ) : null}
    </Panel>
  </>
  );
}

export function ArkBrainDocument({ body }: { body: string | null }) {
  return (
    <Panel title="Document">
      {body ? (
        <div className="max-h-[70vh] overflow-auto rounded-md border border-line bg-paper p-4">
          <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-body">{body}</pre>
        </div>
      ) : (
        <p className="text-sm text-muted">
          No snapshot in the database yet. Share the doc with the service account, then run Sync on the ARK Brain source.
        </p>
      )}
    </Panel>
  );
}