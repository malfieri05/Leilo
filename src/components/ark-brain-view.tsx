import { Panel } from "@/components/panel";

const HOLDS = [
  { title: "Definitions", detail: "Location, account, POD, Customer Type, Industry Type and the other terms the numbers use." },
  { title: "Company info", detail: "Who we are, the team, products, sales channels, distributors and pricing assumptions." },
  { title: "HubSpot properties", detail: "What each field on a HubSpot company record means." },
  { title: "Rules and key links", detail: "How each data source is used, plus the docs, sheets, folders and portals people need." },
];

export function ArkBrainView({ docUrl }: { docUrl: string }) {
  return (
    <Panel title="What ARK Brain is" csv={null}>
      <p className="max-w-3xl text-sm leading-relaxed text-body">
        ARK Brain is Leilo&apos;s central knowledge base, kept in one Google Doc. The team and our AI tools both go by it. If
        something else disagrees with ARK Brain, ARK Brain is right. When a definition changes, update it there first.
      </p>
      <dl className="mt-5 grid max-w-4xl gap-x-8 gap-y-4 sm:grid-cols-2">
        {HOLDS.map((item) => (
          <div key={item.title}>
            <dt className="text-sm font-semibold text-heading">{item.title}</dt>
            <dd className="mt-0.5 text-sm text-muted">{item.detail}</dd>
          </div>
        ))}
      </dl>
      <a href={docUrl} target="_blank" rel="noreferrer" className="btn btn-primary mt-6 inline-flex">
        Open ARK Brain
        <span className="sr-only"> (Google Doc, new tab)</span>
      </a>
      <p className="mt-3 text-xs text-muted">Opens in Google Docs. You need access to the doc.</p>
    </Panel>
  );
}
