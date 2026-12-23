"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

/**
 * Table body rows for long tables: shows the first `step` rows and adds `step` more each time the end of the table
 * scrolls into view. Every row is still sent to the page, so the table's own count, search, sort and CSV export
 * keep covering all of them; only drawing them is spread out.
 */
export function ScrollRows({ rows, step = 100, columns }: { rows: ReactNode[]; step?: number; columns: number }) {
  const [count, setCount] = useState(step);
  const sentinel = useRef<HTMLTableRowElement>(null);
  const more = count < rows.length;

  useEffect(() => {
    const target = sentinel.current;
    if (!more || !target) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setCount((current) => current + step);
      },
      { rootMargin: "600px 0px" },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [more, step]);

  return (
    <>
      {rows.slice(0, count)}
      {more ? (
        <tr ref={sentinel} aria-hidden>
          <td colSpan={columns} className="h-px p-0" />
        </tr>
      ) : null}
    </>
  );
}
