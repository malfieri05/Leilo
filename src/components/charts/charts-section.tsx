"use client";

import { useState } from "react";
import { ChartEmpty, MonthLineChart } from "@/components/analytics";
import { LocationFlowChart } from "@/components/charts/location-flow-chart";
import { STATE_METRICS, StateHeatMap, stateName, type StateMetric, type Territory } from "@/components/charts/state-heat-map";
import { useChartDrawer } from "@/components/charts/use-chart-drawer";
import { Panel } from "@/components/panel";
import { SalesSection } from "@/components/sales-section";
import { SlideToggle } from "@/components/slide-toggle";
import type { ChartScope } from "@/lib/charts/load";
import { FLOW_LABELS, type ChartData } from "@/lib/charts/model";
import { CHART_TIPS } from "@/lib/charts/tips";
import { formatMoney } from "@/lib/format/money";
import { POD_KINDS, POD_KIND_LABELS } from "@/lib/pods/events";

const channelNames = { all: "", direct: "Direct", dsd: "DSD", kehe: "KEHE", unfi: "UNFI" } as const;
const CHART_VIEWS = [
  { id: "chart" as const, label: "Chart" },
  { id: "table" as const, label: "Table" },
];
const MAP_VIEWS = [
  { id: "map" as const, label: "Map" },
  { id: "table" as const, label: "Table" },
];
const count = (value: number) => value.toLocaleString("en-US");
const places = (value: number) => `${count(value)} ${value === 1 ? "location" : "locations"}`;

const throughText = (scope: ChartScope) => (scope.channel === "all" ? "" : ` through ${channelNames[scope.channel]}`);

/** New vs lost locations and POD growth, right under the channel's tiles. */
export function GrowthCharts({ data, scope, periodLabel }: { data: ChartData; scope: ChartScope; periodLabel: string }) {
  const [flowView, setFlowView] = useState<"chart" | "table">("chart");
  const { open, drawer } = useChartDrawer(scope, periodLabel);
  const through = throughText(scope);
  const quiet = `No paid store orders${through} in this period.`;
  const latest = data.pods.points[data.pods.points.length - 1]?.counts;

  if (!data.flow.length) {
    return (
      <SalesSection id="charts" title="Growth" symbol="trends">
        <ChartEmpty message={`No paid store orders${through} up to the end of this period, so there is nothing to chart.`} />
      </SalesSection>
    );
  }

  return (
    <SalesSection id="charts" title="Growth" symbol="trends">
      <Panel
        title="New vs lost locations"
        variant="refined"
        infoTip={CHART_TIPS.flow}
        titleAside={<span className="badge badge-neutral">{periodLabel}</span>}
        action={<SlideToggle label="Show as" value={flowView} options={CHART_VIEWS} onChange={setFlowView} size="compact" />}
      >
        <LocationFlowChart
          months={data.flow}
          view={flowView}
          emptyMessage={quiet}
          onPick={(month, step) =>
            open({
              pick: { chart: "flow", step, from: month.from, to: month.to },
              title: `${FLOW_LABELS[step]}, ${month.label}`,
              summary: places(month[step]),
            })
          }
        />
      </Panel>
      <Panel title="POD growth" variant="refined" infoTip={CHART_TIPS.pods} action="Last 12 months">
        <div className="grid gap-x-6 gap-y-5 sm:grid-cols-2 min-[1100px]:grid-cols-4 [&>*]:min-w-0">
            {POD_KINDS.map((kind) => (
              <div key={kind}>
                <p className="mb-1 flex items-baseline justify-between gap-2 text-sm font-medium text-heading">
                  {POD_KIND_LABELS[kind]}
                  <span className="tabular-nums">{count(latest?.[kind] ?? 0)}</span>
                </p>
                <MonthLineChart
                  label={`${POD_KIND_LABELS[kind]} PODs`}
                  height={200}
                  points={data.pods.months.map((month, index) => ({
                    key: month.key,
                    label: month.label,
                    value: data.pods.points[index].counts[kind],
                  }))}
                  format={count}
                  emptyMessage={`No ${POD_KIND_LABELS[kind]} PODs${through} in these months.`}
                />
              </div>
            ))}
        </div>
      </Panel>
      {drawer}
    </SalesSection>
  );
}

/** Sales by state, with DSD partner territories on the DSD page. */
export function StateSalesPanel({
  data,
  scope,
  periodLabel,
  territories,
}: {
  data: ChartData;
  scope: ChartScope;
  periodLabel: string;
  territories: Territory[];
}) {
  const [mapView, setMapView] = useState<"map" | "table">("map");
  const [metric, setMetric] = useState<StateMetric>("revenue");
  const { open, drawer } = useChartDrawer(scope, periodLabel);
  const quiet = `No paid store orders${throughText(scope)} in this period.`;
  const sum = (key: StateMetric) => data.states.reduce((total, row) => total + row[key], 0);
  return (
    <>
      <Panel
        title="Sales by state"
        variant="refined"
        infoTip={`${scope.channel === "all" ? CHART_TIPS.statesAll : CHART_TIPS.states}${territories.length ? ` ${CHART_TIPS.territory}` : ""}`}
        titleAside={<span className="badge badge-neutral">{periodLabel}</span>}
        action={<SlideToggle label="Show as" value={mapView} options={MAP_VIEWS} onChange={setMapView} size="compact" />}
      >
        {data.states.length ? (
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <SlideToggle label="Shade by" value={metric} options={STATE_METRICS} onChange={setMetric} size="compact" />
            <p className="text-xs text-muted">
              {formatMoney(sum("revenue"))}, {places(sum("locations"))}, {count(sum("canPods"))} Can PODs
            </p>
          </div>
        ) : null}
        <StateHeatMap
          rows={data.states}
          metric={metric}
          view={mapView}
          territories={territories}
          emptyMessage={quiet}
          onPick={(row) =>
            open({
              pick: { chart: "state", state: row.state },
              title: stateName(row.state),
              summary: `${places(row.locations)}, ${formatMoney(row.revenue)}, ${count(row.canPods)} Can PODs`,
            })
          }
        />
      </Panel>
      {drawer}
    </>
  );
}
