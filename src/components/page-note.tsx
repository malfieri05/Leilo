"use client";

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

type NoteState = { note: ReactNode; set: (next: ReactNode | ((current: ReactNode) => ReactNode)) => void };

const PageNoteContext = createContext<NoteState | null>(null);

/** Holds the current page's note so the page title's info tip can show it. */
export function PageNoteProvider({ children }: { children: ReactNode }) {
  const [note, set] = useState<ReactNode>(null);
  const value = useMemo(() => ({ note, set }), [note]);
  return <PageNoteContext.Provider value={value}>{children}</PageNoteContext.Provider>;
}

export function usePageNote() {
  return useContext(PageNoteContext)?.note ?? null;
}

/**
 * Adds an explanation to the info tip next to the page title instead of a banner above the numbers.
 * Draws nothing where it is placed. One per page. Links are fine.
 */
export function PageNote({ children }: { children: ReactNode }) {
  const set = useContext(PageNoteContext)?.set;
  useEffect(() => {
    if (!set) return;
    set(() => children);
    // A later page may already have set its own note, so only clear this one.
    return () => set((current) => (current === children ? null : current));
  }, [children, set]);
  return null;
}
