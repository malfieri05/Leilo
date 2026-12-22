"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { CHANNEL_COLORS, ChartEmpty, ChartTooltip, niceTicks } from "@/components/analytics";
import { DataTable, Td } from "@/components/directory/directory-ui";
import { formatDay } from "@/components/directory/format";
import { SlideToggle } from "@/components/slide-toggle";
import { NC_CHANNELS, type NcChannel, type TrendWeek } from "@/lib/new-customers/model";

const HEIGHT = 240;
const PLOT = { right: 8, top: 14, bottom: 26 };
const MIN_SLOT = 34;

const COLORS: Record<NcChannel, string> = {
  Direct: CHANNEL_COLORS.direct,
  KEHE: CHANNEL_COLORS.kehe,
  DSD: CHANNEL_COLORS.dsd,
  UNFI: CHANNEL_COLORS.unfi,
};

const count = (value: number) => value.toLocaleString("en-US");
const shortDay = (iso: string) => {
  const [, month, day] = iso.split("-").map(Number);
  return `${month}/${day}`;
};

/** New customers per week, stacked by the channel of the first order. */
export function NcTrendChart({ weeks }: { weeks: TrendWeek[] }) {
  const [view, setView] = useState<"chart" | "table">("chart");
  const frameRef = useRef<HTMLDivElement>(null);
  const [frame, setFrame] = useState(640);
  const [hover, setHover] = useState<{ week: TrendWeek; x: number; y: number } | null>(null);
  // Only the channels with a new customer in these weeks, in the app's fixed channel order.
  const channels = NC_CHANNELS.filter((channel) => weeks.some((week) => week.counts[channel] > 0));
  const quiet = weeks.every((week) => week.total === 0);

  useEffect(() => {
    const node = frameRef.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => setFrame(Math.round(entry.contentRect.width)));
    observer.observe(node);
    return () => observer.disconnect();
  }, [quiet, view]);

  const layout = useMemo(() => {
    const ticks = niceTicks(Math.max(1, ...weeks.map((week) => week.total)));
    const max = ticks[ticks.length - 1];
    const left = Math.max(...ticks.map((tick) => count(tick).length)) * 7 + 12;
    const width = Math.max(frame, left + PLOT.right + weeks.length * MIN_SLOT);
    const slot = (width - left - PLOT.right) / weeks.length;
    const y = (value: number) => PLOT.top + (HEIGHT - PLOT.top - PLOT.bottom) * (1 - value / max);
    const wide = Math.min(40, slot * 0.66);
    return {
      left,
      width,
      slot,
      ticks: ticks.map((value) => ({ value, y: y(value) })),
      bars: weeks.map((week, index) => {
        let level = 0;
        const x = left + slot * index + (slot - wide) / 2;
        const parts = channels
          .filter((channel) => week.counts[channel] > 0)
          .map((channel) => {
            const top = y(level + week.counts[channel]);
            const bottom = y(level);
            level += week.counts[channel];
            return { channel, top, bottom };
          });
        return { week, x, wide, parts, top: y(week.total) };
      }),
    };
  }, [frame, weeks, channels]);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
          {channels.map((channel) => (
            <li key={channel} className="flex items-center gap-1.5">
              <span className="inline-block size-2.5 rounded-[3px]" style={{ backgroundColor: COLORS[channel] }} aria-hidden />
              {channel}
            </li>
          ))}
        </ul>
        <SlideToggle
          size="compact"
          label="Show as"
          value={view}
          options={[
            { id: "chart", label: "Chart" },
            { id: "table", label: "Table" },
          ]}
          onChange={setView}
        />
      </div>
      {quiet ? (
        <ChartEmpty message="No new customers in these weeks." />
      ) : view === "table" ? (
        <TrendTable weeks={weeks} channels={channels} />
      ) : (
        <div ref={frameRef} className="overflow-x-auto" onMouseLeave={() => setHover(null)}>
          <svg viewBox={`0 0 ${layout.width} ${HEIGHT}`} width={layout.width} height={HEIGHT} role="group" aria-label="New customers per week">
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
                setHover({ week: bar.week, x: box.left + box.width / 2, y: box.top });
              };
              const faded = hover != null && hover.week.start !== bar.week.start;
              return (
                <g
                  key={bar.week.start}
                  tabIndex={0}
                  aria-label={`Week of ${formatDay(bar.week.start)}: ${count(bar.week.total)} new customers`}
                  className="outline-none [&:focus-visible>rect:last-child]:stroke-sky"
                  onPointerEnter={show}
                  onFocus={show}
                  onBlur={() => setHover(null)}
                >
                  {bar.parts.map((part, index) => {
                    // A 2px gap of the surface between stacked parts; only the top part has rounded ends.
                    const last = index === bar.parts.length - 1;
                    const height = Math.max(part.bottom - part.top - (index > 0 ? 2 : 0), 1.5);
                    return (
                      <rect
                        key={part.channel}
                        x={bar.x}
                        y={part.top}
                        width={bar.wide}
                        height={height}
                        rx={last ? Math.min(4, height / 2) : 0}
                        fill={COLORS[part.channel]}
                        opacity={faded ? 0.55 : 1}
                      />
                    );
                  })}
                  {bar.week.total > 0 ? (
                    <text x={bar.x + bar.wide / 2} y={bar.top - 4} textAnchor="middle" className="fill-heading text-[11px] font-semibold">
                      {count(bar.week.total)}
                    </text>
                  ) : null}
                  <rect
                    x={bar.x - (layout.slot - bar.wide) / 2}
                    y={PLOT.top}
                    width={layout.slot}
                    height={HEIGHT - PLOT.top - PLOT.bottom}
                    fill="transparent"
                    strokeWidth={1.5}
                  />
                </g>
              );
            })}
            {weeks.map((week, index) => (
              <text
                key={week.start}
                x={layout.left + layout.slot * (index + 0.5)}
                y={HEIGHT - 8}
                textAnchor="middle"
                className="fill-muted text-xs font-medium"
              >
                {layout.slot < 44 && index % 2 === 1 ? "" : shortDay(week.start)}
              </text>
            ))}
          </svg>
        </div>
      )}
      <ChartTooltip
        model={{
          open: hover != null && view === "chart",
          title: hover ? weekLabel(hover.week) : "",
          series: hover
            ? [
                ...channels.map((channel) => ({ id: channel, label: channel, color: COLORS[channel], value: count(hover.week.counts[channel]) })),
                { id: "total", label: "All channels", value: count(hover.week.total) },
              ]
            : [],
        }}
        anchorX={hover?.x ?? null}
        anchorY={hover?.y ?? null}
        density="compact"
      />
    </div>
  );
}

function weekLabel(week: TrendWeek) {
  return week.start === week.end ? formatDay(week.start) : `${formatDay(week.start)} – ${formatDay(week.end)}`;
}

function TrendTable({ weeks, channels }: { weeks: TrendWeek[]; channels: NcChannel[] }) {
  return (
    <div className="max-h-[300px] overflow-y-auto">
      <DataTable compact>
        <thead>
          <tr>
            <th>Week</th>
            {channels.map((channel) => (
              <th key={channel} className="text-right">
                {channel}
              </th>
            ))}
            <th className="text-right">All channels</th>
          </tr>
        </thead>
        <tbody>
          {weeks.map((week) => (
            <tr key={week.start}>
              <Td nowrap>{weekLabel(week)}</Td>
              {channels.map((channel) => (
                <Td key={channel} right>
                  {count(week.counts[channel])}
                </Td>
              ))}
              <Td right>
                <span className="font-semibold text-heading">{count(week.total)}</span>
              </Td>
            </tr>
          ))}
        </tbody>
      </DataTable>
    </div>
  );
}
