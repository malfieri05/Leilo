"use client";

import Link from "next/link";
import { useState } from "react";
import { Panel } from "@/components/panel";
import { RunRateValue } from "@/components/run-rate";
import { ScrollRegion } from "@/components/scroll-region";
import { SlideToggle } from "@/components/slide-toggle";
import { formatMoney } from "@/lib/format/money";
import { normalizeStateCode } from "@/lib/dsd/territory-states";
import { formatShare } from "@/lib/format/share";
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
  title = "Leaders",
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
  title?: string;
}) {
  const [grain, setGrain] = useState<Grain>(lockedGrain ?? "location");
  const active = lockedGrain ?? grain;
  const rows = active === "location" ? locations : accounts;
  const nameHeader = active === "location" ? locationName : "Account";
  // Without the detail columns the panel sits half width, so city and state go under the name.
  const placeColumn = active === "location" && showDetail;

  return (
    <Panel
      title={title}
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
          <span className="badge badge-neutral">{periodLabel}</span>
        </div>
      }
    >
      {rows.length === 0 ? (
        <p className="text-sm text-muted">{emptyMessage}</p>
      ) : (
        <ScrollRegion tall={tall}>
          <table className={`sales-table w-full text-center text-sm ${showDetail ? "min-w-[1080px]" : ""}`}>
            <thead>
              <tr>
                <th className="pb-2">{nameHeader}</th>
                {placeColumn ? <th className="pb-2">City, state</th> : active === "account" ? <th className="pb-2">Locations</th> : null}
                <th className="pb-2">Revenue</th>
                <th className="pb-2">
                  % of total
                  <br />
                  revenue
                </th>
                <th className="pb-2">
                  % of channel
                  <br />
                  revenue
                </th>
                {active === "account" ? <th className="pb-2">Avg monthly revenue / location</th> : null}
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
                    {active === "location" && !placeColumn ? (
                      <span className="mt-0.5 block text-xs font-normal text-muted">{place(row.city, row.state)}</span>
                    ) : null}
                  </td>
                  {placeColumn ? (
                    <td className="py-3 text-muted">{place(row.city, row.state)}</td>
                  ) : active === "account" ? (
                    <td className="py-3 tabular text-ink">{row.locationCount.toLocaleString()}</td>
                  ) : null}
                  <td className="py-3 tabular text-ink">{formatMoney(row.revenue)}</td>
                  <td className="py-3 tabular text-ink">{formatShare(row.shareOfTotal)}</td>
                  <td className="py-3 tabular text-ink">
                    {formatShare(row.shareOfChannel)}
                    {row.mainChannel ? <span className="ml-1 inline-block text-xs text-muted">{row.mainChannel}</span> : null}
                  </td>
                  {active === "account" ? (
                    <td className="py-3 tabular text-ink">
                      <RunRateValue monthly={row.runRate?.monthly} tooEarly={row.runRate?.tooEarly} />
                      {row.runRate?.tooEarlyCount && !row.runRate.tooEarly ? (
                        <span className="mt-0.5 block text-xs text-muted">{row.runRate.tooEarlyCount.toLocaleString()} too early</span>
                      ) : null}
                    </td>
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

function place(city: string | null, state: string | null) {
  const code = state ? (normalizeStateCode(state) ?? state) : null;
  return [city, code].filter(Boolean).join(", ") || "—";
}
