"use client";

import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { listBookmarksAction } from "@/app/(dashboard)/bookmark-actions";
import { currentHref, type Bookmark, type BookmarkList } from "@/lib/bookmarks/model";
import type { Result } from "@/lib/bookmarks/store";
import { renamedRoutes } from "@/lib/nav";
import { restoreViewsFor } from "@/lib/view-restore";

type BookmarksState = {
  /** Null until the list loads (after the page has drawn, so pages never wait on it). */
  list: BookmarkList | null;
  /** May add and change team bookmarks. Read live on the server with the list. */
  admin: boolean;
  error: string | null;
  /** Takes the list a Server Action sent back. Returns the message when the change failed. */
  apply: (result: Result) => string | null;
  open: (bookmark: Bookmark) => void;
};

const Context = createContext<BookmarksState | null>(null);

export function BookmarksProvider({ signedIn, children }: { signedIn: boolean; children: ReactNode }) {
  const router = useRouter();
  const [list, setList] = useState<BookmarkList | null>(null);
  const [admin, setAdmin] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!signedIn) return;
    let live = true;
    listBookmarksAction()
      .then((result) => {
        if (!live) return;
        if (result.ok) {
          setList(result.list);
          setAdmin(result.admin);
          setError(null);
        } else setError(result.message);
      })
      .catch(() => live && setError("Bookmarks could not be loaded."));
    return () => {
      live = false;
    };
  }, [signedIn]);

  const apply = useCallback((result: Result) => {
    if (result.list) setList(result.list);
    return result.ok ? null : result.message;
  }, []);

  const open = useCallback(
    (bookmark: Bookmark) => {
      // Renamed pages: go straight to the new address so the saved drawer opens there.
      const href = currentHref(bookmark.href, renamedRoutes);
      restoreViewsFor(bookmark.views);
      router.push(href);
    },
    [router],
  );

  const value = useMemo(() => ({ list, admin, error, apply, open }), [list, admin, error, apply, open]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useBookmarks(): BookmarksState | null {
  return useContext(Context);
}
