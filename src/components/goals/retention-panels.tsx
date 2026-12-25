"use client";

import { useState } from "react";
import { CURRENT_PERIOD_LINE } from "@/components/analytics/chart-palette";
import { InfoTip } from "@/components/info-tip";
import { shortDate } from "@/components/goals/goal-parts";
import { formatGoalNumber } from "@/lib/goals/model";
import { QUARTER_CUSTOMER_INFO, QUARTER_REVENUE_INFO, RETENTION_PACE_INFO } from "@/lib/goals/metrics";
import type { Kept, RetentionReport } from "@/lib/goals/retention";

/** Panels ARK works out from orders. Every count is LOCATIONS. */

const pct = (value: number | null | undefined) => (value == null ? "–" : `${(value * 100).toFixed(1)}%`);
/** Change in percentage points. */
const points = (now: number | null | undefined, then: number | null | undefined) => {
  if (now == null || then == null) return "–";
  const change = Math.round((now - then) * 1000) / 10;
  return `${change > 0 ? "+" : change < 0 ? "−" : ""}${Math.abs(change).toFixed(1)}`;
};
const customers = (kept: Kept | undefined) => (kept ? `${kept.kept.toLocaleString("en-US")} of ${kept.base.toLocaleString("en-US")} locations` : undefined);
const dollars = (kept: Kept | undefined) => (kept ? `${formatGoalNumber(kept.kept, "usd")} against ${formatGoalNumber(kept.base, "usd")}` : undefined);

function Head({ children, info, title }: { children: React.ReactNode; info?: string; title?: string }) {
  return (
    <th scope="col" className="num">
      <span className="inline-flex items-center gap-1">
        {children}
        {info ? <InfoTip text={info} title={title} ariaLabel={`How ${title} is calculated`} /> : null}
      </span>
    </th>
  );
}

export function QuarterlyRetention({ report }: { report: RetentionReport }) {
  const { year, quarters, quarterAverage, quarterSamePoint } = report;
  const at = (of: number, quarter: number) => quarters.find((item) => item.year === of && item.quarter === quarter);
  return (
    <div className="relative overflow-x-auto">
      <table className="goal-table data-table w-full text-sm">
        <thead>
          <tr>
            <th scope="col">Quarter</th>
            <Head info={QUARTER_CUSTOMER_INFO} title="Quarterly customer retention">Locations kept {year - 1}</Head>
            <Head>{year}</Head>
            <Head>vs {year - 1}</Head>
            <Head>vs avg</Head>
            <Head info={QUARTER_REVENUE_INFO} title="Quarterly revenue retention">Revenue {year - 1}</Head>
            <Head>{year}</Head>
            <Head>vs {year - 1}</Head>
            <Head>vs avg</Head>
          </tr>
        </thead>
        <tbody>
          {[1, 2, 3, 4].map((quarter) => {
            const last = at(year - 1, quarter);
            const now = at(year, quarter);
            // Compared with as much of last year's quarter as this year's reports cover, until all of them are in.
            const against = quarterSamePoint[quarter];
            const settled = now && last && !now.partial && against?.customers.kept === last.customers.kept && against.revenue.kept === last.revenue.kept;
            return (
              <tr key={quarter}>
                <td className="font-semibold text-heading">
                  Q{quarter}
                  {last?.partial || (now && !settled) ? <span className="font-normal text-muted"> so far</span> : null}
                </td>
                <td className="num" title={customers(last?.customers)}>{pct(last?.customers.rate)}</td>
                <td className="num" title={customers(now?.customers)}>{pct(now?.customers.rate)}</td>
                <td className="num">{points(now?.customers.rate, against?.customers.rate)}</td>
                <td className="num">{!settled ? "–" : points(now?.customers.rate, quarterAverage.customers)}</td>
                <td className="num" title={dollars(last?.revenue)}>{pct(last?.revenue.rate)}</td>
                <td className="num" title={dollars(now?.revenue)}>{pct(now?.revenue.rate)}</td>
                <td className="num">{points(now?.revenue.rate, against?.revenue.rate)}</td>
                <td className="num">{!settled ? "–" : points(now?.revenue.rate, quarterAverage.revenue)}</td>
              </tr>
            );
          })}
          <tr>
            <td className="text-muted">{year - 1} average</td>
            <td className="num font-semibold text-heading">{pct(quarterAverage.customers)}</td>
            <td colSpan={3} />
            <td className="num font-semibold text-heading">{pct(quarterAverage.revenue)}</td>
            <td colSpan={3} className="num !pr-0 text-xs text-muted">Changes are in points.</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function RetentionPace({ report, today }: { report: RetentionReport; today: string }) {
  const { year, pace, current, samePoint } = report;
  const [hover, setHover] = useState<number | null>(null);
  const width = 520;
  const height = 150;
  const x = (index: number) => 34 + (index * (width - 48)) / 11;
  const y = (value: number) => 10 + (1 - value) * (height - 34);
  const line = (values: (number | null)[]) =>
    values.flatMap((value, index) => (value == null ? [] : [`${index === 0 || values[index - 1] == null ? "M" : "L"}${x(index).toFixed(1)} ${y(value).toFixed(1)}`])).join(" ");
  const series = [
    { name: String(year), values: pace.current, color: CURRENT_PERIOD_LINE },
    { name: String(year - 1), values: pace.last, color: "var(--muted)" },
  ].filter((item) => item.values.some((value) => value != null));
  const running = Number(today.slice(5, 7)) - 1;
  const latest = pace.last.findLastIndex((value) => value != null);
  return (
    <div>
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
        {current && samePoint ? (
          <span className="text-sm text-ink">
            <strong className="text-heading">{pct(current.all.customers.rate)}</strong> of {year - 1} locations have reordered as of {shortDate(today)}, against{" "}
            <strong className="text-heading">{pct(samePoint.all.customers.rate)}</strong> at the same point of {year - 1}.
          </span>
        ) : (
          <span>
            The {year} line starts Jan 1. {year - 1} so far: <strong className="text-heading">{pct(pace.last[latest])}</strong> of {year - 2} locations.
          </span>
        )}
        <InfoTip text={RETENTION_PACE_INFO} title="Pace of last year's stores" ariaLabel="How pace is calculated" />
      </p>
      <p className="mt-1 flex gap-4 text-xs text-ink">
        {series.map((item) => (
          <span key={item.name} className="inline-flex items-center gap-1.5">
            <span className="h-0.5 w-4 rounded" style={{ background: item.color }} aria-hidden />
            {item.name}
            {hover != null ? <strong className="tabular-nums text-heading">{pct(item.values[hover])}</strong> : null}
          </span>
        ))}
        {hover != null ? <span className="text-muted">by the end of {MONTHS[hover]}{hover === running ? ` (${today.slice(0, 4)} so far)` : ""}</span> : null}
      </p>
      <svg viewBox={`0 0 ${width} ${height}`} className="mt-1 w-full" role="img" aria-label={series.map((item) => `${item.name}: ${item.values.map((value, index) => `${MONTHS[index]} ${pct(value)}`).join(", ")}`).join(". ")} onMouseLeave={() => setHover(null)}>
        {[0, 0.5, 1].map((value) => (
          <g key={value}>
            <line x1={34} x2={width - 14} y1={y(value)} y2={y(value)} stroke="var(--gridline)" />
            <text x={28} y={y(value) + 4} textAnchor="end" className="fill-muted text-[11px]">{value * 100}%</text>
          </g>
        ))}
        {hover != null ? <line x1={x(hover)} x2={x(hover)} y1={8} y2={height - 24} stroke="var(--muted)" strokeWidth={1} /> : null}
        {[...series].reverse().map((item) => (
          <g key={item.name}>
            <path d={line(item.values)} fill="none" stroke={item.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            {item.values.map((value, index) =>
              value != null && (hover === index || (hover == null && index === item.values.findLastIndex((other) => other != null))) ? (
                <circle key={index} cx={x(index)} cy={y(value)} r={4} fill={item.color} stroke="var(--surface)" strokeWidth={2} />
              ) : null,
            )}
          </g>
        ))}
        {MONTHS.map((month, index) => (
          <g key={month}>
            <text x={x(index)} y={height - 6} textAnchor="middle" className="fill-muted text-[11px]">{month}</text>
            <rect x={x(index) - 20} y={0} width={40} height={height} fill="transparent" onMouseEnter={() => setHover(index)} />
          </g>
        ))}
      </svg>
    </div>
  );
}

export function ChannelRetention({ report }: { report: RetentionReport }) {
  const { year, last, current, samePoint } = report;
  return (
    <div className="relative overflow-x-auto">
      <table className="goal-table data-table w-full text-sm">
        <thead>
          <tr>
            <th scope="col">Channel</th>
            <Head title="retention by channel" info={`Stores that bought in the channel one year and in the same channel the next. A store that moved to another channel is not kept here, but is kept in "All channels".`}>
              Locations kept {year - 2}→{year - 1}
            </Head>
            <Head>{year - 1}→{year}</Head>
            <Head>Same date</Head>
            <Head>Revenue {year - 2}→{year - 1}</Head>
            <Head>{year - 1}→{year}</Head>
            <Head>Same date</Head>
          </tr>
        </thead>
        <tbody>
          {(["Direct", "KEHE", "DSD", "all"] as const).map((channel) => (
            <tr key={channel}>
              <td className="font-semibold text-heading">{channel === "all" ? "All channels" : channel}</td>
              <td className="num" title={customers(last[channel].customers)}>{pct(last[channel].customers.rate)}</td>
              <td className="num" title={customers(current?.[channel].customers)}>{pct(current?.[channel].customers.rate)}</td>
              <td className="num text-muted" title={customers(samePoint?.[channel].customers)}>{pct(samePoint?.[channel].customers.rate)}</td>
              <td className="num" title={dollars(last[channel].revenue)}>{pct(last[channel].revenue.rate)}</td>
              <td className="num" title={dollars(current?.[channel].revenue)}>{pct(current?.[channel].revenue.rate)}</td>
              <td className="num !pr-0 text-muted" title={dollars(samePoint?.[channel].revenue)}>{pct(samePoint?.[channel].revenue.rate)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function DirectRetention({ report }: { report: RetentionReport }) {
  return (
    <div className="relative overflow-x-auto">
    <table className="goal-table data-table w-full text-sm">
      <thead>
        <tr>
          <th scope="col">
            <span className="inline-flex items-center gap-1">
              Years
              <InfoTip text="Stores that ordered Direct one year and Direct again the next. Direct orders are the only channel with full history back to 2022." title="Direct-only trend" ariaLabel="How the Direct-only trend is calculated" />
            </span>
          </th>
          <th scope="col">Customer<wbr /> retention</th>
          <Head>Locations kept</Head>
          <Head>Revenue</Head>
        </tr>
      </thead>
      <tbody>
        {report.direct.map(({ from, to, partial, pair }) => (
          <tr key={to}>
            <td className="whitespace-nowrap font-semibold text-heading">
              {from}→{to}
              {partial ? <span className="font-normal text-muted"> so far</span> : null}
            </td>
            <td className="!align-middle">
              <span className="flex items-center gap-2">
                <span className="h-1.5 min-w-10 flex-1 @max-[26rem]:hidden rounded-full bg-cream" aria-hidden>
                  <span className="block h-full rounded-full bg-[var(--channel-direct)]" style={{ width: `${Math.min(1, pair.customers.rate ?? 0) * 100}%` }} />
                </span>
                <span className="w-12 text-right tabular-nums">{pct(pair.customers.rate)}</span>
              </span>
            </td>
            <td className="num">{pair.customers.kept.toLocaleString("en-US")} of {pair.customers.base.toLocaleString("en-US")}</td>
            <td className="num !pr-0" title={dollars(pair.revenue)}>{pct(pair.revenue.rate)}</td>
          </tr>
        ))}
      </tbody>
    </table>
    </div>
  );
}
