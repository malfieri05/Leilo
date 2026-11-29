import { Panel } from "@/components/panel";
import { loadHeyreachOutboundSnapshot } from "@/lib/heyreach/client";
import { iveeOutboundFolderUrl } from "@/lib/outbound-resource-links";

const HEYREACH_APP_URL = "https://app.heyreach.io/app/";

type IntegrationRow = {
  name: string;
  summary: string;
  bullets: string[];
  href?: string;
  status?: "planned" | "drive" | "api";
};

type MetricTile = {
  value: string;
  note: string;
};

export async function NewBusinessOutboundScaffold() {
  const heyreach = await loadHeyreachOutboundSnapshot();

  const linkedinRows: IntegrationRow[] = [
    {
      name: "HeyReach",
      summary: "LinkedIn sequences and reply tracking for outbound.",
      bullets: ["Campaign performance", "Inbox handoff", "Sequence status by rep"],
      href: HEYREACH_APP_URL,
      status: heyreach.state === "ready" ? "api" : "planned",
    },
    {
      name: "LinkedIn Sales Navigator",
      summary: "Lead lists, saved searches, and account research.",
      bullets: ["Saved lead lists", "InMail and connection cadence", "Account notes back to HubSpot"],
    },
  ];

  const callerRows: IntegrationRow[] = [
    {
      name: "Symbo",
      summary: "Dialer and call outcomes for outbound reps.",
      bullets: ["Call dispositions", "Rep activity", "Follow-up tasks"],
      href: "https://app.symbo.ai/",
    },
    {
      name: "Ivee outbound folder",
      summary: "Shared workspace for caller research and account lists.",
      bullets: ["New account targets", "Revenue degeneration flags", "Territory call sheets"],
      href: iveeOutboundFolderUrl(),
      status: "drive",
    },
  ];

  const linkedinMetrics: [MetricTile, MetricTile, MetricTile] =
    heyreach.state === "ready"
      ? [
          {
            value: String(heyreach.activeCampaigns),
            note: `${heyreach.totalCampaigns} campaigns in workspace`,
          },
          { value: "—", note: "Replies need HeyReach webhooks" },
          { value: "—", note: "Meetings not in API v1" },
        ]
      : [
          { value: "—", note: heyreach.state === "error" ? heyreach.message : "Set HEYREACH_API_KEY" },
          { value: "—", note: "No data yet" },
          { value: "—", note: "No data yet" },
        ];

  return (
    <section aria-labelledby="outbound-heading" className="flex flex-col gap-4">
      <h2 id="outbound-heading" className="sr-only">
        Outbound channels
      </h2>
      <div className="grid gap-4 lg:grid-cols-2">
        <OutboundPanel
          title="Outbound LinkedIn"
          action={heyreach.state === "ready" ? "HeyReach API connected" : "Coming soon"}
          intro="LinkedIn outbound pulls campaign counts from HeyReach when HEYREACH_API_KEY is set. Replies and meetings still need webhooks."
          rows={linkedinRows}
          metricLabels={["Active sequences", "Replies this week", "Meetings booked"]}
          metrics={linkedinMetrics}
          heyreachNote={
            heyreach.state === "ready"
              ? `${heyreach.leadsInProgress.toLocaleString()} leads in progress across campaigns.`
              : heyreach.state === "error"
                ? heyreach.message
                : undefined
          }
        />
        <OutboundPanel
          title="Outbound Callers"
          action="Symbo webhook + Ivee Drive"
          intro="Phone outbound uses Symbo webhooks into ARK and the Ivee outbound folder for caller research."
          rows={callerRows}
          metricLabels={["Calls logged", "Accounts flagged", "Win-backs queued"]}
        />
      </div>
    </section>
  );
}

function OutboundPanel({
  title,
  action,
  intro,
  rows,
  metricLabels,
  metrics,
  heyreachNote,
}: {
  title: string;
  action: string;
  intro: string;
  rows: IntegrationRow[];
  metricLabels: [string, string, string];
  metrics?: [MetricTile, MetricTile, MetricTile];
  heyreachNote?: string;
}) {
  const tiles = metrics ?? [
    { value: "—", note: "No data yet" },
    { value: "—", note: "No data yet" },
    { value: "—", note: "No data yet" },
  ];

  return (
    <Panel title={title} action={action}>
      <p className="text-sm text-muted">{intro}</p>
      {heyreachNote ? <p className="mt-2 text-sm text-heading">{heyreachNote}</p> : null}

      <dl className="mt-4 grid grid-cols-3 gap-3">
        {metricLabels.map((label, index) => (
          <div key={label} className="rounded-[10px] border border-line bg-paper px-3 py-3">
            <dt className="text-[0.65rem] font-semibold uppercase tracking-[0.12em] text-muted">{label}</dt>
            <dd className="mt-1 font-display text-2xl text-heading">{tiles[index].value}</dd>
            <dd className="mt-1 text-xs text-muted">{tiles[index].note}</dd>
          </div>
        ))}
      </dl>

      <ul className="mt-5 divide-y divide-line">
        {rows.map((row) => (
          <li key={row.name} className="flex flex-col gap-2 py-4 first:pt-0 last:pb-0">
            <div className="flex flex-wrap items-start justify-between gap-2">
              {row.href ? (
                <a
                  href={row.href}
                  target="_blank"
                  rel="noreferrer"
                  className="font-medium text-heading underline decoration-line underline-offset-2 hover:text-lagoon-deep"
                >
                  {row.name}
                </a>
              ) : (
                <p className="font-medium text-heading">{row.name}</p>
              )}
              <StatusBadge status={row.status} />
            </div>
            <p className="text-sm text-muted">{row.summary}</p>
            <ul className="list-inside list-disc text-sm text-muted">
              {row.bullets.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </li>
        ))}
      </ul>

      <p className="mt-4 text-xs text-muted">
        Connectors and deep links land here. Campaign metrics read from HeyReach API; call events from Symbo webhooks.
      </p>
    </Panel>
  );
}

function StatusBadge({ status }: { status?: IntegrationRow["status"] }) {
  if (status === "drive") {
    return (
      <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[0.65rem] font-semibold uppercase tracking-wide text-emerald-800">
        In Drive
      </span>
    );
  }
  if (status === "api") {
    return (
      <span className="rounded-full bg-sky/20 px-2 py-0.5 text-[0.65rem] font-semibold uppercase tracking-wide text-lagoon-deep">
        API connected
      </span>
    );
  }
  return (
    <span className="rounded-full bg-sand px-2 py-0.5 text-[0.65rem] font-semibold uppercase tracking-wide text-muted">
      Planned
    </span>
  );
}