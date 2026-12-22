import type { ReactNode } from "react";
import { PlatformTitle } from "@/components/platform-title";

/**
 * The top row of a page: title and info tip on the left, filters and other page controls on the right.
 * The dashboard layout draws a plain one, which hides itself (see .shell-head) once the page draws its own.
 * On a phone the controls sit under the title and only they stay on screen while scrolling.
 */
export function PageHead({
  title,
  children,
  below,
  own = true,
}: {
  /** Overrides the title from page-meta.ts, for one account, location or distributor. */
  title?: string;
  children?: ReactNode;
  /** A second line that opens under the row, such as the custom date form. */
  below?: ReactNode;
  own?: boolean;
}) {
  return (
    <div
      className={`page-head -mx-4 bg-canvas px-4 py-2.5 md:-mx-14 md:px-14 ${
        children ? "sticky top-[0.85rem] z-40 md:top-16" : ""
      }`}
      data-own-head={own ? "" : undefined}
    >
      <div className="flex flex-col gap-x-4 gap-y-2 md:flex-row md:flex-wrap md:items-center md:justify-between">
        <PlatformTitle title={title} />
        {children ? (
          <div className="page-controls flex min-w-0 max-w-full items-center gap-x-3 gap-y-2 overflow-x-auto overscroll-x-contain [scrollbar-width:none] md:flex-wrap md:overflow-visible [&::-webkit-scrollbar]:hidden">
            {children}
          </div>
        ) : null}
      </div>
      {below}
    </div>
  );
}

/** A dropdown in the page head, such as the DSD distributor or the rep. */
export function HeadSelect({
  label,
  value,
  onChange,
  children,
  fit = false,
}: {
  label: string;
  value: string;
  onChange: (next: string) => void;
  children: ReactNode;
  /** As wide as the choice shown, not the longest option, so more controls fit on one row. */
  fit?: boolean;
}) {
  return (
    <select
      aria-label={label}
      title={label}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      className={`field !min-h-8 w-auto max-w-[11rem] shrink-0 !py-1 text-sm${fit ? " [field-sizing:content]" : ""}`}
    >
      {children}
    </select>
  );
}
