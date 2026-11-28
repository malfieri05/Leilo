import { Panel } from "@/components/panel";
import { marketingResourceLinks } from "@/lib/marketing-resource-links";

export function MarketingResourceShelves() {
  const links = marketingResourceLinks();

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {links.map((item) => (
        <Panel
          key={item.id}
          title={item.title}
          action={item.kind === "sheet" ? "Google Sheets" : "Google Drive"}
        >
          <p className="text-sm text-muted">{item.description}</p>
          <a
            href={item.url}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-4 inline-flex w-fit items-center gap-2 rounded-lg border border-line bg-paper px-4 py-2 text-sm font-medium text-heading transition hover:border-lagoon hover:bg-foam"
          >
            {item.kind === "sheet" ? "Open template" : "Open folder in Drive"}
            <span aria-hidden className="text-muted">
              ↗
            </span>
          </a>
        </Panel>
      ))}
    </div>
  );
}