"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useState, type DragEvent, type MouseEvent } from "react";
import { deleteBookmarkAction, renameBookmarkAction, reorderBookmarksAction } from "@/app/(dashboard)/bookmark-actions";
import { StarIcon } from "@/components/bookmarks/bookmark-star";
import { useBookmarks } from "@/components/bookmarks/bookmarks-context";
import { NAME_MAX, bookmarkFor, moveItem, type Bookmark } from "@/lib/bookmarks/model";

function Chevron({ open }: { open: boolean }) {
  return (
    <svg
      viewBox="0 0 20 20"
      aria-hidden="true"
      className={`h-[18px] w-[18px] shrink-0 transition-transform duration-200 ease-out ${open ? "rotate-180" : ""}`}
    >
      <path d="M5 8l5 5 5-5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/**
 * "Bookmarks" at the top of the sidebar: the person's saved views, then the team's. Edit renames, reorders (drag, or
 * the arrows) and deletes; team bookmarks only for admins.
 */
type NavProps = {
  collapsed: boolean;
  open: boolean;
  onToggle: () => void;
  /** The collapsed rail shows one star; it opens the sidebar on the bookmarks. */
  onExpand: () => void;
  onNavigate: () => void;
};

export function BookmarksNav(props: NavProps) {
  return (
    <Suspense fallback={null}>
      <BookmarksNavLive {...props} />
    </Suspense>
  );
}

function BookmarksNavLive({ collapsed, open, onToggle, onExpand, onNavigate }: NavProps) {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const currentHref = `${pathname}${search ? `?${search}` : ""}`;
  const state = useBookmarks();
  const [editing, setEditing] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  if (!state) return null;

  if (collapsed) {
    return (
      <button type="button" className="nav-item nav-item-icon" title="Bookmarks" aria-label="Bookmarks" onClick={onExpand}>
        <StarIcon filled={false} />
      </button>
    );
  }

  const list = state.list;
  const activeId = list ? (bookmarkFor(list, currentHref)?.id ?? null) : null;
  const count = list ? list.mine.length + list.team.length : 0;
  const canEdit = Boolean(list && (list.mine.length || (state.admin && list.team.length)));
  return (
    <div>
      <button
        type="button"
        className="nav-item nav-group-label"
        aria-expanded={open}
        aria-controls="bookmarks-nav"
        onClick={onToggle}
      >
        <span className="flex min-w-0 items-center gap-2.5">
          <StarIcon filled={false} className="h-[18px] w-[18px] shrink-0" />
          <span className="min-w-0 leading-snug">Bookmarks</span>
        </span>
        <Chevron open={open} />
      </button>
      <div id="bookmarks-nav" className={`grid transition-[grid-template-rows] duration-200 ease-out ${open ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}>
        <div className="overflow-hidden" inert={!open}>
          <div className="nav-guide mt-1 flex flex-col gap-1">
            {!list ? (
              <p className="px-3 py-1.5 text-xs text-on-chrome/60">{state.error ?? "Loading…"}</p>
            ) : count === 0 ? (
              <p className="px-3 py-1.5 text-xs leading-relaxed text-on-chrome/60">Star a page next to its title to save the view here.</p>
            ) : (
              <>
                <Group
                  items={list.mine}
                  team={false}
                  editing={editing}
                  canEdit
                  activeId={activeId}
                  onNavigate={onNavigate}
                  onMessage={setMessage}
                />
                {list.team.length ? (
                  <>
                    <p className="px-3 pt-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-on-chrome/55">Team bookmarks</p>
                    <Group
                      items={list.team}
                      team
                      editing={editing}
                      canEdit={state.admin}
                      activeId={activeId}
                      onNavigate={onNavigate}
                      onMessage={setMessage}
                    />
                  </>
                ) : null}
              </>
            )}
            {message ? (
              <p role="alert" className="px-3 text-xs text-negative">
                {message}
              </p>
            ) : null}
            {canEdit ? (
              <button
                type="button"
                className="self-start px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-on-chrome/60 underline-offset-2 hover:text-on-chrome hover:underline"
                aria-pressed={editing}
                onClick={() => {
                  setEditing((current) => !current);
                  setMessage(null);
                }}
              >
                {editing ? "Done" : "Edit"}
              </button>
            ) : null}
          </div>
        </div>
      </div>
    </div>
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
              className={`nav-item ${bookmark.id === activeId ? "nav-item-active" : ""}`}
              aria-current={bookmark.id === activeId ? "page" : undefined}
              title={bookmark.name}
            >
              <span className="min-w-0 truncate leading-snug">{bookmark.name}</span>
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
          className={`flex flex-col gap-0.5 rounded-[10px] px-1 py-1 ${dragging === index ? "opacity-50" : ""}`}
        >
          <span className="flex items-center gap-1">
            <span aria-hidden className="cursor-grab px-1 text-on-chrome/50" title="Drag to reorder">
              ⋮⋮
          </span>
          <input
            aria-label={`Name of bookmark ${bookmark.name}`}
            defaultValue={bookmark.name}
            maxLength={NAME_MAX}
            className="min-w-0 flex-1 rounded-md border border-on-chrome/20 bg-transparent px-2 py-1 text-xs text-on-chrome focus:border-sky focus:outline-none"
            onKeyDown={(event) => {
              if (event.key === "Enter") event.currentTarget.blur();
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
          </span>
          <span className="flex items-center justify-end gap-0.5">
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
