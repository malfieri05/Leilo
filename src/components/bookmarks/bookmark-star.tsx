"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useId, useRef, useState, type FormEvent } from "react";
import { addBookmarkAction, deleteBookmarkAction, renameBookmarkAction } from "@/app/(dashboard)/bookmark-actions";
import { useBookmarks } from "@/components/bookmarks/bookmarks-context";
import { SlideToggle } from "@/components/slide-toggle";
import { NAME_MAX, bookmarkFor, suggestedName } from "@/lib/bookmarks/model";
import { currentViews } from "@/lib/view-restore";

const RANGE_LABELS: Record<string, string> = { mtd: "MTD", qtd: "QTD", ytd: "YTD", all: "All time", custom: "Custom dates" };
const REGION_LABELS: Record<string, string> = { california: "California", southeast: "Southeast" };

function periodLabel(params: URLSearchParams) {
  const range = params.get("range");
  if (!range) return null;
  if (/^q[1-4]$/.test(range)) return `${range.toUpperCase()}${params.get("year") ? ` ${params.get("year")}` : ""}`;
  if (range === "custom" && params.get("from") && params.get("to")) return `${params.get("from")} to ${params.get("to")}`;
  return RANGE_LABELS[range] ?? null;
}

export function StarIcon({ filled, className = "h-[18px] w-[18px]" }: { filled: boolean; className?: string }) {
  return (
    <svg viewBox="0 0 20 20" aria-hidden className={className}>
      <path
        d="M10 2.9l2.15 4.4 4.85.7-3.5 3.42.83 4.83L10 13.98l-4.33 2.27.83-4.83L3 8l4.85-.7L10 2.9z"
        fill={filled ? "currentColor" : "none"}
        stroke="currentColor"
        strokeWidth="1.45"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * The star beside a page title: saves this exact view (page, filters, period, region) by name. `inDrawer` is the
 * star in a drawer's header, which saves the view with that drawer open.
 */
export function BookmarkStar({ title, inDrawer = false }: { title: string; inDrawer?: boolean }) {
  return (
    <Suspense fallback={<span className="h-8 w-8 shrink-0" aria-hidden />}>
      <StarButton title={title} inDrawer={inDrawer} />
    </Suspense>
  );
}

function StarButton({ title, inDrawer }: { title: string; inDrawer: boolean }) {
  const state = useBookmarks();
  const pathname = usePathname();
  const params = useSearchParams();
  const search = params.toString();
  const href = `${pathname}${search ? `?${search}` : ""}`;
  const [open, setOpen] = useState(false);
  // The drawer saves its state in an effect that runs after this one, so read it a moment later.
  const [views, setViews] = useState<Record<string, unknown> | undefined>(inDrawer ? {} : undefined);
  useEffect(() => {
    if (!inDrawer) return;
    const timer = window.setTimeout(() => setViews(currentViews()), 0);
    return () => window.clearTimeout(timer);
  }, [inDrawer, href]);
  const rootRef = useRef<HTMLDivElement>(null);
  const panelId = useId();

  const close = useCallback(() => setOpen(false), []);
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    const onPointer = (event: MouseEvent) => {
      if (!(event.target instanceof Node) || !rootRef.current?.contains(event.target)) close();
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onPointer);
    };
  }, [open, close]);

  // Signed out, or the list could not load: no star.
  if (!state || (!state.list && state.error)) return null;
  const saved = state.list ? bookmarkFor(state.list, href, views) : null;
  const label = saved ? `Bookmarked as ${saved.name}` : "Bookmark this view";
  return (
    <div ref={rootRef} className="relative shrink-0">
      <button
        type="button"
        aria-label={label}
        title={label}
        aria-expanded={open}
        aria-controls={panelId}
        aria-pressed={Boolean(saved)}
        disabled={!state.list}
        onClick={() => setOpen((current) => !current)}
        className={`flex h-8 w-8 items-center justify-center rounded-[10px] transition-colors hover:bg-heading/[0.06] focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky disabled:opacity-40 ${
          saved ? "text-gold" : "text-muted hover:text-heading"
        }`}
      >
        <StarIcon filled={Boolean(saved)} />
      </button>
      {open && state.list ? (
        <BookmarkPanel
          id={panelId}
          key={saved?.id ?? href}
          href={href}
          defaultName={saved?.name ?? suggestedName(title, search, { period: periodLabel(params), region: REGION_LABELS[params.get("region") ?? ""] })}
          saved={saved}
          views={inDrawer ? (views ?? {}) : null}
          onDone={close}
        />
      ) : null}
    </div>
  );
}

function BookmarkPanel({
  id,
  href,
  defaultName,
  saved,
  views,
  onDone,
}: {
  id: string;
  href: string;
  defaultName: string;
  saved: ReturnType<typeof bookmarkFor>;
  /** The open drawer's state for a star in a drawer; null for the page star, which saves the page without one. */
  views: Record<string, unknown> | null;
  onDone: () => void;
}) {
  const state = useBookmarks()!;
  const [name, setName] = useState(defaultName);
  const [team, setTeam] = useState<"mine" | "team">("mine");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const canEdit = !saved || !saved.team || state.admin;

  const run = async (work: () => Promise<Parameters<typeof state.apply>[0]>) => {
    setBusy(true);
    setMessage(null);
    try {
      const failed = state.apply(await work());
      if (failed) setMessage(failed);
      else onDone();
    } catch {
      setMessage("Bookmarks could not be saved. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (saved) void run(() => renameBookmarkAction({ id: saved.id, name, team: saved.team }));
    else void run(() => addBookmarkAction({ name, href, team: team === "team", views: views ?? {} }));
  };

  return (
    <form
      id={id}
      onSubmit={submit}
      className={`menu-surface absolute ${views ? "right-0" : "left-0"} top-[calc(100%+0.5rem)] z-50 flex w-[min(100vw-2rem,20rem)] flex-col gap-3 p-4`}
    >
      <p className="text-sm font-medium text-heading">
        {saved ? (saved.team ? "Team bookmark" : "Bookmarked") : "Bookmark this view"}
      </p>
      <label className="flex flex-col gap-1.5 text-xs text-muted">
        Name
        <input
          className="field text-sm"
          value={name}
          maxLength={NAME_MAX}
          onChange={(event) => setName(event.target.value)}
          disabled={!canEdit || busy}
          autoComplete="off"
          data-1p-ignore
          data-lpignore="true"
          autoFocus
        />
      </label>
      {!saved && state.admin ? (
        <SlideToggle
          size="compact"
          label="Who sees it"
          value={team}
          options={[
            { id: "mine", label: "Just me" },
            { id: "team", label: "Team" },
          ]}
          onChange={setTeam}
        />
      ) : null}
      <p className="text-xs text-muted">
        {saved
          ? saved.team && !state.admin
            ? "Pinned by an admin for everyone."
            : "Opens this page with the same filters, period and region."
          : views
            ? "Saves the page with its filters, period, region and this drawer open."
            : "Saves the page with its filters, period and region."}
      </p>
      {message ? (
        <p role="alert" className="text-xs text-negative">
          {message}
        </p>
      ) : null}
      <div className="flex items-center justify-between gap-2">
        {saved && canEdit ? (
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={busy}
            onClick={() => void run(() => deleteBookmarkAction({ id: saved.id, team: saved.team }))}
          >
            Remove
          </button>
        ) : (
          <span />
        )}
        <span className="flex gap-2">
          <button type="button" className="btn btn-secondary btn-sm" onClick={onDone} disabled={busy}>
            {canEdit ? "Cancel" : "Close"}
          </button>
          {canEdit ? (
            <button type="submit" className="btn btn-primary btn-sm" disabled={busy || !name.trim()}>
              {saved ? "Rename" : "Save"}
            </button>
          ) : null}
        </span>
      </div>
    </form>
  );
}
