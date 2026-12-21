"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChartCrosshair, ChartEmpty, ChartTooltip, niceTicks, svgToClient } from "@/components/analytics";
import { sequence } from "@/components/charts/chart-colors";
import { DataTable, Td } from "@/components/directory/directory-ui";
import { Panel } from "@/components/panel";
import { foldCohorts, quarterLabel, type CohortData } from "@/lib/charts/model";
import { CHART_TIPS } from "@/lib/charts/tips";
import { formatMoney } from "@/lib/format/money";

const HEIGHT = 280;
const PLOT = { right: 14, top: 12, bottom: 26 };
const total = (values: number[]) => values.reduce((sum, value) => sum + value, 0);
const share = (part: number, whole: number) => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : "—");
const axisMoney = (value: number) =>
  value >= 1000 ? `$${Number((value / 1000).toFixed(1)).toLocaleString("en-US")}K` : `$${value}`;

export function CohortChart({ data, periodLabel, emptyMessage }: { data: CohortData; periodLabel: string; emptyMessage: string }) {
  return (
    <Panel title="Revenue by first-order quarter" variant="refined" infoTip={CHART_TIPS.cohorts} action={periodLabel}>
      {data.rows.some((row) => total(row.revenue) > 0) ? (
        <div className="grid items-start gap-x-8 gap-y-6 min-[1100px]:grid-cols-[3fr_2fr] [&>*]:min-w-0">
          <StackedArea data={data} />
          <CohortTable rows={data.rows} />
        </div>
      ) : (
        <ChartEmpty message={emptyMessage} />
      )}
    </Panel>
  );
}

function StackedArea({ data }: { data: CohortData }) {
  const frameRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [width, setWidth] = useState(640);
  const [active, setActive] = useState<{ index: number; x: number; y: number } | null>(null);

  useEffect(() => {
    const node = frameRef.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width > 0) setWidth(Math.round(entry.contentRect.width));
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const bands = useMemo(() => foldCohorts(data.rows), [data.rows]);
  const colors = sequence(bands.length);
  const layout = useMemo(() => {
    const single = data.buckets.length === 1;
    const totals = data.buckets.map((_, index) => total(bands.map((band) => band.revenue[index])));
    const ticks = niceTicks(Math.max(1, ...totals));
    const max = ticks[ticks.length - 1];
    const left = Math.max(...ticks.map((tick) => axisMoney(tick).length)) * 7 + 12;
    const right = width - PLOT.right;
    const slot = (right - left) / Math.max(data.buckets.length - 1, 1);
    const x = (index: number) => (single ? (left + right) / 2 : left + slot * index);
    const y = (value: number) => PLOT.top + (HEIGHT - PLOT.top - PLOT.bottom) * (1 - Math.max(0, value) / max);
    // One bucket has no width, so its bands run across the whole plot.
    const nodes = single ? [{ index: 0, x: left }, { index: 0, x: right }] : data.buckets.map((_, index) => ({ index, x: x(index) }));
    const paths = bands.map((_, band) => {
      const edge = (through: number) =>
        nodes.map((node) => `${node.x},${y(total(bands.slice(0, through).map((item) => item.revenue[node.index])))}`);
      return `M${[...edge(band + 1), ...edge(band).reverse()].join("L")}Z`;
    });
    const step = Math.max(1, Math.ceil(64 / Math.max(slot, 1)));
    return { left, right, slot, x, y, totals, paths, step, ticks: ticks.map((value) => ({ value, y: y(value) })) };
  }, [bands, data.buckets, width]);

  const last = data.buckets.length - 1;
  const focus = (index: number) => {
    const point = svgToClient(svgRef.current, layout.x(index), layout.y(layout.totals[index]));
    if (point) setActive({ index, ...point });
  };

  return (
    <div className="flex flex-col gap-3">
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
        {bands.map((band, index) => (
          <li key={band.quarter} className="flex items-center gap-1.5">
            <span className="inline-block size-2.5 rounded-[3px]" style={{ backgroundColor: colors[index] }} aria-hidden />
            {band.label}
          </li>
        ))}
      </ul>
      <div
        ref={frameRef}
        tabIndex={0}
        className="rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-sky/50"
        onMouseLeave={() => setActive(null)}
        onBlur={() => setActive(null)}
        onKeyDown={(event) => {
          const move = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
          if (!move) return;
          event.preventDefault();
          focus(Math.min(last, Math.max(0, (active?.index ?? (move > 0 ? -1 : last + 1)) + move)));
        }}
      >
        <svg
          ref={svgRef}
          viewBox={`0 0 ${width} ${HEIGHT}`}
          width="100%"
          height={HEIGHT}
          role="img"
          aria-label="Revenue over time, by the quarter each account first ordered. The table has the totals."
        >
          {layout.ticks.map((tick) => (
            <g key={tick.value}>
              <line x1={layout.left} x2={layout.right} y1={tick.y} y2={tick.y} stroke="var(--gridline)" strokeWidth={1} />
              <text x={layout.left - 8} y={tick.y + 4} textAnchor="end" className="fill-muted text-xs font-medium">
                {axisMoney(tick.value)}
              </text>
            </g>
          ))}
          {layout.paths.map((path, index) => (
            <path
              key={bands[index].quarter}
              d={path}
              fill={colors[index]}
              stroke="var(--surface)"
              strokeWidth={1.5}
              strokeLinejoin="round"
            />
          ))}
          <ChartCrosshair
            x={active ? layout.x(active.index) : null}
            top={PLOT.top}
            bottom={HEIGHT - PLOT.bottom}
            markerY={active ? layout.y(layout.totals[active.index]) : null}
            color={colors[colors.length - 1]}
          />
          {data.buckets.map((bucket, index) => (
            <g key={bucket.key}>
              {(last - index) % layout.step === 0 ? (
                <text
                  x={layout.x(index)}
                  y={HEIGHT - 8}
                  textAnchor={last > 0 && index === last ? "end" : "middle"}
                  dx={last > 0 && index === last ? 12 : 0}
                  className="fill-muted text-xs font-medium"
                >
                  {shortLabel(bucket.label)}
                </text>
              ) : null}
              <rect
                x={layout.x(index) - layout.slot / 2}
                y={0}
                width={Math.max(layout.slot, 1)}
                height={HEIGHT}
                fill="transparent"
                onPointerEnter={() => focus(index)}
              />
            </g>
          ))}
        </svg>
      </div>
      <ChartTooltip
        model={{
          open: active != null,
          title: active ? data.buckets[active.index].label : "",
          total: active ? formatMoney(layout.totals[active.index]) : undefined,
          series: active
            ? bands
                .map((band, index) => ({
                  id: band.quarter,
                  label: band.label,
                  color: colors[index],
                  value: formatMoney(band.revenue[active.index]),
                }))
                .reverse()
            : [],
        }}
        anchorX={active?.x ?? null}
        anchorY={active?.y ?? null}
        density="compact"
      />
    </div>
  );
}

/** "Dec 2026" to "Dec ’26", "Week of Dec 7" to "Dec 7". */
function shortLabel(label: string) {
  return label.replace("Week of ", "").replace(/\b20(\d\d)$/, "’$1");
}

function CohortTable({ rows }: { rows: CohortData["rows"] }) {
  const accounts = total(rows.map((row) => row.accounts));
  const active = total(rows.map((row) => row.active));
  return (
    <div className="max-h-[330px] overflow-y-auto">
      <DataTable compact>
        <thead>
          <tr>
            <th>First order</th>
            <th className="text-right">Accounts</th>
            <th className="text-right">Still active</th>
            <th className="text-right">Revenue</th>
          </tr>
        </thead>
        <tbody>
          {[...rows].reverse().map((row) => (
            <tr key={row.quarter}>
              <Td nowrap>
                <span className="font-medium text-heading">{quarterLabel(row.quarter)}</span>
              </Td>
              <Td right>{row.accounts.toLocaleString("en-US")}</Td>
              <Td right>{share(row.active, row.accounts)}</Td>
              <Td right>{formatMoney(total(row.revenue))}</Td>
            </tr>
          ))}
          <tr className="font-semibold">
            <Td>
              <span className="text-heading">Total</span>
            </Td>
            <Td right>{accounts.toLocaleString("en-US")}</Td>
            <Td right>{share(active, accounts)}</Td>
            <Td right>{formatMoney(total(rows.map((row) => total(row.revenue))))}</Td>
          </tr>
        </tbody>
      </DataTable>
    </div>
  );
}
