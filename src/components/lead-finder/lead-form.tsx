"use client";

import { useEffect, useState, type ReactNode } from "react";
import { leadCountiesAction } from "@/app/(dashboard)/lead-gen/find-leads-actions";
import { InfoTip } from "@/components/info-tip";
import { LEAD_TYPE_NOTES, LEAD_TYPES, type LeadType } from "@/config/lead-finder";
import { areaFiltersFor, DISTANCE_CHOICES, LEAD_STATES } from "@/lib/lead-finder/filters";

/** What is in the form. Every value is text, as typed; the server checks them (readFilters). */
export type LeadFormValues = Record<string, string>;

export function LeadForm({
  values,
  onChange,
  onRun,
  running,
  disabled,
  partners,
}: {
  values: LeadFormValues;
  onChange: (values: LeadFormValues) => void;
  onRun: () => void;
  running: boolean;
  disabled: boolean;
  partners: { id: string; name: string }[];
}) {
  const [counties, setCounties] = useState<{ state: string; list: { fips: string; name: string }[] }>({ state: "", list: [] });
  const { type = "", state = "" } = values;
  const set = (key: string, value: string) => onChange({ ...values, [key]: value });

  useEffect(() => {
    if (!state) return;
    let stale = false;
    void leadCountiesAction(state).then((list) => {
      if (!stale) setCounties({ state, list });
    });
    return () => {
      stale = true;
    };
  }, [state]);

  const area = areaFiltersFor(type as LeadType | "");
  const groups = [...new Set(area.map((filter) => filter.group))];
  const used = area.filter((filter) => values[filter.key]).length;

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        onRun();
      }}
    >
      <div className="grid gap-x-3 gap-y-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        <Field label="Industry Type" note="required" tip={type ? LEAD_TYPE_NOTES[type as LeadType] : "The kind of store to look for. Pick one to see what the store data counts as that type."}>
          <select className="field" required value={type} onChange={(event) => set("type", event.target.value)} aria-label="Industry Type">
            <option value="">Choose a type</option>
            {LEAD_TYPES.map((item) => <option key={item}>{item}</option>)}
          </select>
        </Field>
        <Field label="State" note="required">
          <select className="field" required value={state} onChange={(event) => onChange({ ...values, state: event.target.value, county: "", city: "" })} aria-label="State">
            <option value="">Choose a state</option>
            {LEAD_STATES.map((item) => <option key={item.code} value={item.code}>{item.name}</option>)}
          </select>
        </Field>
        <Field label="County">
          <select className="field" value={values.county ?? ""} disabled={!state} onChange={(event) => set("county", event.target.value)} aria-label="County">
            <option value="">{state ? "Any county" : "Choose a state first"}</option>
            {(counties.state === state ? counties.list : []).map((item) => <option key={item.fips} value={item.fips}>{item.name}</option>)}
          </select>
        </Field>
        <Field label="City">
          <input className="field" value={values.city ?? ""} placeholder="Any city" onChange={(event) => set("city", event.target.value)} aria-label="City" />
        </Field>
        <Field label="Distance from a customer" tip="Straight-line miles from the nearest current customer LOCATION. Past Customers do not count.">
          <select className="field" value={values.within ?? ""} onChange={(event) => set("within", event.target.value)} aria-label="Distance from a customer">
            <option value="">Any distance</option>
            {DISTANCE_CHOICES.map((miles) => <option key={miles} value={miles}>Within {miles} mi</option>)}
          </select>
        </Field>
        <Field label="DSD partner coverage" tip="Uses the partner areas on the DSD map: whole states, counties, and 40 miles around listed cities.">
          <select className="field" value={values.partner ?? ""} onChange={(event) => set("partner", event.target.value)} aria-label="DSD partner coverage">
            <option value="">Covered or not</option>
            <option value="covered">Covered by any partner</option>
            <option value="none">Not covered</option>
            {partners.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </Field>
        <Field label="Chain or independent" tip="Chain means a known brand in the name, or a website or brand shared by 10 or more listings.">
          <select className="field" value={values.ownership ?? ""} onChange={(event) => set("ownership", event.target.value)} aria-label="Chain or independent">
            <option value="">Both</option>
            <option value="independent">Independent only</option>
            <option value="chain">Chain only</option>
          </select>
        </Field>
      </div>

      <details className="rounded-2xl border border-line px-4 py-3">
        <summary className="cursor-pointer text-sm font-semibold text-heading">
          Area filters{used ? ` (${used} set)` : ""} <span className="font-normal text-muted">optional facts about the neighborhood, not a rating</span>
        </summary>
        <div className="mt-4 grid gap-x-6 gap-y-4 md:grid-cols-2 xl:grid-cols-3">
          {groups.map((group) => (
            <fieldset key={group} className="min-w-0">
              <legend className="mb-1.5 text-xs font-medium text-muted">{group}</legend>
              <div className="grid grid-cols-2 gap-2">
                {area.filter((filter) => filter.group === group).map((filter) => (
                  <label key={filter.key} className="flex min-w-0 flex-col gap-1 text-xs text-muted">
                    {filter.label}{filter.unit ? ` (${filter.unit})` : ""}
                    <input
                      className="field"
                      type="number"
                      inputMode="decimal"
                      min={0}
                      max={filter.unit === "%" ? 100 : undefined}
                      step="any"
                      value={values[filter.key] ?? ""}
                      onChange={(event) => set(filter.key, event.target.value)}
                      aria-label={`${group}: ${filter.label}`}
                    />
                  </label>
                ))}
              </div>
            </fieldset>
          ))}
        </div>
      </details>

      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className="btn btn-primary" disabled={running || disabled}>
          {running ? "Running…" : "Run report"}
        </button>
        <button type="button" className="btn btn-secondary" onClick={() => onChange({})} disabled={running || !Object.values(values).some(Boolean)}>
          Clear
        </button>
        <p className="text-xs text-muted">Nothing runs until you click Run report. Each report is saved for everyone.</p>
      </div>
    </form>
  );
}

function Field({ label, note, tip, children }: { label: string; note?: string; tip?: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <span className="flex min-h-[18px] items-center gap-1.5 text-xs font-medium text-muted">
        {label}
        {note ? <span className="font-normal">({note})</span> : null}
        {tip ? <InfoTip text={tip} ariaLabel={`About ${label}`} /> : null}
      </span>
      {children}
    </div>
  );
}
