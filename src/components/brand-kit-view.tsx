import { Panel } from "@/components/panel";
import { brandKitDriveLinks } from "@/lib/brand-kit-drives";
import { arkBrainDocumentOpenUrl } from "@/lib/sources/ark-brain/doc-config";

const openLinkClass =
  "mt-4 inline-flex w-fit items-center gap-2 rounded-lg bg-sky px-4 py-2 text-sm font-medium text-slate-deep transition hover:brightness-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky";

export function BrandKitView() {
  const links = brandKitDriveLinks();

  return (
    <div className="flex flex-col gap-6">
      <Panel title="Sales assets" action="Drive & Canva">
        <p className="mb-5 max-w-3xl text-sm text-muted">
          These files live in Google Drive or Canva. Each button opens that folder or sheet in a new tab. Sign in with
          your Leilo account if the site asks. Sales HQ does not sync these files.
        </p>
        <ul className="grid gap-4 lg:grid-cols-3">
          {links.map((item) => (
            <li key={item.id} className="flex flex-col rounded-[10px] border border-line bg-cream px-4 py-4">
              <p className="font-medium text-heading">{item.title}</p>
              <p className="mt-2 flex-1 text-sm leading-relaxed text-muted">{item.description}</p>
              {item.disabled || !item.url ? (
                <span className="mt-4 inline-flex w-fit items-center rounded-lg border border-line bg-sand px-4 py-2 text-sm font-medium text-muted">
                  Link coming soon
                </span>
              ) : (
                <a href={item.url} target="_blank" rel="noopener noreferrer" className={openLinkClass}>
                  {item.kind === "sheet"
                    ? "Open sheet"
                    : item.kind === "canva"
                      ? "Open folder in Canva"
                      : item.kind === "folder"
                        ? "Open folder in Drive"
                        : "Open file in Drive"}
                  <span aria-hidden>↗</span>
                </a>
              )}
            </li>
          ))}
        </ul>
      </Panel>
      <Panel title="ARK Brain" action="Google Doc">
        <p className="max-w-3xl text-sm text-muted">
          Company definitions, distributors, HubSpot fields, and the rules for each data source. This opens the live
          Google Doc.
        </p>
        <a href={arkBrainDocumentOpenUrl()} target="_blank" rel="noopener noreferrer" className={openLinkClass}>
          Open document
          <span aria-hidden>↗</span>
        </a>
      </Panel>
    </div>
  );
}
