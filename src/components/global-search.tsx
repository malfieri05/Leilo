"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { globalSearchAction, warmGlobalSearchAction } from "@/app/(dashboard)/search-action";
import {
  SEARCH_LEVEL_LABELS,
  SEARCH_MIN_LENGTH,
  type SearchGroup,
  type SearchHit,
  type SearchResult,
} from "@/lib/search/model";

/** Waits this long after the last key before searching. */
const DEBOUNCE_MS = 120;

type Option =
  | { type: "hit"; key: string; hit: SearchHit; href: string }
  | { type: "more"; key: string; group: SearchGroup; href: string };

/** Header search box and the Ctrl+K / Cmd+K dialog: accounts, locations, distributors and Master SKUs. */
export function GlobalSearch() {
  const [open, setOpen] = useState(false);
  const shortcut = useSyncExternalStore(noSubscribe, platformShortcut, () => "Ctrl K");

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    // Build the day's index in the background so the first search is quick.
    const idle = window.setTimeout(() => void warmGlobalSearchAction().catch(() => undefined), 1500);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.clearTimeout(idle);
    };
  }, []);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex h-9 w-9 shrink-0 items-center justify-center gap-2 rounded-full border border-line bg-paper text-left text-sm text-muted transition-colors hover:border-heading/30 hover:text-heading sm:w-full sm:min-w-0 sm:max-w-md sm:shrink sm:justify-start sm:px-3.5"
        aria-label="Search accounts, locations, distributors, SKUs"
        aria-haspopup="dialog"
        aria-keyshortcuts="Control+K Meta+K"
      >
        <SearchIcon />
        <span className="hidden min-w-0 flex-1 truncate sm:block">Search accounts, locations, distributors, SKUs</span>
        <kbd className="hidden shrink-0 rounded-md border border-line px-1.5 py-0.5 font-sans text-[11px] font-semibold text-muted sm:inline">
          {shortcut}
        </kbd>
      </button>
      {open ? <SearchDialog onClose={() => setOpen(false)} /> : null}
    </>
  );
}

const noSubscribe = () => () => undefined;

function platformShortcut() {
  return /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘K" : "Ctrl K";
}

function SearchDialog({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const titleId = useId();
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [result, setResult] = useState<SearchResult | null>(null);
  const [active, setActive] = useState(0);
  const [, startTransition] = useTransition();
  const latest = useRef("");

  useEffect(() => {
    inputRef.current?.focus();
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  useEffect(() => {
    const text = query.trim();
    latest.current = text;
    if (text.length < SEARCH_MIN_LENGTH) return;
    const timer = window.setTimeout(() => {
      startTransition(async () => {
        const next = await globalSearchAction(text).catch(
          (): SearchResult => ({ ok: false, query: text, message: "Search could not run. Try again." }),
        );
        // Ignore answers to an older query.
        if (latest.current === next.query) {
          setResult(next);
          setActive(0);
        }
      });
    }, DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [query]);

  const text = query.trim();
  // Only results for what is typed now; an answer to an older query is not shown.
  const current = text.length >= SEARCH_MIN_LENGTH && result?.query === text ? result : null;
  const groups = useMemo(() => (current?.ok ? current.groups : []), [current]);
  const options = useMemo(() => {
    const list: Option[] = [];
    for (const group of groups) {
      for (const hit of group.hits) list.push({ type: "hit", key: `${hit.kind}:${hit.id}`, hit, href: hit.href });
      if (group.total > group.hits.length) {
        list.push({ type: "more", key: `more:${group.kind}`, group, href: group.moreHref });
      }
    }
    return list;
  }, [groups]);

  const go = useCallback(
    (option: Option | undefined) => {
      if (!option) return;
      onClose();
      router.push(option.href);
    },
    [onClose, router],
  );

  useEffect(() => {
    const element = listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`);
    element?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === "Escape") {
      event.preventDefault();
      onClose();
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      if (options.length) setActive((index) => (index + 1) % options.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      if (options.length) setActive((index) => (index - 1 + options.length) % options.length);
    } else if (event.key === "Home" && options.length) {
      event.preventDefault();
      setActive(0);
    } else if (event.key === "End" && options.length) {
      event.preventDefault();
      setActive(options.length - 1);
    } else if (event.key === "Enter") {
      event.preventDefault();
      go(options[active]);
    }
  };

  const status =
    text.length < SEARCH_MIN_LENGTH
      ? `Type at least ${SEARCH_MIN_LENGTH} letters.`
      : !current
        ? "Searching…"
        : !current.ok
          ? current.message
          : groups.length === 0
            ? `Nothing matches “${current.query}”.`
            : null;

  let index = -1;
  return createPortal(
    <div className="fixed inset-0 z-[90] flex items-start justify-center p-4 pt-[10vh] sm:p-6 sm:pt-[12vh]" onKeyDown={onKeyDown}>
      <button type="button" className="absolute inset-0 bg-slate-deep/40" aria-label="Close search" onClick={onClose} tabIndex={-1} />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative z-[91] flex max-h-[min(40rem,80vh)] w-full max-w-3xl flex-col menu-surface overflow-hidden !rounded-[20px]"
      >
        <h2 id={titleId} className="sr-only">
          Search
        </h2>
        <div className="flex items-center gap-3 border-b border-line px-5 py-3.5">
          <SearchIcon />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search accounts, locations, distributors, SKUs"
            className="min-w-0 flex-1 bg-transparent text-base text-heading outline-none placeholder:text-muted focus-visible:!shadow-none"
            role="combobox"
            aria-expanded={options.length > 0}
            aria-controls={listId}
            aria-activedescendant={options[active] ? `${listId}-${active}` : undefined}
            aria-autocomplete="list"
            autoComplete="off"
            spellCheck={false}
          />
          <kbd className="shrink-0 rounded-md border border-line px-1.5 py-0.5 font-sans text-[11px] font-semibold text-muted">Esc</kbd>
        </div>

        <div ref={listRef} id={listId} role="listbox" aria-label="Search results" className="min-h-0 flex-1 overflow-y-auto py-2">
          {status ? <p className="px-5 py-6 text-sm text-muted">{status}</p> : null}
          {!status
            ? groups.map((group) => (
                <div key={group.kind} role="group" aria-label={group.label} className="pb-2">
                  <p className="px-5 pb-1 pt-2 text-[11px] uppercase text-muted">
                    {group.label} · {group.total.toLocaleString()}
                  </p>
                  {group.hits.map((hit) => {
                    index += 1;
                    const at = index;
                    return (
                      <ResultRow
                        key={`${hit.kind}:${hit.id}`}
                        id={`${listId}-${at}`}
                        index={at}
                        active={active === at}
                        hit={hit}
                        onHover={() => setActive(at)}
                        onPick={() => go(options[at])}
                      />
                    );
                  })}
                  {group.total > group.hits.length
                    ? (() => {
                        index += 1;
                        const at = index;
                        return (
                          <div
                            id={`${listId}-${at}`}
                            data-index={at}
                            role="option"
                            aria-selected={active === at}
                            onMouseMove={() => setActive(at)}
                            onClick={() => go(options[at])}
                            className={`mx-2 cursor-pointer rounded-[14px] px-3 py-2 text-sm font-semibold ${
                              active === at ? "bg-cream text-heading ring-1 ring-inset ring-line" : "text-muted"
                            }`}
                          >
                            See all {group.total.toLocaleString()} {group.label.toLowerCase()} →
                          </div>
                        );
                      })()
                    : null}
                </div>
              ))
            : null}
        </div>

        <p className="border-t border-line px-5 py-2.5 text-xs text-muted">
          <span className="max-sm:hidden">↑ ↓ to move · Enter to open · Esc to close. </span>Status and PODs are nationwide, year to date; PODs are the last 90 days.
        </p>
      </div>
    </div>,
    document.body,
  );
}

function ResultRow({
  id,
  index,
  active,
  hit,
  onHover,
  onPick,
}: {
  id: string;
  index: number;
  active: boolean;
  hit: SearchHit;
  onHover: () => void;
  onPick: () => void;
}) {
  return (
    <div
      id={id}
      data-index={index}
      role="option"
      aria-selected={active}
      onMouseMove={onHover}
      onClick={onPick}
      className={`mx-2 flex cursor-pointer items-start gap-3 rounded-[14px] px-3 py-2.5 ${active ? "bg-cream ring-1 ring-inset ring-line" : ""}`}
    >
      <span className="badge badge-neutral mt-0.5 w-[5.75rem] shrink-0 justify-center max-sm:hidden">
        {SEARCH_LEVEL_LABELS[hit.kind]}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold text-heading">{hit.title}</span>
        {hit.detail.length ? <span className="block truncate text-xs text-muted">{hit.detail.join(" · ")}</span> : null}
        {hit.pods.length ? (
          <span className="mt-0.5 block text-xs font-medium text-ink">{hit.pods.join(" · ")}</span>
        ) : null}
      </span>
    </div>
  );
}

function SearchIcon() {
  return (
    <svg viewBox="0 0 20 20" className="h-4 w-4 shrink-0 text-muted" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
      <circle cx="8.75" cy="8.75" r="5.25" />
      <path d="m12.75 12.75 3.75 3.75" />
    </svg>
  );
}
