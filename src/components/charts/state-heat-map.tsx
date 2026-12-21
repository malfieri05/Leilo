"use client";

import { useEffect, useMemo, useState } from "react";
import { ChartEmpty, ChartTooltip } from "@/components/analytics";
import { sequence } from "@/components/charts/chart-colors";
import { DataTable, Td } from "@/components/directory/directory-ui";
import { COUNTY_GEOJSON_URL, GEOJSON_URL, loadGeoJson } from "@/components/dsd-territory-map";
import { shadeBreaks, shadeOf, type StateRow } from "@/lib/charts/model";
import { MAP_HEIGHT, MAP_WIDTH, milesToMap, outlinePath, projectUs, usPath } from "@/lib/charts/us-projection";
import { countyMatchKey, stateFromFips, STATE_NAME_TO_CODE } from "@/lib/dsd/territory-states";
import { formatMoney } from "@/lib/format/money";
import { stateDisplayName } from "@/lib/sources/landed-state";

export type StateMetric = "revenue" | "locations" | "canPods";
export const STATE_METRICS: { id: StateMetric; label: string }[] = [
  { id: "revenue", label: "Revenue" },
  { id: "locations", label: "Locations" },
  { id: "canPods", label: "Can PODs" },
];

/** Only what the outlines need. */
export type Territory = {
  id: string;
  name: string;
  color: string;
  states: string[];
  counties: { state: string; name: string }[];
  metros: { lat: number | null; lng: number | null }[];
};

const METRO_MILES = 40;
const count = (value: number) => value.toLocaleString("en-US");
const metricText = (value: number, metric: StateMetric) => (metric === "revenue" ? formatMoney(value) : count(value));
export const stateName = (code: string) => (code ? stateDisplayName(code) || code : "No state on file");

type Shape = { code: string; path: string; geometry: GeoJSON.Geometry };

export function StateHeatMap({
  rows,
  metric,
  view,
  territories,
  onPick,
  emptyMessage,
}: {
  rows: StateRow[];
  metric: StateMetric;
  view: "map" | "table";
  territories: Territory[];
  onPick: (row: StateRow) => void;
  emptyMessage: string;
}) {
  const [shapes, setShapes] = useState<Shape[] | null>(null);
  const [counties, setCounties] = useState<Map<string, GeoJSON.Geometry> | null>(null);
  const [failed, setFailed] = useState(false);
  const [hover, setHover] = useState<{ code: string; x: number; y: number } | null>(null);
  const needsCounties = territories.some((item) => item.counties.length > 0);

  useEffect(() => {
    let live = true;
    loadGeoJson(GEOJSON_URL)
      .then((data) => {
        if (!live) return;
        setShapes(
          data.features.flatMap((feature) => {
            const name = feature.properties?.name;
            const code = typeof name === "string" ? STATE_NAME_TO_CODE[name.toLowerCase()] : undefined;
            return code ? [{ code, path: usPath(feature.geometry, code), geometry: feature.geometry }] : [];
          }),
        );
      })
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    if (!needsCounties) return;
    let live = true;
    loadGeoJson(COUNTY_GEOJSON_URL)
      .then((data) => {
        if (!live) return;
        setCounties(
          new Map(
            data.features.flatMap((feature) => {
              const state = stateFromFips(feature.properties?.STATE);
              const name = feature.properties?.NAME;
              return state && typeof name === "string" ? [[countyMatchKey(state, name), feature.geometry] as const] : [];
            }),
          ),
        );
      })
      // The shading still works without county outlines.
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [needsCounties]);

  const breaks = useMemo(() => shadeBreaks(rows.map((row) => row[metric])), [rows, metric]);
  const colors = sequence(breaks.length);
  const byState = useMemo(() => new Map(rows.map((row) => [row.state, row])), [rows]);
  const outlines = useMemo(
    () =>
      territories.map((item) => ({
        ...item,
        path: outlinePath([
          ...(shapes ?? [])
            .filter((shape) => item.states.includes(shape.code))
            .map((shape) => ({ geometry: shape.geometry, state: shape.code })),
          ...item.counties
            .filter((county) => !item.states.includes(county.state))
            .map((county) => ({ geometry: counties?.get(countyMatchKey(county.state, county.name)), state: county.state })),
        ]),
        circles: item.metros.flatMap((metro) => (metro.lat != null && metro.lng != null ? [projectUs(metro.lng, metro.lat)] : [])),
      })),
    [territories, shapes, counties],
  );

  if (!rows.length) return <ChartEmpty message={emptyMessage} />;
  if (view === "table" || failed) {
    return (
      <>
        {failed && view === "map" ? (
          <p className="mb-2 text-sm text-muted">The map could not load, so here are the numbers.</p>
        ) : null}
        <StateTable rows={rows} metric={metric} onPick={onPick} />
      </>
    );
  }

  const onMap = new Set(shapes?.map((shape) => shape.code));
  const elsewhere = shapes ? rows.filter((row) => !onMap.has(row.state)) : [];
  const active = hover ? byState.get(hover.code) : undefined;

  return (
    <div className="flex flex-col gap-3">
      <svg
        viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`}
        className="mx-auto block h-auto max-h-[430px] w-full"
        role="group"
        aria-label={`${STATE_METRICS.find((item) => item.id === metric)?.label} by state`}
        onMouseLeave={() => setHover(null)}
      >
        {(shapes ?? []).map((shape) => {
          const row = byState.get(shape.code);
          const shade = row ? shadeOf(row[metric], breaks) : -1;
          const lit = hover?.code === shape.code;
          const show = (event: React.PointerEvent | React.FocusEvent) => {
            const box = event.currentTarget.getBoundingClientRect();
            setHover({ code: shape.code, x: box.left + box.width / 2, y: box.top + box.height / 3 });
          };
          return (
            <path
              key={shape.code}
              d={shape.path}
              fill={shade < 0 ? "var(--badge-neutral-bg)" : colors[shade]}
              stroke={lit ? "var(--heading)" : "var(--surface)"}
              strokeWidth={lit ? 2 : 1}
              className={`outline-none ${row ? "cursor-pointer" : ""}`}
              role={row ? "button" : undefined}
              tabIndex={row ? 0 : undefined}
              aria-label={`${stateName(shape.code)}: ${row ? metricText(row[metric], metric) : "no orders"}`}
              onPointerEnter={show}
              onFocus={show}
              onBlur={() => setHover(null)}
              onClick={() => row && onPick(row)}
              onKeyDown={(event) => {
                if (row && (event.key === "Enter" || event.key === " ")) {
                  event.preventDefault();
                  onPick(row);
                }
              }}
            />
          );
        })}
        <g fill="none" pointerEvents="none" strokeLinejoin="round" strokeLinecap="round">
          {outlines.map((item) => (
            <g key={item.id} stroke={item.color} strokeWidth={2.5}>
              {item.path ? <path d={item.path} /> : null}
              {item.circles.map(([x, y]) => (
                <circle key={`${x}-${y}`} cx={x} cy={y} r={milesToMap(METRO_MILES)} />
              ))}
            </g>
          ))}
        </g>
      </svg>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
        {breaks.map((from, index) => (
          <li key={from} className="flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-4 rounded-[3px]" style={{ backgroundColor: colors[index] }} aria-hidden />
            {shadeLabel(breaks, index, metric)}
          </li>
        ))}
        <li className="flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-4 rounded-[3px] bg-[var(--badge-neutral-bg)]" aria-hidden />
          No orders
        </li>
      </ul>
      {elsewhere.length ? (
        <p className="text-xs text-muted">
          Not on the map:{" "}
          {elsewhere.map((row, index) => (
            <span key={row.state}>
              {index ? ", " : ""}
              <button type="button" className="name-link" onClick={() => onPick(row)}>
                {stateName(row.state)}
              </button>{" "}
              {metricText(row[metric], metric)}
            </span>
          ))}
        </p>
      ) : null}
      {territories.length ? (
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted" aria-label="Partner territories">
          {territories.map((item) => (
            <li key={item.id} className="flex items-center gap-1.5">
              <span className="inline-block size-2.5 rounded-[3px] border-2" style={{ borderColor: item.color }} aria-hidden />
              {item.name}
            </li>
          ))}
        </ul>
      ) : null}
      <ChartTooltip
        model={{
          open: hover != null,
          title: hover ? stateName(hover.code) : "",
          series: hover
            ? STATE_METRICS.map((item) => ({ id: item.id, label: item.label, value: metricText(active?.[item.id] ?? 0, item.id) }))
            : [],
        }}
        anchorX={hover?.x ?? null}
        anchorY={hover?.y ?? null}
        density="compact"
      />
    </div>
  );
}

function shadeLabel(breaks: number[], index: number, metric: StateMetric) {
  if (breaks.length === 1) return "Has orders";
  if (index === 0) return `Under ${metricText(breaks[1], metric)}`;
  if (index === breaks.length - 1) return `${metricText(breaks[index], metric)} or more`;
  return `${metricText(breaks[index], metric)} to ${metricText(breaks[index + 1], metric)}`;
}

function StateTable({ rows, metric, onPick }: { rows: StateRow[]; metric: StateMetric; onPick: (row: StateRow) => void }) {
  const sorted = [...rows].sort((a, b) => b[metric] - a[metric]);
  return (
    <div className="max-h-[480px] overflow-y-auto">
      <DataTable compact>
        <thead>
          <tr>
            <th>State</th>
            {STATE_METRICS.map((item) => (
              <th key={item.id} className="text-right">
                {item.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.map((row) => (
            <tr key={row.state}>
              <Td>
                <button type="button" className="name-link" onClick={() => onPick(row)}>
                  {stateName(row.state)}
                </button>
              </Td>
              {STATE_METRICS.map((item) => (
                <Td key={item.id} right>
                  {metricText(row[item.id], item.id)}
                </Td>
              ))}
            </tr>
          ))}
        </tbody>
      </DataTable>
    </div>
  );
}
