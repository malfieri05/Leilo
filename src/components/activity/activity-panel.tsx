import { ActivityActions, RegenerateSummaryButton } from "@/components/activity/activity-actions";
import { NotAvailable } from "@/components/directory/directory-ui";
import { Panel } from "@/components/panel";
import { readCallOutcomes } from "@/lib/activity/hubspot-read";
import { loadActivityFeed, loadCompanyContacts, type ActivityItem } from "@/lib/activity/queries";
import { resolveSubject, type SubjectType } from "@/lib/activity/subject";
import { loadSummaryState, SUMMARY_MODEL } from "@/lib/activity/summary";
import { activityWritesEnabled } from "@/lib/activity/write";
import { currentWriter } from "@/lib/activity/writer";
import { ensureSchema, getSql, leiloOrganizationId } from "@/lib/db";
import { geminiConfigured } from "@/lib/ask/prompt";
import { hubspotAccessToken } from "@/lib/sources/hubspot-api";

const TYPE_LABEL: Record<ActivityItem["type"], string> = {
  note: "Note",
  call: "Call",
  email: "Email",
  meeting: "Meeting",
  task: "Task",
};

const dateFormat = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

function when(iso: string) {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "—" : dateFormat.format(date);
}

function taskState(item: ActivityItem) {
  if (item.type !== "task") return null;
  if (item.status === "COMPLETED") return "Done";
  return item.overdue ? "Overdue" : "Open";
}

/** Activity section for an account, location or distributor page. Read-only unless writing is turned on. */
export async function ActivityPanel({
  type,
  id,
  openKind,
}: {
  type: SubjectType;
  id: string;
  openKind?: string | null;
}) {
  const sql = getSql();
  if (!sql) {
    return (
      <Panel title="Activity">
        <NotAvailable>The database is not connected, so activity cannot be shown.</NotAvailable>
      </Panel>
    );
  }
  await ensureSchema();
  const organizationId = await leiloOrganizationId(sql);
  const subject = await resolveSubject(sql, organizationId, type, id);
  if (!subject) return null;
  const companyIds = subject.companies.map((company) => company.hubspotId);
  const [feed, summary] = await Promise.all([
    loadActivityFeed(sql, organizationId, companyIds, 60),
    loadSummaryState(sql, organizationId, subject),
  ]);

  const writesOn = activityWritesEnabled();
  const writer = writesOn ? await currentWriter() : null;
  const contacts = writesOn && subject.hubspotId ? await loadCompanyContacts(sql, organizationId, [subject.hubspotId]) : [];
  const readToken = hubspotAccessToken();
  const outcomes = writesOn && readToken ? await readCallOutcomes(readToken) : [];
  const showLocation = type === "account";

  return (
    <Panel title="Activity" action={`${feed.total} in the last 12 months · from HubSpot`}>
      <SummaryBlock subjectType={type} subjectId={id} state={summary} />

      {writesOn && writer ? (
        <ActivityActions
          subjectType={type}
          subjectId={id}
          contacts={contacts.map((contact) => ({ id: contact.id, label: contact.name }))}
          owners={writer.ok ? writer.owners.map((owner) => ({ id: owner.id, label: owner.name })) : []}
          outcomes={outcomes.map((outcome) => ({ id: outcome.id, label: outcome.label }))}
          defaultOwnerId={
            writer.ok
              ? (writer.owners.find((owner) => owner.name === subject.ownerName)?.id ?? writer.owner.id)
              : null
          }
          openKind={openKind === "note" || openKind === "call" || openKind === "task" ? openKind : null}
          blockedReason={writer.ok ? null : writer.reason}
        />
      ) : null}

      {feed.items.length === 0 ? (
        <p className="py-3 text-sm text-muted">No recent activity.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-line/70">
          {feed.items.map((item) => {
            const state = taskState(item);
            return (
              <li key={`${item.type}:${item.id}`} className="flex flex-col gap-0.5 py-2.5 text-sm">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="text-xs text-muted">{when(item.occurredAt)}</span>
                  <span className="rounded-full bg-cream px-2 py-0.5 text-xs font-medium text-heading">
                    {TYPE_LABEL[item.type]}
                    {item.type === "call" && item.status ? `: ${item.status}` : ""}
                  </span>
                  {state ? (
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                        state === "Overdue" ? "bg-red-100 text-red-800" : state === "Done" ? "bg-green-100 text-green-800" : "bg-cream text-heading"
                      }`}
                    >
                      {state}
                      {item.dueAt && state !== "Done" ? ` · due ${when(item.dueAt)}` : ""}
                    </span>
                  ) : null}
                  {item.owner ? <span className="text-xs text-muted">{item.owner}</span> : null}
                  {showLocation && item.companyName && item.companyName !== subject.name ? (
                    <span className="text-xs text-muted">at {item.companyName}</span>
                  ) : null}
                  {item.fromApp ? <span className="text-xs text-muted">Logged from ARK</span> : null}
                  {item.url ? (
                    <a href={item.url} target="_blank" rel="noreferrer" className="ml-auto text-xs text-muted underline">
                      HubSpot
                    </a>
                  ) : null}
                </div>
                {item.title || item.body ? (
                  <p className="text-heading">
                    {item.title ? <span className="font-medium">{item.title}</span> : null}
                    {item.title && item.body ? ": " : null}
                    {item.body ? <span className="text-muted">{item.body.length > 220 ? `${item.body.slice(0, 219)}…` : item.body}</span> : null}
                  </p>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
      {feed.total > feed.items.length ? (
        <p className="pt-2 text-xs text-muted">Showing the newest {feed.items.length} of {feed.total}. Open the company in HubSpot for the rest.</p>
      ) : null}
      {!feed.emailsSynced ? (
        <p className="pt-2 text-xs text-muted">Emails are not included yet. The HubSpot read token needs the email read scope.</p>
      ) : null}
    </Panel>
  );
}

function SummaryBlock({
  subjectType,
  subjectId,
  state,
}: {
  subjectType: string;
  subjectId: string;
  state: Awaited<ReturnType<typeof loadSummaryState>>;
}) {
  if (state.kind === "no-activity") return null;
  if (state.kind === "unavailable") return null;
  return (
    <div className="mb-4 rounded-lg border border-line bg-cream/40 p-3 text-sm">
      <div className="mb-1 flex flex-wrap items-center gap-2">
        <span className="rounded-full bg-heading px-2 py-0.5 text-xs font-medium text-paper">AI summary</span>
        {state.kind === "ready" ? (
          <span className="text-xs text-muted">
            Generated {new Date(state.generatedAt).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" })} UTC
            {state.stale ? " · new activity since" : ""}
          </span>
        ) : null}
        {geminiConfigured() ? (
          <span className="ml-auto">
            <RegenerateSummaryButton
              subjectType={subjectType}
              subjectId={subjectId}
              label={state.kind === "ready" ? "Regenerate" : "Generate summary"}
            />
          </span>
        ) : null}
      </div>
      {state.kind === "ready" ? (
        <p className="text-heading">{state.summary}</p>
      ) : (
        <p className="text-muted">No summary yet for this company.</p>
      )}
      <p className="mt-1 text-xs text-muted">Written by {SUMMARY_MODEL} from the activity below. Kept in this app only, never saved to HubSpot.</p>
    </div>
  );
}
