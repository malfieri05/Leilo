"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { InfoTip } from "@/components/info-tip";
import { SlideToggle } from "@/components/slide-toggle";
import { COLUMNS_VERSION, columnsFor, prefsCookieName, sanitizeColumns, type DirectoryTable } from "@/lib/directory/columns";
import type { DirectoryLevel } from "@/lib/directory/types";
import { REORDER_TIP } from "@/lib/reorder/tips";

type Option = { id: string; label: string };

export type ToolbarOptions = {
  industries: string[];
  states: string[];
  owners: string[];
  through: Option[];
};

/** Reads and writes the directory URL. Every filter lives in the query string so "Copy link" works. */
export function useUrlState() {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const [pending, startTransition] = useTransition();

  function push(patch: Record<string, string | null>, options: { keepPage?: boolean } = {}) {
    const params = new URLSearchParams(search.toString());
    if (!options.keepPage) params.delete("page");
    for (const [key, value] of Object.entries(patch)) {
      if (value == null || value === "") params.delete(key);
      else params.set(key, value);
    }
    const text = params.toString();
    startTransition(() => {
      router.push(text ? `${pathname}?${text}` : pathname, { scroll: false });
    });
  }

  return { search, push, pending };
}

export type FilterChip = { key: string; label: string; clear: Record<string, string | null> };

export function DirectoryToolbar({
  level,
  options,
  chips,
  q,
  industry,
  through,
  state,
  owner,
  lastFrom,
  lastTo,
  structure,
  overdue,
}: {
  level: DirectoryLevel;
  options: ToolbarOptions;
  chips: FilterChip[];
  q: string;
  industry: string[];
  through: string[];
  state: string;
  owner: string;
  lastFrom: string;
  lastTo: string;
  structure: "" | "single" | "multi";
  overdue: boolean;
}) {
  const { push, pending } = useUrlState();

  const clearAll: Record<string, string | null> = {
    q: null,
    industry: null,
    status: null,
    through: null,
    state: null,
    owner: null,
    lastOrder: null,
    lastFrom: null,
    lastTo: null,
    structure: null,
    account: null,
    overdue: null,
  };

  return (
    <div className="flex flex-col gap-3" aria-busy={pending}>
      <div className="flex flex-wrap items-center gap-3">
        <SlideToggle
          size="raised"
          label="Directory level"
          value={level}
          options={[
            { id: "accounts" as const, label: "Accounts" },
            { id: "locations" as const, label: "Locations" },
          ]}
          onChange={(next) => {
            if (next === level) return;
            // Sort, columns, and level-only filters do not carry across levels.
            push({
              level: next === "locations" ? "locations" : null,
              sort: null,
              dir: null,
              cols: null,
              structure: null,
              account: null,
            });
          }}
        />
        <SearchBox
          q={q}
          placeholder={level === "accounts" ? "Search accounts" : "Search locations, accounts, addresses"}
          label={level === "accounts" ? "Search accounts" : "Search locations"}
          onSearch={(next) => push({ q: next || null })}
        />
      </div>

      <div className="grid grid-cols-2 items-center gap-2 sm:flex sm:flex-wrap">
        <MultiSelect
          label="Industry type"
          options={options.industries.map((value) => ({ id: value, label: value }))}
          selected={industry}
          onChange={(next) => push({ industry: next.join(",") || null })}
        />
        <MultiSelect
          label="Buys through"
          options={options.through}
          selected={through}
          onChange={(next) => push({ through: next.join(",") || null })}
        />
        <SingleSelect
          label="State"
          allLabel="All states"
          value={state}
          options={options.states.map((value) => ({ id: value, label: value }))}
          onChange={(next) => push({ state: next || null })}
        />
        <SingleSelect
          label="Owner"
          allLabel="All owners"
          value={owner}
          options={options.owners.map((value) => ({ id: value, label: value }))}
          onChange={(next) => push({ owner: next || null })}
        />
        <div className="col-span-2 flex flex-wrap items-center gap-1.5 sm:flex-nowrap">
          <span className="w-full text-xs font-medium italic text-muted sm:w-auto">Last order</span>
          <input
            type="date"
            aria-label="Last order from"
            value={lastFrom}
            max={lastTo || undefined}
            onChange={(event) => push({ lastFrom: event.target.value || null, lastOrder: null })}
            className="field w-auto min-w-0 flex-1 sm:min-w-[9.5rem] sm:flex-none"
          />
          <span className="text-xs text-muted">to</span>
          <input
            type="date"
            aria-label="Last order to"
            value={lastTo}
            min={lastFrom || undefined}
            onChange={(event) => push({ lastTo: event.target.value || null, lastOrder: null })}
            className="field w-auto min-w-0 flex-1 sm:min-w-[9.5rem] sm:flex-none"
          />
        </div>
        {level === "accounts" ? (
          <SlideToggle
            size="compact"
            label="Account structure"
            className="col-span-2 justify-self-start"
            value={structure || "all"}
            options={[
              { id: "all" as const, label: "All" },
              { id: "single" as const, label: "Single store" },
              { id: "multi" as const, label: "Multi-location" },
            ]}
            onChange={(next) => push({ structure: next === "all" ? null : next })}
          />
        ) : null}
        <div className="col-span-2 flex items-center gap-1.5 justify-self-start">
          <SlideToggle
            size="compact"
            label="Reorder timing"
            value={overdue ? "overdue" : "any"}
            options={[
              { id: "any" as const, label: "Any timing" },
              { id: "overdue" as const, label: "Overdue" },
            ]}
            onChange={(next) => push({ overdue: next === "overdue" ? "1" : null })}
          />
          <InfoTip
            text={level === "accounts" ? `Accounts with at least one overdue location today. ${REORDER_TIP}` : `As of today. ${REORDER_TIP}`}
            ariaLabel="How overdue to reorder is worked out"
          />
        </div>
      </div>

      <FilterChips chips={chips} clearAll={clearAll} onChange={push} />
    </div>
  );
}

/** Search field that writes to the URL 300 ms after the last keystroke. */
export function SearchBox({
  q,
  placeholder,
  label,
  onSearch,
}: {
  q: string;
  placeholder: string;
  label: string;
  onSearch: (next: string) => void;
}) {
  const [text, setText] = useState(q);
  const lastQ = useRef(q);
  const [seenQ, setSeenQ] = useState(q);

  // When the URL search changes (back button, Clear all), show it in the box.
  if (seenQ !== q) {
    setSeenQ(q);
    setText(q);
  }

  useEffect(() => {
    lastQ.current = q;
  }, [q]);

  useEffect(() => {
    if (text.trim() === lastQ.current) return;
    const timer = window.setTimeout(() => {
      lastQ.current = text.trim();
      onSearch(text.trim());
    }, 300);
    return () => window.clearTimeout(timer);
    // onSearch is rebuilt every render; only the typed text should restart the timer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);

  return (
    <input
      type="search"
      value={text}
      onChange={(event) => setText(event.target.value)}
      placeholder={placeholder}
      aria-label={label}
      className="field min-w-[14rem] flex-1 sm:max-w-md"
    />
  );
}

/** Removable chips for the active filters, with Clear all. */
export function FilterChips({
  chips,
  clearAll,
  onChange,
}: {
  chips: FilterChip[];
  clearAll: Record<string, string | null>;
  onChange: (patch: Record<string, string | null>) => void;
}) {
  if (!chips.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-2" aria-label="Active filters">
      {chips.map((chip) => (
        <span key={chip.key} className="badge badge-neutral gap-1.5 !py-1 !pl-3 !pr-1.5">
          {chip.label}
          <button
            type="button"
            onClick={() => onChange(chip.clear)}
            aria-label={`Remove filter ${chip.label}`}
            className="flex h-4 w-4 items-center justify-center rounded-full text-muted hover:bg-sand hover:text-heading"
          >
            <svg viewBox="0 0 12 12" aria-hidden className="h-2.5 w-2.5" fill="none" stroke="currentColor" strokeWidth="1.6">
              <path d="M2.5 2.5l7 7M9.5 2.5l-7 7" strokeLinecap="round" />
            </svg>
          </button>
        </span>
      ))}
      <button type="button" onClick={() => onChange(clearAll)} className="btn btn-secondary btn-sm">
        Clear all
      </button>
    </div>
  );
}

function useDismiss(open: boolean, close: () => void, rootRef: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    const onPointer = (event: MouseEvent) => {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) close();
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onPointer);
    };
  }, [open, close, rootRef]);
}

function Chevron() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.5">
      <path d="M4 6.2 8 10l4-3.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function MultiSelect({
  label,
  options,
  selected,
  onChange,
}: {
  label: string;
  options: Option[];
  selected: string[];
  onChange: (next: string[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const id = useId();
  useDismiss(open, () => setOpen(false), rootRef);

  function toggle(value: string) {
    onChange(selected.includes(value) ? selected.filter((item) => item !== value) : [...selected, value]);
  }

  return (
    <div ref={rootRef} className="group/select relative">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((current) => !current)}
        className="field flex cursor-pointer items-center gap-2 whitespace-nowrap !pr-3.5 text-left"
      >
        <span className="flex-1">{label}</span>
        {selected.length ? <span className="badge badge-info !px-2 !py-0">{selected.length}</span> : null}
        <span className="text-muted">
          <Chevron />
        </span>
      </button>
      {open ? (
        <div
          id={id}
          role="listbox"
          aria-multiselectable="true"
          aria-label={label}
          className="menu-surface absolute left-0 top-[calc(100%+0.5rem)] z-50 max-h-72 w-64 overflow-y-auto py-1 max-sm:group-even/select:left-auto max-sm:group-even/select:right-0"
        >
          {options.length === 0 ? <p className="px-3.5 py-2 text-sm text-muted">No options.</p> : null}
          {options.map((option) => {
            const checked = selected.includes(option.id);
            return (
              <button
                key={option.id}
                type="button"
                role="option"
                aria-selected={checked}
                onClick={() => toggle(option.id)}
                className="menu-item !items-center !py-2 text-sm"
              >
                <span
                  aria-hidden
                  className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                    checked ? "border-heading bg-heading text-canvas" : "border-line"
                  }`}
                >
                  {checked ? (
                    <svg viewBox="0 0 12 12" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="1.8">
                      <path d="M2.5 6.2l2.4 2.3 4.6-5" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  ) : null}
                </span>
                <span className="min-w-0 truncate">{option.label}</span>
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

export function SingleSelect({
  label,
  allLabel,
  value,
  options,
  onChange,
}: {
  label: string;
  allLabel: string;
  value: string;
  options: Option[];
  onChange: (next: string) => void;
}) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      className="field min-w-0 sm:w-auto sm:min-w-[9rem]"
    >
      <option value="">{allLabel}</option>
      {options.map((option) => (
        <option key={option.id} value={option.id}>
          {option.label}
        </option>
      ))}
      {value && !options.some((option) => option.id === value) ? <option value={value}>{value}</option> : null}
    </select>
  );
}

/** Show or hide table columns. The choice is written to the URL and remembered in a cookie. */
export function ColumnsMenu({ level, visible }: { level: DirectoryTable; visible: string[] }) {
  const { push } = useUrlState();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const id = useId();
  useDismiss(open, () => setOpen(false), rootRef);
  const all = columnsFor(level);

  function toggle(columnId: string) {
    const next = visible.includes(columnId) ? visible.filter((item) => item !== columnId) : [...visible, columnId];
    const clean = sanitizeColumns(next, level);
    push({ cols: clean.length === all.length ? "all" : clean.join(",") }, { keepPage: true });
  }

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((current) => !current)}
        className="btn btn-secondary btn-sm whitespace-nowrap"
      >
        Columns
        <Chevron />
      </button>
      {open ? (
        <div id={id} role="menu" aria-label="Columns" className="menu-surface absolute right-0 top-[calc(100%+0.5rem)] z-50 max-h-[min(26rem,60vh)] w-60 overflow-y-auto py-1">
          {all.map((column) => {
            const checked = visible.includes(column.id);
            return (
              <button
                key={column.id}
                type="button"
                role="menuitemcheckbox"
                aria-checked={checked}
                disabled={column.locked}
                onClick={() => toggle(column.id)}
                className="menu-item !items-center !py-2 text-sm disabled:opacity-60"
              >
                <span
                  aria-hidden
                  className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                    checked ? "border-heading bg-heading text-canvas" : "border-line"
                  }`}
                >
                  {checked ? (
                    <svg viewBox="0 0 12 12" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="1.8">
                      <path d="M2.5 6.2l2.4 2.3 4.6-5" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  ) : null}
                </span>
                <span className="min-w-0">{column.label}</span>
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

/** Remembers sort, columns, and page size for this level in a cookie, so the server renders them next visit. */
export function DirectoryPrefsSync({ level }: { level: DirectoryTable }) {
  const search = useSearchParams();
  const sort = search.get("sort");
  const dir = search.get("dir");
  const size = search.get("size");
  const cols = search.get("cols");

  useEffect(() => {
    if (!sort && !dir && !size && !cols) return;
    const name = prefsCookieName(level);
    const existing = document.cookie
      .split("; ")
      .find((part) => part.startsWith(`${name}=`))
      ?.slice(name.length + 1);
    let prefs: Record<string, unknown> = {};
    try {
      prefs = existing ? (JSON.parse(decodeURIComponent(existing)) as Record<string, unknown>) : {};
    } catch {
      prefs = {};
    }
    if (sort) {
      prefs.sort = sort;
      prefs.dir = dir === "asc" || dir === "desc" ? dir : undefined;
    }
    if (size && Number.isFinite(Number(size))) prefs.size = Number(size);
    if (cols) {
      const all = columnsFor(level);
      // Missing means the default columns, so "all" is only left out when the default is every column.
      if (cols === "all" && !all.some((column) => column.optional)) delete prefs.cols;
      else prefs.cols = cols === "all" ? all.map((column) => column.id) : sanitizeColumns(cols.split(","), level);
      prefs.v = COLUMNS_VERSION;
    }
    document.cookie = `${name}=${encodeURIComponent(JSON.stringify(prefs))}; path=/; max-age=31536000; samesite=lax`;
  }, [level, sort, dir, size, cols]);

  return null;
}

export function PageSizeToggle({ value }: { value: number }) {
  const { push } = useUrlState();
  return (
    <div className="flex items-center gap-2">
      <span className="text-xs font-medium italic text-muted">Rows per page</span>
      <SlideToggle
        size="compact"
        label="Rows per page"
        value={String(value)}
        options={[
          { id: "25", label: "25" },
          { id: "50", label: "50" },
          { id: "100", label: "100" },
        ]}
        onChange={(next) => push({ size: next === "50" ? "50" : next })}
      />
    </div>
  );
}
