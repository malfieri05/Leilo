"use client";

import Link from "next/link";
import { useState } from "react";
import { Panel } from "@/components/panel";
import { ScrollRegion } from "@/components/scroll-region";
import { SlideToggle } from "@/components/slide-toggle";
import { formatMoney } from "@/lib/format/money";
import { normalizeStateCode } from "@/lib/dsd/territory-states";
import type { TopAccountRow } from "@/lib/sources/channel-trends";

type Grain = "location" | "account";

export function AccountLocationLeaders({
  locations,
  accounts,
  periodLabel,
  emptyMessage,
  locationName = "Account",
  showDetail = true,
  tall = false,
  grain: lockedGrain,
  infoTip,
  className,
}: {
  locations: TopAccountRow[];
  accounts: TopAccountRow[];
  periodLabel: string;
  emptyMessage: string;
  locationName?: string;
  /** City, SKUs, and industry. KEHE keeps revenue and place only. */
  showDetail?: boolean;
  tall?: boolean;
  /** Hides the toggle and shows one grain. */
  grain?: Grain;
  infoTip?: string;
  className?: string;
}) {
  const [grain, setGrain] = useState<Grain>(lockedGrain ?? "location");
  const active = lockedGrain ?? grain;
  const rows = active === "location" ? locations : accounts;
  const nameHeader = active === "location" ? locationName : "Account";

  return (
    <Panel
      title="Leaders"
      variant="refined"
      className={className}
      infoTip={infoTip}
      action={
        <div className="flex flex-wrap items-center justify-end gap-3">
          {lockedGrain ? null : (
            <SlideToggle
              label="Leaders grain"
              size="compact"
              value={grain}
              options={[
                { id: "location", label: "Locations" },
                { id: "account", label: "Accounts" },
              ]}
              onChange={setGrain}
            />
          )}
          <span className="rounded-full bg-cream/70 px-2.5 py-0.5 text-xs font-medium text-muted">{periodLabel}</span>
        </div>
      }
    >
      {rows.length === 0 ? (
        <p className="text-sm text-muted">{emptyMessage}</p>
      ) : (
        <ScrollRegion tall={tall}>
          <table className={`sales-table w-full text-center text-sm ${showDetail ? "min-w-[760px]" : ""}`}>
            <thead>
              <tr>
                <th className="pb-2">{nameHeader}</th>
                {active === "location" ? <th className="pb-2">City, state</th> : <th className="pb-2">Locations</th>}
                <th className="pb-2">Revenue</th>
                {active === "account" ? <th className="pb-2">Avg revenue / location</th> : null}
                {showDetail ? (
                  <>
                    <th className="pb-2">Can PODs</th>
                    <th className="pb-2">Kava powder PODs</th>
                    <th className="pb-2">Kava extract PODs</th>
                    <th className="pb-2">Kava flakes PODs</th>
                    <th className="pb-2">Industry type</th>
                  </>
                ) : null}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, index) => (
                <tr key={`${active}-${row.name}-${row.city ?? ""}-${row.state ?? ""}-${index}`}>
                  <td className="py-3 font-medium text-heading">
                    {row.href ? (
                      <Link href={row.href} className="name-link">
                        {row.name}
                      </Link>
                    ) : (
                      row.name
                    )}
                  </td>
                  {active === "location" ? (
                    <td className="py-3 text-muted">{place(row.city, row.state)}</td>
                  ) : (
                    <td className="py-3 tabular text-ink">{row.locationCount.toLocaleString()}</td>
                  )}
                  <td className="py-3 tabular text-ink">{formatMoney(row.revenue)}</td>
                  {active === "account" ? (
                    <td className="py-3 tabular text-ink">{averageRevenue(row.revenue, row.locationCount)}</td>
                  ) : null}
                  {showDetail ? (
                    <>
                      <td className="py-3 tabular">
                        {row.canPods === 0 && row.cansUnreported ? (
                          <span className="text-muted">Flavors not reported</span>
                        ) : (
                          row.canPods.toLocaleString()
                        )}
                      </td>
                      <td className="py-3 tabular">{row.mixPods.toLocaleString()}</td>
                      <td className="py-3 tabular">{row.extractPods.toLocaleString()}</td>
                      <td className="py-3 tabular">{row.flakesPods.toLocaleString()}</td>
                      <td className="py-3 text-muted">{row.industryType || "Needs a type"}</td>
                    </>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollRegion>
      )}
    </Panel>
  );
}

function averageRevenue(revenue: number, locations: number) {
  if (locations <= 0) return "—";
  return formatMoney(revenue / locations);
}

function place(city: string | null, state: string | null) {
  const code = state ? (normalizeStateCode(state) ?? state) : null;
  return [city, code].filter(Boolean).join(", ") || "—";
}
