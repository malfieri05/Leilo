import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { formatCount } from "@/components/directory/format";
import { PageSizeToggle } from "@/components/directory/directory-toolbar";
import { InfoTip } from "@/components/info-tip";
import type { DirectoryColumn } from "@/lib/directory/columns";

/** Table and tile parts shared by the Accounts / Locations and Distributors directories. */

type Href = (patch: Record<string, string | null>) => string;

export function CountTile({
  href,
  label,
  value,
  active,
}: {
  href: string;
  label: string;
  value: number;
  active: boolean;
}) {
  return (
    <Link href={href} scroll={false} aria-current={active ? "true" : undefined} className={`tile flex flex-col ${active ? "tile-active" : ""}`}>
      <span className="tile-label block">{label}</span>
      <span className="tile-value mt-auto block pt-1.5">{formatCount(value)}</span>
    </Link>
  );
}

export function SortHeader({
  column,
  label,
  tip,
  sort,
  dir,
  href,
}: {
  column: DirectoryColumn;
  label: string;
  tip: string | null;
  sort: string;
  dir: "asc" | "desc";
  href: Href;
}) {
  const content = (
    <span className={`inline-flex items-center gap-1.5 ${column.right ? "justify-end" : ""}`}>
      {label}
      {column.sort && sort === column.sort ? (
        <span aria-hidden className="text-heading">
          {dir === "asc" ? "↑" : "↓"}
        </span>
      ) : null}
      {tip ? <InfoTip text={tip} ariaLabel={`How ${label} is counted`} placement={column.right ? "below-end" : "below"} /> : null}
    </span>
  );
  const ariaSort =
    column.sort && sort === column.sort ? (dir === "asc" ? "ascending" : "descending") : column.sort ? "none" : undefined;
  if (!column.sort) {
    return (
      <th className={column.right ? "text-right" : ""} scope="col">
        {content}
      </th>
    );
  }
  const natural = column.sort === "name" ? "asc" : "desc";
  const nextDir = sort === column.sort ? (dir === "asc" ? "desc" : "asc") : natural;
  return (
    <th className={column.right ? "text-right" : ""} scope="col" aria-sort={ariaSort}>
      <Link
        href={href({ sort: column.sort, dir: nextDir })}
        scroll={false}
        className="hover:text-heading"
        title={`Sort by ${label}`}
      >
        {content}
      </Link>
    </th>
  );
}

/** "Showing X–Y of Z", rows per page, and page links. */
export function DirectoryPager({
  page,
  pageSize,
  total,
  word,
  href,
}: {
  page: number;
  pageSize: number;
  total: number;
  word: string;
  href: Href;
}) {
  const lastPage = Math.max(1, Math.ceil(total / pageSize));
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm text-muted">
      <span>
        Showing {formatCount(from)}–{formatCount(to)} of {formatCount(total)} {word}
      </span>
      <div className="flex flex-wrap items-center gap-3">
        <Suspense fallback={null}>
          <PageSizeToggle value={pageSize} />
        </Suspense>
        <nav aria-label="Pages" className="flex items-center gap-1">
          <PagerLink href={page > 1 ? href({ page: String(page - 1) }) : null}>Previous</PagerLink>
          {pageWindow(page, lastPage).map((entry, index) =>
            entry == null ? (
              <span key={`gap-${index}`} className="px-1">
                …
              </span>
            ) : (
              <PagerLink key={entry} href={entry === page ? null : href({ page: String(entry) })} current={entry === page}>
                {entry}
              </PagerLink>
            ),
          )}
          <PagerLink href={page < lastPage ? href({ page: String(page + 1) }) : null}>Next</PagerLink>
        </nav>
      </div>
    </div>
  );
}

function PagerLink({
  href,
  current,
  children,
}: {
  href: string | null;
  current?: boolean;
  children: ReactNode;
}) {
  const base = "inline-flex h-8 min-w-8 items-center justify-center rounded-full px-2.5 text-sm";
  if (current) {
    return (
      <span aria-current="page" className={`pill is-active min-w-8 cursor-default !px-2.5 !tracking-normal`}>
        {children}
      </span>
    );
  }
  if (!href) return <span aria-disabled="true" className={`${base} cursor-default`}>{children}</span>;
  return (
    <Link href={href} scroll={false} className={`${base} font-medium text-heading transition-colors hover:bg-sand`}>
      {children}
    </Link>
  );
}

/** Page numbers with the first, last, and a window around the current page. */
export function pageWindow(current: number, last: number): (number | null)[] {
  const wanted = new Set<number>([1, last, current - 1, current, current + 1]);
  const pages = [...wanted].filter((value) => value >= 1 && value <= last).sort((a, b) => a - b);
  const out: (number | null)[] = [];
  pages.forEach((value, index) => {
    if (index > 0 && value - pages[index - 1] > 1) out.push(null);
    out.push(value);
  });
  return out;
}

export function HubSpotLink({ url }: { url: string | null }) {
  if (!url) return <span className="text-muted" title="No HubSpot record">—</span>;
  return (
    <a href={url} target="_blank" rel="noreferrer" className="name-link whitespace-nowrap">
      Open in HubSpot
    </a>
  );
}
