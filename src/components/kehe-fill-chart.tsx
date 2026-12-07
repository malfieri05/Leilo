import { CHANNEL_COLORS } from "@/components/analytics";
import type { FillWeekPoint } from "@/lib/sources/kehe-fill-model";

const ORDERED = "#f6e7b2";
const SHIPPED = CHANNEL_COLORS.kehe;
const LINE = "#243038";

export function KeheFillChart({ weeks }: { weeks: FillWeekPoint[] }) {
  if (weeks.length === 0) {
    return <p className="text-sm text-muted">No KEHE orders in this period.</p>;
  }

  const width = 720;
  const height = 240;
  const plot = { left: 52, right: 36, top: 12, bottom: 28 };
  const innerW = width - plot.left - plot.right;
  const innerH = height - plot.top - plot.bottom;
  const maxDollar = Math.max(...weeks.map((week) => Math.max(week.ordered, week.shipped)), 1);
  const baseline = plot.top + innerH;
  const slot = innerW / weeks.length;
  const barW = Math.min(10, Math.max(2, slot * 0.26));
  const yDollar = (value: number) => baseline - (value / maxDollar) * innerH;
  const yFill = (fill: number) => baseline - Math.min(1, Math.max(0, fill)) * innerH;
  const labelEvery = weeks.length > 16 ? Math.ceil(weeks.length / 8) : 1;

  let drawing = false;
  const line = weeks
    .map((week, index) => {
      if (week.fill == null) {
        drawing = false;
        return "";
      }
      const x = plot.left + slot * index + slot / 2;
      const command = `${drawing ? "L" : "M"} ${x.toFixed(1)} ${yFill(week.fill).toFixed(1)}`;
      drawing = true;
      return command;
    })
    .join(" ");

  return (
    <figure className="flex flex-col gap-3">
      <svg viewBox={`0 0 ${width} ${height}`} role="img" className="h-auto w-full text-muted">
        <title>
          {weeks
            .map((week) => `${week.week} ordered ${week.ordered} shipped ${week.shipped}`)
            .join(", ")}
        </title>
        {[0, 0.5, 1].map((fraction) => {
          const value = maxDollar * fraction;
          const y = yDollar(value);
          return (
            <g key={fraction}>
              <line x1={plot.left} x2={width - plot.right} y1={y} y2={y} stroke="currentColor" strokeOpacity="0.12" />
              <text x={plot.left - 8} y={y + 4} textAnchor="end" fill="currentColor" fontSize="10">
                {compactMoney(value)}
              </text>
            </g>
          );
        })}
        {[0, 0.5, 1].map((fraction) => (
          <text
            key={fraction}
            x={width - 4}
            y={plot.top + innerH - fraction * innerH + 4}
            textAnchor="end"
            fill="currentColor"
            fontSize="10"
          >
            {Math.round(fraction * 100)}%
          </text>
        ))}
        {weeks.map((week, index) => {
          const center = plot.left + slot * index + slot / 2;
          const orderedH = Math.max(baseline - yDollar(week.ordered), week.ordered > 0 ? 1 : 0);
          const shippedH = Math.max(baseline - yDollar(week.shipped), week.shipped > 0 ? 1 : 0);
          return (
            <g key={week.week}>
              <rect x={center - barW - 1} y={baseline - orderedH} width={barW} height={orderedH} fill={ORDERED} rx="1" />
              <rect x={center + 1} y={baseline - shippedH} width={barW} height={shippedH} fill={SHIPPED} rx="1" />
              {index % labelEvery === 0 ? (
                <text x={center} y={height - 8} textAnchor="middle" fill="currentColor" fontSize="10">
                  {shortWeek(week.week)}
                </text>
              ) : null}
            </g>
          );
        })}
        {line ? <path d={line} fill="none" stroke={LINE} strokeWidth="2" /> : null}
      </svg>
      <figcaption className="flex flex-wrap gap-4 text-xs text-muted">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: ORDERED }} /> $ ordered
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: SHIPPED }} /> $ shipped
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-0.5 w-4" style={{ background: LINE }} /> Fill rate
        </span>
      </figcaption>
    </figure>
  );
}

function shortWeek(iso: string) {
  const [, month, day] = iso.split("-");
  return `${Number(month)}/${Number(day)}`;
}

function compactMoney(value: number) {
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(value >= 10_000_000 ? 0 : 1)}M`;
  if (value >= 1000) return `$${Math.round(value / 1000)}k`;
  return `$${Math.round(value)}`;
}
