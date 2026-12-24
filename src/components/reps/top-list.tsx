"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { BuysThroughText, DataTable, EmptyRows, NameLink, Td, Th } from "@/components/directory/directory-ui";
import { formatChange, formatCount, formatDay, formatMoney, formatPct } from "@/components/directory/format";
import { Panel } from "@/components/panel";
import { SlideToggle } from "@/components/slide-toggle";
import { ListCsv } from "@/components/table-csv";
import { accountHref, locationHref } from "@/lib/directory/links";
import { TOP_STEPS as STEPS, changePct, type TopListKey, type TopRow } from "@/lib/reps/model";
import { REP_TIPS } from "@/lib/reps/tips";

const TITLES: Record<TopListKey, string> = { locations: "Top locations", accounts: "Top accounts" };

export function TopList({
  rows,
  totals,
  hidden,
  start,
  revenue,
  whose,
  periodLabel,
}: {
  rows: Record<TopListKey, TopRow[]>;
  /** Rows before they were cut to the most this list shows. */
  totals: Record<TopListKey, number>;
  hidden: Record<TopListKey, number>;
  start: TopListKey;
  revenue: number;
  whose: "rep's" | "all";
  periodLabel: string;
}) {
  const router = useRouter();
  const [list, setList] = useState(start);
  const [step, setStep] = useState(0);
  const title = TITLES[list];
  const shown = rows[list].slice(0, STEPS[step]);
  const total = totals[list];
  const more = STEPS[step + 1] && total > STEPS[step];

  function choose(next: TopListKey) {
    setList(next);
    setStep(0);
    // The list changes at once. The address follows, so Copy link, bookmarks and the page's own links keep the choice.
    const params = new URLSearchParams(window.location.search);
    if (next === "accounts") params.set("top", next);
    else params.delete("top");
    const query = params.toString();
    router.replace(query ? `${window.location.pathname}?${query}` : window.location.pathname, { scroll: false });
  }

  return (
    <Panel
      title={title}
      infoTip={list === "accounts" ? REP_TIPS.topAccounts : REP_TIPS.topLocations}
      titleAside={
        <span className="text-sm text-muted">
          {formatCount(total)} {list} with {periodLabel} revenue{hidden[list] ? ` (${formatCount(hidden[list])} hidden)` : ""}
        </span>
      }
      csv={total ? <ListCsv title={title} sheet={title} /> : false}
      action={
        <SlideToggle
          label="Top locations or top accounts"
          size="compact"
          value={list}
          options={[
            { id: "locations", label: TITLES.locations },
            { id: "accounts", label: TITLES.accounts },
          ]}
          onChange={choose}
        />
      }
    >
      {total === 0 ? (
        <EmptyRows>No revenue in this period.</EmptyRows>
      ) : (
        <DataTable>
          <thead>
            <tr>
              <Th>{list === "accounts" ? "Account" : "Location"}</Th>
              <Th info={REP_TIPS.channel}>Channel</Th>
              <Th right>{periodLabel} revenue</Th>
              <Th right>vs last year</Th>
              <Th right>% of {whose} revenue</Th>
              <Th>Last order</Th>
              <Th right>Can PODs</Th>
            </tr>
          </thead>
          <tbody>
            {shown.map((row, index) => (
              <tr key={row.id}>
                <Td>
                  <span className="flex gap-2.5">
                    <span className="w-5 shrink-0 text-right tabular-nums text-muted">{index + 1}</span>
                    <NameLink href={list === "accounts" ? accountHref(row.id) : locationHref(row.id)}>{row.name}</NameLink>
                  </span>
                </Td>
                <Td><BuysThroughText value={row.buys} /></Td>
                <Td right>{formatMoney(row.revenue)}</Td>
                <Td right>{formatChange(changePct(row.revenue, row.prior))}</Td>
                <Td right>{formatPct(revenue > 0 ? (row.revenue / revenue) * 100 : null)}</Td>
                <Td nowrap>{formatDay(row.lastOrder)}</Td>
                <Td right>
                  {row.canPods === 0 && row.cansUnreported ? <span className="text-muted">Flavors not reported</span> : formatCount(row.canPods)}
                </Td>
              </tr>
            ))}
          </tbody>
        </DataTable>
      )}
      {more || step > 0 ? (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {more ? (
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setStep(step + 1)}>
              Show more
            </button>
          ) : null}
          {step > 0 ? (
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setStep(0)}>
              Show top 10
            </button>
          ) : null}
          <span className="text-sm text-muted">
            Showing {formatCount(shown.length)} of {formatCount(total)}
          </span>
        </div>
      ) : null}
    </Panel>
  );
}
