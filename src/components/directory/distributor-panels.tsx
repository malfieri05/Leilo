"use client";

import { useState } from "react";
import { GroupedBarChart } from "@/components/analytics/grouped-bar-chart";
import { SERIES_COLORS } from "@/components/analytics/chart-palette";
import { DataTable, EmptyRows, NameLink, StatusBadge, Td, Th } from "@/components/directory/directory-ui";
import { formatCount, formatDay, formatMoney } from "@/components/directory/format";
import { Panel } from "@/components/panel";
import { SlideToggle } from "@/components/slide-toggle";
import { NO_INDUSTRY } from "@/lib/directory/columns";
import type { SalesMonth } from "@/lib/directory/distributor-view";
import { NO_THROUGH_DATA } from "@/lib/directory/tooltips";
import type { DirectoryLevel, ServedRetailerRow } from "@/lib/directory/types";

const SALES_SERIES = [
  { id: "to", label: "Sales to", color: SERIES_COLORS[0] },
  { id: "through", label: "Sales through", color: SERIES_COLORS[1] },
];

export function SalesToThroughPanel({
  months,
  year,
  asOf,
  hasThroughData,
}: {
  months: SalesMonth[];
  year: number;
  asOf: string;
  hasThroughData: boolean;
}) {
  const [view, setView] = useState<"chart" | "table">("chart");
  const hasAny = months.some((month) => month.salesTo > 0 || month.salesThrough > 0);
  const series = hasThroughData ? SALES_SERIES : SALES_SERIES.slice(0, 1);
  return (
    <Panel
      title="Sales to vs sales through"
      titleAside={<span className="text-sm text-muted">{year}</span>}
      infoTip={`Paid orders by month, January to ${formatDay(asOf)}. Sales to is what the distributor bought from Leilo, in any region. Sales through is what retailers ordered through it in the selected region. Do not add the two: the same product can be in both.`}
      action={
        hasAny ? (
          <SlideToggle
            label="Sales view"
            size="compact"
            value={view}
            options={[
              { id: "chart", label: "Chart" },
              { id: "table", label: "Table" },
            ]}
            onChange={setView}
          />
        ) : null
      }
    >
      {!hasAny ? (
        <EmptyRows>No paid sales in {year}.</EmptyRows>
      ) : view === "chart" ? (
        <GroupedBarChart
          series={series}
          points={months.map((month) => ({
            label: month.label,
            tooltipLabel: month.tooltipLabel,
            values: hasThroughData ? [month.salesTo, month.salesThrough] : [month.salesTo],
          }))}
        />
      ) : (
        <DataTable compact>
          <thead>
            <tr>
              <Th>Month</Th>
              <Th right>Sales to</Th>
              <Th right>Sales through</Th>
            </tr>
          </thead>
          <tbody>
            {months.map((month) => (
              <tr key={month.label}>
                <Td>{month.label}</Td>
                <Td right>{formatMoney(month.salesTo)}</Td>
                <Td right>{hasThroughData ? formatMoney(month.salesThrough) : "—"}</Td>
              </tr>
            ))}
          </tbody>
        </DataTable>
      )}
      {hasAny && !hasThroughData ? <p className="mt-3 text-xs text-muted">{NO_THROUGH_DATA}.</p> : null}
    </Panel>
  );
}

type ServedList = { rows: ServedRetailerRow[]; total: number; seeAllHref: string };

export function RetailersServedPanel({
  accounts,
  locations,
  revenueHeader,
  hasThroughData,
}: {
  accounts: ServedList;
  locations: ServedList;
  revenueHeader: string;
  hasThroughData: boolean;
}) {
  const [level, setLevel] = useState<DirectoryLevel>("accounts");
  const { rows, total, seeAllHref } = level === "accounts" ? accounts : locations;
  return (
    <Panel
      title="Retailers served"
      titleAside={
        hasThroughData ? (
          <span className="text-sm text-muted">
            {formatCount(rows.length)} of {formatCount(total)} {level}
          </span>
        ) : null
      }
      infoTip="Retailers with a paid order through this distributor in the selected region and period, largest first. See all opens the Accounts list, which matches anyone who bought through this distributor in the last 12 months, so it can be longer."
      action={
        <SlideToggle
          label="Retailers level"
          size="compact"
          value={level}
          options={[
            { id: "accounts", label: "Accounts" },
            { id: "locations", label: "Locations" },
          ]}
          onChange={setLevel}
        />
      }
    >
      {!hasThroughData ? (
        <EmptyRows>{NO_THROUGH_DATA}. No retailer orders are attributed to this distributor.</EmptyRows>
      ) : rows.length === 0 ? (
        <EmptyRows>No {level} ordered through this distributor in this region and period.</EmptyRows>
      ) : (
        <DataTable>
          <thead>
            <tr>
              <Th>{level === "accounts" ? "Account" : "Location"}</Th>
              <Th>Industry type</Th>
              <Th>Status</Th>
              <Th>Last order</Th>
              <Th right>{revenueHeader}</Th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <Td>
                  <NameLink href={`/${level}/${row.id}`}>{row.name}</NameLink>
                  {row.accountId && row.accountId !== row.id ? (
                    <span className="block text-xs text-muted">
                      Part of <NameLink href={`/accounts/${row.accountId}`}>{row.accountName}</NameLink>
                    </span>
                  ) : null}
                </Td>
                <Td muted>{row.industryType ?? NO_INDUSTRY}</Td>
                <Td>
                  <StatusBadge status={row.status} />
                </Td>
                <Td nowrap>{formatDay(row.lastOrder)}</Td>
                <Td right>{formatMoney(row.salesThrough)}</Td>
              </tr>
            ))}
          </tbody>
        </DataTable>
      )}
      {hasThroughData ? (
        <p className="mt-4 text-sm">
          <NameLink href={seeAllHref}>See all {level}</NameLink>
        </p>
      ) : null}
    </Panel>
  );
}
