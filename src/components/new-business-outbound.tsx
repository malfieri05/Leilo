import { Panel } from "@/components/panel";

type IntegrationRow = {
  name: string;
  summary: string;
  bullets: string[];
};

const LINKEDIN_ROWS: IntegrationRow[] = [
  {
    name: "HeyReach",
    summary: "LinkedIn sequences and reply tracking for outbound.",
    bullets: ["Campaign performance", "Inbox handoff", "Sequence status by rep"],
  },
  {
    name: "LinkedIn Sales Navigator",
    summary: "Lead lists, saved searches, and account research.",
    bullets: ["Saved lead lists", "InMail and connection cadence", "Account notes back to HubSpot"],
  },
];

const CALLER_ROWS: IntegrationRow[] = [
  {
    name: "Symbo",
    summary: "Dialer and call outcomes for outbound reps.",
    bullets: ["Call dispositions", "Rep activity", "Follow-up tasks"],
  },
  {
    name: "Ivee outbound folder",
    summary: "Shared workspace for caller research and account lists.",
    bullets: ["New account targets", "Revenue degeneration flags", "Territory call sheets"],
  },
];

const PLACEHOLDER_METRICS = ["—", "—", "—"];

export function NewBusinessOutboundScaffold() {
  return (
    <section aria-labelledby="outbound-heading" className="flex flex-col gap-4">
      <h2 id="outbound-heading" className="sr-only">
        Outbound channels
      </h2>
      <div className="grid gap-4 lg:grid-cols-2">
        <OutboundPanel
          title="Outbound LinkedIn"
          action="Coming soon"
          intro="LinkedIn outbound will connect HeyReach and Sales Navigator into this tab."
          buildNote="Add Agent Reach to the build for Outbound LinkedIn."
          rows={LINKEDIN_ROWS}
          metricLabels={["Active sequences", "Replies this week", "Meetings booked"]}
        />
        <OutboundPanel
          title="Outbound Callers"
          action="Coming soon"
          intro="Phone outbound will connect Symbo and the Ivee outbound folder for caller workflows."
          rows={CALLER_ROWS}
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
  buildNote,
  rows,
  metricLabels,
}: {
  title: string;
  action: string;
  intro: string;
  buildNote?: string;
  rows: IntegrationRow[];
  metricLabels: [string, string, string];
}) {
  return (
    <Panel title={title} action={action}>
      <p className="text-sm text-muted">{intro}</p>

      {buildNote ? (
        <p className="mt-3 rounded-2xl border border-lagoon/35 bg-foam px-3 py-2.5 text-sm text-heading">{buildNote}</p>
      ) : null}

      <dl className="mt-4 grid grid-cols-3 gap-3">
        {metricLabels.map((label) => (
          <div key={label} className="rounded-[10px] border border-line bg-paper px-3 py-3">
            <dt className="text-[0.65rem] font-semibold uppercase tracking-[0.12em] text-muted">{label}</dt>
            <dd className="mt-1 font-display text-2xl text-heading">{PLACEHOLDER_METRICS[0]}</dd>
            <dd className="mt-1 text-xs text-muted">No data yet</dd>
          </div>
        ))}
      </dl>

      <ul className="mt-5 divide-y divide-line">
        {rows.map((row) => (
          <li key={row.name} className="flex flex-col gap-2 py-4 first:pt-0 last:pb-0">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <p className="font-medium text-heading">{row.name}</p>
              <span className="rounded-full bg-sand px-2 py-0.5 text-[0.65rem] font-semibold uppercase tracking-wide text-muted">
                Planned
              </span>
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
        Connectors and deep links will land here. Sync on Sources will not change until integrations ship.
      </p>
    </Panel>
  );
}