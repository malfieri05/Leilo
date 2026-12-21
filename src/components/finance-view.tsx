import { PageNote } from "@/components/page-note";
import { GrocerySpendCalculator } from "@/components/grocery-spend-calculator";
import { Panel } from "@/components/panel";
import { financeResourceLinks } from "@/lib/finance-resource-links";
import type { GroceryFinanceContext } from "@/lib/sources/finance-grocery";

export function FinanceView({ grocery }: { grocery: Extract<GroceryFinanceContext, { state: "ready" }> }) {
  const links = financeResourceLinks();

  return (
    <div className="flex flex-col gap-4">
      <PageNote>
        Finance tools and source files for promotion math, billbacks, and accounting. Grocery spend uses synced retailer
        revenue plus the ROI template math below.
      </PageNote>

      <GrocerySpendCalculator retailers={grocery.retailers} periodLabel={grocery.periodLabel} />

      <ul className="grid gap-4 lg:grid-cols-2">
        {links.map((item) => (
          <li key={item.id} className="ark-surface flex flex-col px-5 py-4">
            <div className="flex items-start justify-between gap-3">
              <p className="font-display text-lg text-heading">{item.title}</p>
              <span
                className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.1em] ${
                  item.status === "live"
                    ? "bg-lime/50 text-heading"
                    : "border border-line bg-sand text-muted"
                }`}
              >
                {item.status === "live" ? "Linked" : "Planned"}
              </span>
            </div>
            <p className="mt-2 flex-1 text-sm leading-relaxed text-muted">{item.description}</p>
            {item.url ? (
              <a
                href={item.url}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-4 inline-flex w-fit items-center gap-2 rounded-lg border border-line bg-paper px-4 py-2 text-sm font-medium text-heading transition hover:border-lagoon hover:bg-foam"
              >
                {item.kind === "sheet" ? "Open workbook" : "Open"}
                <span aria-hidden className="text-muted">
                  ↗
                </span>
              </a>
            ) : (
              <span className="mt-4 inline-flex w-fit items-center rounded-lg border border-line bg-sand px-4 py-2 text-sm font-medium text-muted">
                Coming in ARK
              </span>
            )}
          </li>
        ))}
      </ul>

      {grocery.retailers.length === 0 ? (
        <Panel title="Grocery accounts in ARK">
          <p className="text-sm text-muted">
            No accounts with grocery Industry Type and revenue yet. Sync Shopify and HubSpot on Sources, set Industry Type
            on grocery retailers, then use region and period filters above.
          </p>
        </Panel>
      ) : null}
    </div>
  );
}