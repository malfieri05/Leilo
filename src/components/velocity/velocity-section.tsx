"use client";

import { useState } from "react";
import { ChartEmpty, MonthLineChart } from "@/components/analytics";
import { DataTable, Td, Tile } from "@/components/directory/directory-ui";
import { Panel } from "@/components/panel";
import { SalesSection } from "@/components/sales-section";
import { SlideToggle } from "@/components/slide-toggle";
import { formatMoney } from "@/lib/format/money";
import { POD_KINDS, POD_KIND_LABELS, type PodKind } from "@/lib/pods/events";
import {
  averagePods,
  kindCell,
  velocityFlavors,
  velocityOf,
  velocityText,
  type VelocityCell,
  type VelocityData,
  type VelocityMeasure,
} from "@/lib/pods/velocity-model";
import { VELOCITY_TIPS } from "@/lib/pods/velocity-tips";
import type { ChannelKey } from "@/lib/sources/sales-overview-model";

const MEASURES = [
  { id: "dollars" as const, label: "Dollars" },
  { id: "units" as const, label: "Units" },
];
const CHANNELS = ["direct", "dsd", "kehe", "unfi"] as const;
const channelLabels: Record<ChannelKey, string> = { all: "All channels", direct: "Direct", dsd: "DSD", kehe: "KEHE", unfi: "UNFI" };

const whole = (value: number) => Math.round(value).toLocaleString("en-US");

export function VelocitySection({ data, channel, periodLabel }: { data: VelocityData; channel: ChannelKey; periodLabel: string }) {
  const [measure, setMeasure] = useState<VelocityMeasure>("dollars");
  const [kind, setKind] = useState<PodKind>("can");
  const flavors = velocityFlavors(data);
  // Cans on the left, the other products beside them.
  const columns = [flavors.filter((group) => group.kind === "can"), flavors.filter((group) => group.kind !== "can")].filter(
    (groups) => groups.length > 0,
  );
  const per = measure === "dollars" ? "per POD per week" : "units per POD per week";
  const unitWord = (id: PodKind) => (measure === "dollars" ? "per POD per week" : `${id === "can" ? "cans" : "units"} per POD per week`);
  const shown = POD_KINDS.filter((id) => hasPods(kindCell(data.rows, "all", id)));
  const asOf = `PODs as of ${formatIsoDay(data.to)}`;
  const trendKind = shown.includes(kind) ? kind : (shown[0] ?? "can");

  return (
    <SalesSection id="velocity" title="Velocity" description={VELOCITY_TIPS.section} symbol="trends">
      {shown.length === 0 ? (
        <ChartEmpty
          message={`No active PODs ${channel === "all" ? "" : `through ${channelLabels[channel]} `}in this period, so there is no velocity to show.`}
        />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <SlideToggle label="Velocity measure" value={measure} options={MEASURES} onChange={setMeasure} size="compact" />
            <span className="badge badge-neutral">{asOf}</span>
          </div>
          <div className="grid items-stretch gap-4 min-[1100px]:grid-cols-2 [&>*]:min-w-0">
            <div className="grid grid-cols-2 gap-3">
              {POD_KINDS.map((id) => {
                const cell = kindCell(data.rows, "all", id);
                return (
                  <Tile
                    key={id}
                    label={`${POD_KIND_LABELS[id]} velocity`}
                    value={velocityText(velocityOf(cell, measure), measure)}
                    detail={tileDetail(cell, measure, unitWord(id))}
                    info={VELOCITY_TIPS[id]}
                  />
                );
              })}
            </div>
            <Panel
              title="Velocity by month"
              variant="refined"
              infoTip={VELOCITY_TIPS.trend}
              action={
                shown.length > 1 ? (
                  <div className="max-w-full overflow-x-auto [scrollbar-width:none]">
                    <SlideToggle
                      label="Product"
                      value={trendKind}
                      options={shown.map((id) => ({ id, label: POD_KIND_LABELS[id] }))}
                      onChange={setKind}
                      size="compact"
                      className="!max-w-none"
                    />
                  </div>
                ) : (
                  POD_KIND_LABELS[trendKind]
                )
              }
            >
              <MonthLineChart
                label={`${POD_KIND_LABELS[trendKind]}, ${unitWord(trendKind)}`}
                points={data.months.map((month) => {
                  const cell = data.trend.find((row) => row.month === month.key && row.kind === trendKind);
                  return {
                    key: month.key,
                    label: month.label,
                    value: cell ? velocityOf(cell, measure) : null,
                    note: cell ? `${whole(averagePods(cell, month.days))} average active PODs` : undefined,
                  };
                })}
                format={(value) => velocityText(value, measure)}
                axisFormat={(value) => (measure === "dollars" ? `$${axisNumber(value)}` : axisNumber(value))}
                emptyMessage={
                  measure === "units" ? VELOCITY_TIPS.noUnits : `No ${POD_KIND_LABELS[trendKind]} sales in these 12 months.`
                }
              />
            </Panel>
          </div>
          <Panel title="Velocity by flavor" variant="refined" infoTip={VELOCITY_TIPS.flavor} action={asOf}>
            <div className={`grid items-start gap-x-10 gap-y-6 [&>*]:min-w-0 ${columns.length > 1 ? "min-[1100px]:grid-cols-2" : ""}`}>
              {columns.map((groups) => (
                <FlavorTable key={groups[0].kind} groups={groups} measure={measure} />
              ))}
            </div>
            <Unflavored data={data} periodLabel={periodLabel} />
          </Panel>
          {channel === "all" ? (
            <Panel title="Velocity by channel" variant="refined" infoTip={VELOCITY_TIPS.channel} action={asOf}>
              <DataTable compact>
                <thead>
                  <tr>
                    <th>Channel, {per}</th>
                    {POD_KINDS.map((id) => (
                      <th key={id} className="text-right">
                        {POD_KIND_LABELS[id]}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {CHANNELS.map((id) => (
                    <tr key={id}>
                      <Td>
                        <span className="font-medium text-heading">{channelLabels[id]}</span>
                      </Td>
                      {POD_KINDS.map((item) => (
                        <Td key={item} right>
                          <Velocity cell={kindCell(data.rows, id, item)} measure={measure} />
                        </Td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </DataTable>
            </Panel>
          ) : null}
        </>
      )}
    </SalesSection>
  );
}

function FlavorTable({ groups, measure }: { groups: ReturnType<typeof velocityFlavors>; measure: VelocityMeasure }) {
  return (
    <DataTable compact>
      <thead>
        <tr>
          <th>Flavor</th>
          <th className="text-right">{measure === "dollars" ? "Dollars" : "Units"} per POD per week</th>
          <th className="text-right">PODs</th>
          <th className="text-right">Revenue counted</th>
        </tr>
      </thead>
      {groups.map((group) => (
        <tbody key={group.kind}>
          <tr>
            <th colSpan={4} className="pt-4 text-left text-[11px] uppercase text-muted">
              {POD_KIND_LABELS[group.kind]}
            </th>
          </tr>
          {group.rows.map((row) => (
            <tr key={row.item}>
              <Td>
                <span className="font-medium text-heading">{row.item || `All ${POD_KIND_LABELS[group.kind]}`}</span>
              </Td>
              <Td right>
                <Velocity cell={row} measure={measure} />
              </Td>
              <Td right>
                {whole(row.pods)}
                {row.tooEarly ? <span className="block text-xs text-muted">+{whole(row.tooEarly)} too early</span> : null}
              </Td>
              <Td right>{formatMoney(row.revenue)}</Td>
            </tr>
          ))}
        </tbody>
      ))}
    </DataTable>
  );
}

function Velocity({ cell, measure }: { cell: VelocityCell; measure: VelocityMeasure }) {
  const value = velocityOf(cell, measure);
  if (value != null) return <>{velocityText(value, measure)}</>;
  return (
    <span
      className="text-muted"
      title={cell.podDays > 0 ? VELOCITY_TIPS.noUnits : cell.tooEarly > 0 ? "Every POD is under 60 days old: too early." : "No PODs with sales."}
    >
      —
    </span>
  );
}

function Unflavored({ data, periodLabel }: { data: VelocityData; periodLabel: string }) {
  const revenue = data.unflavored.find((row) => row.group === "all")?.revenue ?? 0;
  if (revenue <= 0) return null;
  return (
    <p className="mt-3 text-xs text-muted">
      {formatMoney(revenue)} of can sales in {periodLabel} had no flavor reported, so they are not in these numbers.
    </p>
  );
}

function hasPods(cell: VelocityCell) {
  return cell.podDays > 0 || cell.tooEarly > 0;
}

function tileDetail(cell: VelocityCell, measure: VelocityMeasure, unit: string) {
  const early = cell.tooEarly ? ` · ${whole(cell.tooEarly)} too early` : "";
  if (cell.podDays <= 0) return cell.tooEarly ? `Every POD is under 60 days old${early}` : "No PODs with sales";
  if (velocityOf(cell, measure) == null) return VELOCITY_TIPS.noUnits;
  return `${unit} · ${whole(cell.pods)} PODs${early}`;
}

function formatIsoDay(iso: string) {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

function axisNumber(value: number) {
  return Number.isInteger(value) ? value.toLocaleString("en-US") : String(Number(value.toFixed(2)));
}
