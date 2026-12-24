"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState, type DragEvent, type MouseEvent, type RefObject } from "react";
import { deleteBookmarkAction, renameBookmarkAction, reorderBookmarksAction } from "@/app/(dashboard)/bookmark-actions";
import { StarIcon } from "@/components/bookmarks/bookmark-star";
import { useBookmarks } from "@/components/bookmarks/bookmarks-context";
import { NAME_MAX, bookmarkFor, moveItem, type Bookmark } from "@/lib/bookmarks/model";

const PANEL_ID = "bookmarks-flyout";

/** "Bookmarks ›" at the top of the sidebar, or a star on the collapsed rail. Opens the flyout beside the sidebar. */
export function BookmarksButton({
  collapsed,
  open,
  onToggle,
  buttonRef,
}: {
  collapsed: boolean;
  open: boolean;
  onToggle: () => void;
  buttonRef: RefObject<HTMLButtonElement | null>;
}) {
  const shared = { ref: buttonRef, type: "button" as const, "aria-expanded": open, "aria-controls": PANEL_ID, onClick: onToggle };
  if (collapsed) {
    return (
      <button {...shared} className="nav-item nav-item-icon" data-open={open} title="Bookmarks" aria-label="Bookmarks">
        <StarIcon filled={false} className="nav-icon" />
      </button>
    );
  }
  return (
    <button {...shared} className="nav-item nav-group-label" data-open={open}>
      <span className="flex min-w-0 items-center gap-2">
        <StarIcon filled={false} className="nav-icon" />
        <span className="min-w-0 leading-snug">Bookmarks</span>
      </span>
      <svg viewBox="0 0 20 20" aria-hidden="true" className="nav-icon">
        <path d="M8 5l5 5-5 5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </button>
  );
}

type FlyoutProps = {
  onClose: () => void;
  /** After a bookmark opens. Also closes the phone menu. */
  onNavigate: () => void;
  /** The button that opened it: a click there toggles, and Esc puts focus back on it. */
  trigger: RefObject<HTMLButtonElement | null>;
};

/** The person's bookmarks, then the team's, in a panel right of the sidebar. The whole screen on a phone. */
export function BookmarksFlyout(props: FlyoutProps) {
  return (
    <Suspense fallback={null}>
      <BookmarksFlyoutLive {...props} />
    </Suspense>
  );
}

function BookmarksFlyoutLive({ onClose, onNavigate, trigger }: FlyoutProps) {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const currentHref = `${pathname}${search ? `?${search}` : ""}`;
  const state = useBookmarks();
  const panel = useRef<HTMLDivElement>(null);
  const [managing, setManaging] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    panel.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      // Esc in a name box only undoes the typing.
      if (event.key !== "Escape" || event.defaultPrevented) return;
      onClose();
      trigger.current?.focus();
    };
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Node;
      if (panel.current?.contains(target) || trigger.current?.contains(target)) return;
      // Leaving a name box saves it, so leave it before the panel goes away.
      const active = document.activeElement;
      if (active instanceof HTMLElement && panel.current?.contains(active)) active.blur();
      onClose();
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [onClose, trigger]);

  // Back, forward or a link opened from the keyboard.
  const openedOn = useRef(pathname);
  useEffect(() => {
    if (pathname !== openedOn.current) onClose();
  }, [pathname, onClose]);

  // It covers the whole screen on a phone.
  const [modal] = useState(() => window.matchMedia("(max-width: 767px)").matches);

  if (!state) return null;
  const { list } = state;
  const activeId = list ? (bookmarkFor(list, currentHref)?.id ?? null) : null;
  const canManage = Boolean(list && (list.mine.length || (state.admin && list.team.length)));
  const shared = { editing: managing, activeId, onNavigate, onMessage: setMessage };
  return (
    <div
      ref={panel}
      id={PANEL_ID}
      role="dialog"
      aria-label="Bookmarks"
      aria-modal={modal || undefined}
      tabIndex={-1}
      onBlur={(event) => {
        // Tabbing out closes it, so focus never sits behind the panel.
        const next = event.relatedTarget;
        if (next && !event.currentTarget.contains(next) && !trigger.current?.contains(next)) onClose();
      }}
      className="nav-flyout fixed inset-y-0 left-0 z-[65] flex w-full flex-col outline-none md:left-[var(--sidebar-width)] md:z-[58] md:w-80"
    >
      <div className="flex items-center justify-between gap-3 px-5 pb-3 pt-5">
        <h2 className="text-lg font-semibold text-on-chrome">Bookmarks</h2>
        <button
          type="button"
          aria-label="Close bookmarks"
          className="nav-toggle flex h-9 w-9 items-center justify-center rounded-[10px]"
          onClick={() => {
            onClose();
            trigger.current?.focus();
          }}
        >
          <svg viewBox="0 0 20 20" aria-hidden="true" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
            <path d="M5 5l10 10M15 5L5 15" />
          </svg>
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-4">
        {!list ? (
          <p className="px-2 py-1.5 text-sm text-on-chrome/70">{state.error ?? "Loading…"}</p>
        ) : (
          <>
            <FlyoutHeading>My bookmarks</FlyoutHeading>
            {list.mine.length ? (
              <Group items={list.mine} team={false} canEdit {...shared} />
            ) : (
              <p className="px-2 py-1.5 text-sm leading-relaxed text-on-chrome/70">Star a page next to its title to save the view here.</p>
            )}
            <FlyoutHeading>Team bookmarks</FlyoutHeading>
            {list.team.length ? (
              <Group items={list.team} team canEdit={state.admin} {...shared} />
            ) : (
              <p className="px-2 py-1.5 text-sm text-on-chrome/70">None yet. Admins can add them from the star.</p>
            )}
          </>
        )}
        {message ? (
          <p role="alert" className="px-2 pt-2 text-sm text-[#f2a3a3]">
            {message}
          </p>
        ) : null}
      </div>
      {canManage ? (
        <div className="border-t border-on-chrome/15 px-5 py-3">
          <button
            type="button"
            className="text-sm font-semibold text-[#7fd1f3] underline-offset-2 hover:underline"
            aria-pressed={managing}
            onClick={() => {
              setManaging((current) => !current);
              setMessage(null);
            }}
          >
            {managing ? "Done" : "Manage"}
          </button>
        </div>
      ) : null}
    </div>
  );
}

function FlyoutHeading({ children }: { children: string }) {
  return (
    <p role="heading" aria-level={3} className="px-2 pb-1.5 pt-4 text-[11px] font-semibold uppercase tracking-[0.14em] text-on-chrome/65">
      {children}
    </p>
  );
}

function Group({
  items,
  team,
  editing,
  canEdit,
  activeId,
  onNavigate,
  onMessage,
}: {
  items: Bookmark[];
  team: boolean;
  editing: boolean;
  canEdit: boolean;
  activeId: string | null;
  onNavigate: () => void;
  onMessage: (message: string | null) => void;
}) {
  const state = useBookmarks()!;
  // Shown at once while a drag or arrow is saved; the server's order replaces it.
  const [order, setOrder] = useState<Bookmark[] | null>(null);
  const [dragging, setDragging] = useState<number | null>(null);
  const rows = order ?? items;

  const save = async (work: () => ReturnType<typeof reorderBookmarksAction>) => {
    try {
      onMessage(state.apply(await work()));
    } catch {
      onMessage("Bookmarks could not be saved. Try again.");
    }
  };

  const move = (from: number, to: number) => {
    const next = moveItem(rows, from, to);
    setOrder(next);
    void save(() => reorderBookmarksAction({ ids: next.map((item) => item.id), team })).finally(() => setOrder(null));
  };

  const openLink = (event: MouseEvent<HTMLAnchorElement>, bookmark: Bookmark) => {
    // New tab or window: the plain link, without the saved drawer.
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    event.preventDefault();
    onNavigate();
    state.open(bookmark);
  };

  if (!editing || !canEdit) {
    return (
      <ul className="flex flex-col gap-1">
        {rows.map((bookmark) => (
          <li key={bookmark.id}>
            <a
              href={bookmark.href}
              onClick={(event) => openLink(event, bookmark)}
              className={`nav-flyout-link ${bookmark.id === activeId ? "nav-item-active" : ""}`}
              aria-current={bookmark.id === activeId ? "page" : undefined}
              title={bookmark.name}
            >
              <span className="min-w-0 truncate">{bookmark.name}</span>
            </a>
          </li>
        ))}
      </ul>
    );
  }

  const onDrop = (event: DragEvent, to: number) => {
    event.preventDefault();
    if (dragging != null && dragging !== to) move(dragging, to);
    setDragging(null);
  };

  return (
    <ul className="flex flex-col gap-1" aria-label={team ? "Edit team bookmarks" : "Edit your bookmarks"}>
      {rows.map((bookmark, index) => (
        <li
          key={bookmark.id}
          draggable
          onDragStart={() => setDragging(index)}
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => onDrop(event, index)}
          onDragEnd={() => setDragging(null)}
          className={`flex items-center gap-1 rounded-[10px] px-1 py-0.5 ${dragging === index ? "opacity-50" : ""}`}
        >
          <span aria-hidden className="cursor-grab px-1 text-on-chrome/50" title="Drag to reorder">
            ⋮⋮
          </span>
          <input
            aria-label={`Name of bookmark ${bookmark.name}`}
            defaultValue={bookmark.name}
            maxLength={NAME_MAX}
            className="min-w-0 flex-1 rounded-md border border-on-chrome/20 bg-transparent px-2 py-1.5 text-[13px] text-on-chrome focus:border-sky focus:outline-none"
            onKeyDown={(event) => {
              if (event.key === "Enter") event.currentTarget.blur();
              if (event.key === "Escape") {
                event.preventDefault();
                event.currentTarget.value = bookmark.name;
                event.currentTarget.blur();
              }
            }}
            onBlur={(event) => {
              const name = event.currentTarget.value.trim();
              if (!name || name === bookmark.name) {
                event.currentTarget.value = bookmark.name;
                return;
              }
              void save(() => renameBookmarkAction({ id: bookmark.id, name, team }));
            }}
          />
          <span className="flex shrink-0 items-center">
            <IconButton label={`Move ${bookmark.name} up`} disabled={index === 0} onClick={() => move(index, index - 1)}>
              ↑
            </IconButton>
            <IconButton label={`Move ${bookmark.name} down`} disabled={index === rows.length - 1} onClick={() => move(index, index + 1)}>
              ↓
            </IconButton>
            <IconButton label={`Delete ${bookmark.name}`} onClick={() => void save(() => deleteBookmarkAction({ id: bookmark.id, team }))}>
              ✕
            </IconButton>
          </span>
        </li>
      ))}
    </ul>
  );
}

function IconButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-xs text-on-chrome/70 hover:bg-on-chrome/10 hover:text-on-chrome disabled:opacity-30"
    >
      {children}
    </button>
  );
}
