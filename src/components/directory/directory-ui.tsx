import Link from "next/link";
import type { ReactNode } from "react";
import { AccountStatusBadge } from "@/components/account-status-badge";
import { InfoTip } from "@/components/info-tip";
import { Panel } from "@/components/panel";
import { STATUS_BADGE_TYPE } from "@/components/directory/format";
import type { BuysThrough, DirectoryStatus, Loaded } from "@/lib/directory/types";

/** Shared Phase 1 building blocks for the directory routes. Later phases replace the pages, not the data layer. */

export function StatusBadge({ status }: { status: DirectoryStatus | null }) {
  if (!status) return <span className="text-muted">—</span>;
  return <AccountStatusBadge status={STATUS_BADGE_TYPE[status]} />;
}

export function BuysThroughText({ value }: { value: BuysThrough }) {
  if (!value.channels.length) return <span className="text-muted">—</span>;
  const parts = value.channels.map((channel) =>
    channel === "DSD" && value.dsdPartners.length ? `DSD (${value.dsdPartners.join(", ")})` : channel,
  );
  return <span>{parts.join(", ")}</span>;
}

export function Tile({
  label,
  value,
  detail,
  info,
}: {
  label: string;
  value: ReactNode;
  detail?: ReactNode;
  /** Hover explanation of how the number is counted. */
  info?: string;
}) {
  return (
    <div className="rounded-xl border border-line/80 bg-cream/30 px-3 py-2.5">
      <p className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-[0.08em] text-muted">
        {label}
        {info ? <InfoTip text={info} ariaLabel={`How ${label} is counted`} /> : null}
      </p>
      <p className="mt-1 font-display text-xl tabular-nums leading-tight text-heading">{value}</p>
      {detail ? <p className="mt-0.5 text-xs text-muted">{detail}</p> : null}
    </div>
  );
}

export function TileGrid({ children }: { children: ReactNode }) {
  return <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{children}</div>;
}

export function HubSpotButton({ url }: { url: string | null }) {
  if (!url) return null;
  return (
    <a
      href={url}
      target="_blank"
      rel="noreferrer"
      className="inline-flex items-center rounded-lg border border-line bg-paper px-3 py-1.5 text-sm font-medium text-heading hover:bg-cream/60"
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
            <Link href={item.href} className="underline hover:text-heading">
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

export function DataTable({ children }: { children: ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[720px] text-left text-sm">{children}</table>
    </div>
  );
}

export function Th({ children, right, info }: { children: ReactNode; right?: boolean; info?: string }) {
  return (
    <th
      className={`pb-2 pr-3 text-[11px] font-medium uppercase tracking-[0.08em] text-muted ${right ? "text-right" : ""}`}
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
      className="inline-flex shrink-0 items-center rounded-full bg-sand px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-heading ring-1 ring-inset ring-line"
    >
      No parent record
    </span>
  );
}

export function Td({ children, right, muted }: { children: ReactNode; right?: boolean; muted?: boolean }) {
  return (
    <td className={`border-t border-line/70 py-2 pr-3 align-top ${right ? "text-right tabular-nums" : ""} ${muted ? "text-muted" : ""}`}>
      {children}
    </td>
  );
}

export function NameLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="font-medium text-heading underline decoration-line underline-offset-2 hover:decoration-heading">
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
          <div key={index} className="h-16 animate-pulse rounded-xl bg-cream/60" />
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
