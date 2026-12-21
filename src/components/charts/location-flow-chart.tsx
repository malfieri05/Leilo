"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChartEmpty, ChartTooltip, niceTicks } from "@/components/analytics";
import { DataTable, Td } from "@/components/directory/directory-ui";
import { FLOW_LABELS, FLOW_STEPS, type FlowMonth, type FlowStep } from "@/lib/charts/model";
import { FLOW_COLORS } from "@/components/charts/chart-colors";

const HEIGHT = 280;
const PLOT = { right: 8, top: 18, bottom: 26 };
/** Narrower than this per month and the chart scrolls sideways instead. */
const MIN_SLOT = 40;

const count = (value: number) => value.toLocaleString("en-US");

type Bar = { id: string; month: FlowMonth; step: FlowStep; x: number; width: number; top: number; bottom: number; value: number };

export function LocationFlowChart({
  months,
  view,
  onPick,
  emptyMessage,
}: {
  months: FlowMonth[];
  view: "chart" | "table";
  onPick: (month: FlowMonth, step: FlowStep) => void;
  emptyMessage: string;
}) {
  const frameRef = useRef<HTMLDivElement>(null);
  const [frame, setFrame] = useState(640);
  const [hover, setHover] = useState<{ bar: Bar; x: number; y: number } | null>(null);
  const quiet = months.every((month) => month.start + month.added + month.back + month.lost + month.end === 0);

  useEffect(() => {
    const node = frameRef.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => setFrame(Math.round(entry.contentRect.width)));
    observer.observe(node);
    return () => observer.disconnect();
  }, [quiet, view]);

  const layout = useMemo(() => {
    const peak = Math.max(1, ...months.map((month) => month.start + month.added + month.back));
    const ticks = niceTicks(peak);
    const max = ticks[ticks.length - 1];
    const left = Math.max(...ticks.map((tick) => count(tick).length)) * 7 + 12;
    const slots = months.length + 2;
    const width = Math.max(frame, left + PLOT.right + slots * MIN_SLOT);
    const slot = (width - left - PLOT.right) / slots;
    const y = (value: number) => PLOT.top + (HEIGHT - PLOT.top - PLOT.bottom) * (1 - value / max);
    const bars: Bar[] = [];
    const total = (month: FlowMonth, step: "start" | "end", index: number) => {
      const wide = Math.min(44, slot * 0.7);
      bars.push({
        id: step,
        month,
        step,
        x: left + slot * index + (slot - wide) / 2,
        width: wide,
        top: y(month[step]),
        bottom: y(0),
        value: month[step],
      });
    };
    if (months.length) total(months[0], "start", 0);
    months.forEach((month, index) => {
      const wide = Math.min(22, (slot * 0.84) / 3);
      const x = left + slot * (index + 1) + (slot - wide * 3) / 2;
      let level = month.start;
      (["added", "back", "lost"] as const).forEach((step, at) => {
        const next = step === "lost" ? level - month.lost : level + month[step];
        bars.push({
          id: `${month.key}-${step}`,
          month,
          step,
          x: x + wide * at,
          width: wide,
          top: y(Math.max(level, next)),
          bottom: y(Math.min(level, next)),
          value: month[step],
        });
        level = next;
      });
    });
    if (months.length) total(months[months.length - 1], "end", months.length + 1);
    return { left, width, slot, bars, ticks: ticks.map((value) => ({ value, y: y(value) })) };
  }, [frame, months]);

  if (quiet) return <ChartEmpty message={emptyMessage} />;
  if (view === "table") return <FlowTable months={months} onPick={onPick} />;

  const label = (month: FlowMonth) => (months.length > 12 ? `${month.label.slice(0, 3)} ’${month.key.slice(2, 4)}` : month.label.slice(0, 3));

  return (
    <div className="flex flex-col gap-2">
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
        {(["added", "back", "lost"] as const).map((step) => (
          <li key={step} className="flex items-center gap-1.5">
            <span className="inline-block size-2.5 rounded-[3px]" style={{ backgroundColor: FLOW_COLORS[step] }} aria-hidden />
            {FLOW_LABELS[step]}
          </li>
        ))}
        <li className="flex items-center gap-1.5">
          <span className="inline-block size-2.5 rounded-[3px]" style={{ backgroundColor: FLOW_COLORS.start }} aria-hidden />
          Active locations
        </li>
      </ul>
      <div ref={frameRef} className="overflow-x-auto" onMouseLeave={() => setHover(null)}>
        <svg viewBox={`0 0 ${layout.width} ${HEIGHT}`} width={layout.width} height={HEIGHT} role="group" aria-label="New and lost locations by month">
          {layout.ticks.map((tick) => (
            <g key={tick.value}>
              <line x1={layout.left} x2={layout.width - PLOT.right} y1={tick.y} y2={tick.y} stroke="var(--gridline)" strokeWidth={1} />
              <text x={layout.left - 8} y={tick.y + 4} textAnchor="end" className="fill-muted text-xs font-medium">
                {count(tick.value)}
              </text>
            </g>
          ))}
          {layout.bars.map((bar) => {
            const show = (event: React.PointerEvent | React.FocusEvent) => {
              const box = event.currentTarget.getBoundingClientRect();
              setHover({ bar, x: box.left + box.width / 2, y: box.top });
            };
            const height = Math.max(bar.bottom - bar.top, bar.value > 0 ? 2 : 0);
            return (
              <g
                key={bar.id}
                role="button"
                tabIndex={bar.value > 0 ? 0 : -1}
                aria-label={`${barTitle(bar, months)}: ${count(bar.value)} locations`}
                className={bar.value > 0 ? "cursor-pointer outline-none [&:focus-visible>rect:last-child]:stroke-sky" : ""}
                onPointerEnter={show}
                onFocus={show}
                onBlur={() => setHover(null)}
                onClick={() => bar.value > 0 && onPick(bar.month, bar.step)}
                onKeyDown={(event) => {
                  if (bar.value > 0 && (event.key === "Enter" || event.key === " ")) {
                    event.preventDefault();
                    onPick(bar.month, bar.step);
                  }
                }}
              >
                <rect
                  x={bar.x + 1}
                  y={bar.top}
                  width={Math.max(bar.width - 2, 2)}
                  height={height}
                  rx={Math.min(3, height / 2)}
                  fill={FLOW_COLORS[bar.step]}
                  opacity={!hover || hover.bar.id === bar.id ? 1 : 0.55}
                />
                {bar.step === "start" || bar.step === "end" ? (
                  <text x={bar.x + bar.width / 2} y={bar.top - 5} textAnchor="middle" className="fill-heading text-xs font-semibold">
                    {count(bar.value)}
                  </text>
                ) : null}
                {/* Taller than the bar, so a short one is still easy to hit. */}
                <rect
                  x={bar.x}
                  y={Math.min(bar.top - 6, bar.bottom - 24)}
                  width={bar.width}
                  height={Math.max(height + 12, 30)}
                  fill="transparent"
                  strokeWidth={1.5}
                />
              </g>
            );
          })}
          <text x={layout.left + layout.slot / 2} y={HEIGHT - 8} textAnchor="middle" className="fill-heading text-xs font-medium">
            Start
          </text>
          {months.map((month, index) => (
            <text
              key={month.key}
              x={layout.left + layout.slot * (index + 1.5)}
              y={HEIGHT - 8}
              textAnchor="middle"
              className="fill-muted text-xs font-medium"
            >
              {label(month)}
            </text>
          ))}
          <text x={layout.left + layout.slot * (months.length + 1.5)} y={HEIGHT - 8} textAnchor="middle" className="fill-heading text-xs font-medium">
            End
          </text>
        </svg>
      </div>
      <ChartTooltip
        model={{
          open: hover != null,
          title: hover ? hover.bar.month.label : "",
          series: hover
            ? FLOW_STEPS.map((step) => ({
                id: step,
                label: FLOW_LABELS[step],
                color: FLOW_COLORS[step],
                value: `${step === "lost" && hover.bar.month.lost > 0 ? "−" : ""}${count(hover.bar.month[step])}`,
              }))
            : [],
        }}
        anchorX={hover?.x ?? null}
        anchorY={hover?.y ?? null}
        density="compact"
      />
    </div>
  );
}

function barTitle(bar: Bar, months: FlowMonth[]) {
  if (bar.step === "start") return `Active at the start of ${months[0].label}`;
  if (bar.step === "end") return `Active at the end of ${months[months.length - 1].label}`;
  return `${FLOW_LABELS[bar.step]} in ${bar.month.label}`;
}

function FlowTable({ months, onPick }: { months: FlowMonth[]; onPick: (month: FlowMonth, step: FlowStep) => void }) {
  return (
    <div className="max-h-[320px] overflow-y-auto">
      <DataTable compact>
        <thead>
          <tr>
            <th>Month</th>
            {FLOW_STEPS.map((step) => (
              <th key={step} className="text-right">
                {FLOW_LABELS[step]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {months.map((month) => (
            <tr key={month.key}>
              <Td nowrap>
                <span className="font-medium text-heading">{month.label}</span>
              </Td>
              {FLOW_STEPS.map((step) => (
                <Td key={step} right>
                  {month[step] > 0 ? (
                    <button type="button" className="name-link tabular-nums" onClick={() => onPick(month, step)}>
                      {step === "lost" ? "−" : ""}
                      {count(month[step])}
                    </button>
                  ) : (
                    0
                  )}
                </Td>
              ))}
            </tr>
          ))}
        </tbody>
      </DataTable>
    </div>
  );
}
