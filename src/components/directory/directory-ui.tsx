import Link from "next/link";
import type { ReactNode } from "react";
import { AccountStatusBadge } from "@/components/account-status-badge";
import { InfoTip } from "@/components/info-tip";
import { Panel } from "@/components/panel";
import { STATUS_BADGE_TYPE } from "@/components/directory/format";
import { dsdPartnerBySlug } from "@/config/dsd-partners";
import {
  DISTRIBUTOR_STATUS_LABELS,
  type BuysThrough,
  type DirectoryStatus,
  type DistributorStatus,
  type Loaded,
} from "@/lib/directory/types";

/** Shared Phase 1 building blocks for the directory routes. Later phases replace the pages, not the data layer. */

export function StatusBadge({ status }: { status: DirectoryStatus | null }) {
  if (!status) return <span className="text-muted">—</span>;
  return <AccountStatusBadge status={STATUS_BADGE_TYPE[status]} />;
}

const DISTRIBUTOR_BADGES: Record<DistributorStatus, string> = {
  active: "badge-good",
  past: "badge-bad",
  prospect: "badge-info",
};

export function DistributorStatusBadge({ status }: { status: DistributorStatus }) {
  return <span className={`badge shrink-0 ${DISTRIBUTOR_BADGES[status]}`}>{DISTRIBUTOR_STATUS_LABELS[status]}</span>;
}

export function BuysThroughText({ value }: { value: BuysThrough }) {
  if (!value.channels.length) return <span className="text-muted">—</span>;
  const parts = value.channels.map((channel) =>
    channel === "DSD" && value.dsdPartners.length
      ? `DSD (${value.dsdPartners.map((slug) => dsdPartnerBySlug(slug)?.label ?? slug).join(", ")})`
      : channel,
  );
  return <span>{parts.join(", ")}</span>;
}

export function Tile({
  label,
  value,
  detail,
  info,
  href,
}: {
  label: string;
  value: ReactNode;
  detail?: ReactNode;
  /** Hover explanation of how the number is counted. */
  info?: string;
  /** Makes the whole tile a link. */
  href?: string | null;
}) {
  const body = (
    <>
      <p className="tile-label flex items-center gap-1.5">
        {label}
        {info ? <InfoTip text={info} ariaLabel={`How ${label} is counted`} /> : null}
      </p>
      <p className="tile-value mt-1.5">{value}</p>
      {detail ? <p className="mt-0.5 text-xs text-muted [overflow-wrap:anywhere]">{detail}</p> : null}
    </>
  );
  // The link is the tile itself, so it lines up with the others in a tile grid.
  return href ? (
    <Link href={href} className="tile">
      {body}
    </Link>
  ) : (
    <div className="tile">{body}</div>
  );
}

export function TileGrid({ children }: { children: ReactNode }) {
  return <div className="tile-grid grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-x-3 sm:grid-cols-[repeat(auto-fit,minmax(170px,1fr))]">{children}</div>;
}

export function HubSpotButton({ url }: { url: string | null }) {
  if (!url) return null;
  return (
    <a
      href={url}
      target="_blank"
      rel="noreferrer"
      className="btn btn-secondary btn-sm"
    >
      Open in HubSpot
    </a>
  );
}

export function Breadcrumb({ items }: { items: { label: string; href?: string }[] }) {
  return (
    <nav aria-label="Breadcrumb" className="mb-3 text-sm text-muted">
      {items.map((item, index) => (
        <span key={`${item.label}-${index}`}>
          {index > 0 ? <span className="px-1.5">/</span> : null}
          {item.href ? (
            <Link href={item.href} className="underline-offset-2 transition-colors hover:text-heading hover:underline">
              {item.label}
            </Link>
          ) : (
            <span className="text-heading">{item.label}</span>
          )}
        </span>
      ))}
    </nav>
  );
}

export function DataTable({
  children,
  compact,
}: {
  children: ReactNode;
  /** For two-column tables in narrow cards. */
  compact?: boolean;
}) {
  return (
    <div className="overflow-x-auto">
      <table className={`data-table w-full text-left text-sm ${compact ? "" : "min-w-[720px] [&_:is(th,td):first-child]:min-w-[11rem]"}`}>{children}</table>
    </div>
  );
}

export function Th({ children, right, info }: { children: ReactNode; right?: boolean; info?: string }) {
  return (
    <th
      className={right ? "text-right" : ""}
    >
      <span className={`inline-flex items-center gap-1.5 ${right ? "justify-end" : ""}`}>
        {children}
        {info ? (
          <InfoTip text={info} ariaLabel="How this column is counted" placement={right ? "below-end" : "below"} />
        ) : null}
      </span>
    </th>
  );
}

/** Shown on records HubSpot only knows by a chain name text. */
export function NoParentBadge() {
  return (
    <span
      title="HubSpot has a chain name for this company but no parent company record."
      className="badge badge-neutral shrink-0"
    >
      No parent record
    </span>
  );
}

export function Td({
  children,
  right,
  muted,
  nowrap,
}: {
  children: ReactNode;
  right?: boolean;
  muted?: boolean;
  /** Keeps a date on one line. */
  nowrap?: boolean;
}) {
  return (
    <td className={`${nowrap ? "whitespace-nowrap" : ""} ${right ? "text-right tabular-nums" : ""} ${muted ? "text-muted" : ""}`}>
      {children}
    </td>
  );
}

export function NameLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="name-link">
      {children}
    </Link>
  );
}

/** Loading, no-database, and error states shared by every directory route. */
export function DirectoryLoading({ title }: { title: string }) {
  return (
    <Panel title={title}>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-hidden>
        {Array.from({ length: 4 }, (_, index) => (
          <div key={index} className="h-[88px] animate-pulse rounded-[14px] bg-cream" />
        ))}
      </div>
      <p className="mt-4 text-sm text-muted">Loading.</p>
    </Panel>
  );
}

/** Returns the notice for a non-ready state, or null when the data is ready. */
export function stateNotice<T>(result: Loaded<T>, title: string): ReactNode | null {
  if (result.state === "ready") return null;
  if (result.state === "no-database") {
    return (
      <Panel title={title}>
        <p className="text-sm text-muted">The database is not connected.</p>
      </Panel>
    );
  }
  if (result.state === "error") {
    return (
      <Panel title={title}>
        <p className="text-sm text-hibiscus">{result.message}</p>
      </Panel>
    );
  }
  return (
    <Panel title={title}>
      <p className="text-sm text-muted">This record was not found. It may have been merged or removed in HubSpot.</p>
    </Panel>
  );
}

export function EmptyRows({ children }: { children: ReactNode }) {
  return <p className="py-4 text-sm text-muted">{children}</p>;
}

export function NotAvailable({ children }: { children: ReactNode }) {
  return <p className="text-sm text-muted">{children}</p>;
}
