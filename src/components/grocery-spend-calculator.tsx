"use client";

import { useMemo, useState } from "react";
import { AccountStatusBadge } from "@/components/account-status-badge";
import { Panel } from "@/components/panel";
import { ScrollRegion } from "@/components/scroll-region";
import { GROCERY_ROI_TEMPLATE_DEFAULTS } from "@/lib/finance/grocery-roi-defaults";
import { projectGroceryRoi, type GroceryRoiAssumptions } from "@/lib/finance/grocery-roi-model";
import type { GroceryRetailerRow } from "@/lib/sources/finance-grocery";

const CUSTOM_ID = "__custom__";

export function GrocerySpendCalculator({
  retailers,
  periodLabel,
}: {
  retailers: GroceryRetailerRow[];
  periodLabel: string;
}) {
  const [selection, setSelection] = useState<string>(CUSTOM_ID);
  const [assumptions, setAssumptions] = useState<GroceryRoiAssumptions>({ ...GROCERY_ROI_TEMPLATE_DEFAULTS });

  const selected = retailers.find((row) => row.accountId === selection) ?? null;

  const projection = useMemo(() => projectGroceryRoi(assumptions), [assumptions]);

  return (
    <Panel title="Grocery spend (in ARK)" action="ROI calculator v1">
      <p className="mb-4 max-w-3xl text-sm text-muted">
        Model follows the Grocery ROI Parameters workbook: weekly sell-through, allowances, free fill, COGS, and
        fulfillment. Pick a grocery account from synced orders to see ARK revenue alongside the projection ({periodLabel}
        ). Adjust assumptions for a specific chain proposal.
      </p>

      <div className="mb-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="font-medium text-heading">Retailer (from ARK)</span>
          <select
            value={selection}
            onChange={(event) => setSelection(event.target.value)}
            className="rounded-lg border border-line bg-paper px-3 py-2 text-sm outline-none focus:border-lagoon"
          >
            <option value={CUSTOM_ID}>Custom scenario (template defaults)</option>
            {retailers.map((row) => (
              <option key={row.accountId} value={row.accountId}>
                {row.name} · {money(row.revenueLifetime)} lifetime
              </option>
            ))}
          </select>
        </label>
        {selected ? (
          <div className="rounded-[10px] border border-line bg-cream/60 px-3 py-2.5 text-sm">
            <p className="flex flex-wrap items-center gap-2 font-medium text-heading">
              {selected.name}
              {selected.accountStatus ? <AccountStatusBadge status={selected.accountStatus} /> : null}
            </p>
            <p className="mt-1 text-muted">
              {selected.industry}
              {selected.region ? ` · ${selected.region}` : ""}
            </p>
            <p className="mt-2 tabular-nums text-heading">
              ARK revenue — {money(selected.revenueInPeriod)} ({periodLabel}) · {money(selected.revenueLifetime)}{" "}
              lifetime
            </p>
            {selected.lastShip ? <p className="mt-1 text-xs text-muted">Last ship {selected.lastShip}</p> : null}
          </div>
        ) : (
          <p className="text-sm text-muted">
            No retailer selected — using the template&apos;s 9-location example. When ARK has grocery Industry Type
            accounts, they appear in the dropdown.
          </p>
        )}
      </div>

      <AssumptionGrid assumptions={assumptions} onChange={setAssumptions} />

      <dl className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <SummaryStat label="Annualized net profit (wk 52)" value={money(projection.annualizedProfit)} />
        <SummaryStat
          label="Annualized net margin"
          value={projection.annualizedNetMargin == null ? "—" : `${projection.annualizedNetMargin.toFixed(1)}%`}
        />
        <SummaryStat
          label="Free fill sell-through"
          value={
            projection.weeksToSellThroughFreeFill == null
              ? "—"
              : `${projection.weeksToSellThroughFreeFill.toFixed(1)} weeks`
          }
        />
        <SummaryStat
          label="Spend within parameter?"
          value={projection.spendWithinParameter ? "Yes" : "No"}
          tone={projection.spendWithinParameter ? "up" : "down"}
        />
      </dl>

      <ScrollRegion className="mt-4">
        <table className="w-full min-w-[720px] text-center text-xs">
          <thead className="uppercase tracking-[0.1em] text-muted">
            <tr>
              <th className="py-2 pr-2 font-medium">Week</th>
              <th className="py-2 pr-2 font-medium">Cans</th>
              <th className="py-2 pr-2 font-medium text-center">Gross rev.</th>
              <th className="py-2 pr-2 font-medium text-center">Net sales</th>
              <th className="py-2 pr-2 font-medium text-center">Gross profit</th>
              <th className="py-2 font-medium text-center">Net profit</th>
            </tr>
          </thead>
          <tbody>
            {projection.weeks.map((row) => (
              <tr key={row.week} className="border-t border-line">
                <td className="py-2 pr-2 font-medium">{row.week}</td>
                <td className="py-2 pr-2 tabular-nums">{Math.round(row.cans).toLocaleString()}</td>
                <td className="py-2 pr-2 text-center tabular-nums">{money(row.grossRevenue)}</td>
                <td className="py-2 pr-2 text-center tabular-nums">{money(row.netSales)}</td>
                <td className="py-2 pr-2 text-center tabular-nums">{money(row.grossProfit)}</td>
                <td className="py-2 text-center tabular-nums">{money(row.netProfit)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollRegion>
    </Panel>
  );
}

function AssumptionGrid({
  assumptions,
  onChange,
}: {
  assumptions: GroceryRoiAssumptions;
  onChange: (next: GroceryRoiAssumptions) => void;
}) {
  const fields: { key: keyof GroceryRoiAssumptions; label: string; step?: number }[] = [
    { key: "totalLocations", label: "Total locations", step: 1 },
    { key: "totalFacings", label: "Total facings", step: 1 },
    { key: "unitsSoldPerWeekPerSku", label: "Units / week / SKU", step: 1 },
    { key: "casesPerStorePerFlavorFreeFill", label: "Free-fill cases / store / flavor", step: 1 },
    { key: "priceToAccount", label: "Price to account ($/can)", step: 0.01 },
    { key: "cogsPerCan", label: "COGS ($/can)", step: 0.01 },
    { key: "fulfillmentCostPerCan", label: "Fulfillment ($/can)", step: 0.01 },
    { key: "freeFillCostPerCase", label: "Free-fill ($/case)", step: 0.1 },
    { key: "maximumAvailableMarketingSpend", label: "Max marketing spend", step: 100 },
  ];

  return (
    <div className="rounded-[10px] border border-line bg-paper px-3 py-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold text-heading">Assumptions</p>
        <button
          type="button"
          onClick={() => onChange({ ...GROCERY_ROI_TEMPLATE_DEFAULTS })}
          className="text-xs font-semibold uppercase tracking-[0.08em] text-link underline-offset-2 hover:underline"
        >
          Reset to template
        </button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {fields.map((field) => (
          <label key={field.key} className="flex flex-col gap-1 text-xs">
            <span className="font-medium text-muted">{field.label}</span>
            <input
              type="number"
              step={field.step ?? 1}
              value={assumptions[field.key]}
              onChange={(event) =>
                onChange({ ...assumptions, [field.key]: Number(event.target.value) || 0 })
              }
              className="rounded-lg border border-line bg-foam px-2 py-1.5 text-sm tabular-nums outline-none focus:border-lagoon"
            />
          </label>
        ))}
      </div>
      <p className="mt-3 text-xs text-muted">
        Allowances default to 6% (KEHE Connect BI 2% + term 2% + spoils 2%). Free-fill cost applies each modeled week
        per the workbook.
      </p>
    </div>
  );
}

function SummaryStat({
  label,
  value,
  tone = "flat",
}: {
  label: string;
  value: string;
  tone?: "up" | "down" | "flat";
}) {
  const toneClass = tone === "up" ? "text-up" : tone === "down" ? "text-hibiscus" : "text-heading";
  return (
    <div className="rounded-[10px] border border-line bg-cream/60 px-3 py-2.5">
      <dt className="text-xs font-semibold uppercase tracking-[0.1em] text-muted">{label}</dt>
      <dd className={`mt-1 font-display text-lg tabular-nums ${toneClass}`}>{value}</dd>
    </div>
  );
}

function money(value: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(value);
}