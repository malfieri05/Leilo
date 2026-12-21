"use client";

import Link from "next/link";
import { InfoTip } from "@/components/info-tip";
import { TableCsv } from "@/components/table-csv";

export function Panel({
  title,
  titleHref,
  titleAside,
  action,
  children,
  variant = "default",
  className = "",
  infoTip,
  csv,
}: {
  title: string;
  /** Page the title opens (an account, location or distributor). */
  titleHref?: string | null;
  /** Secondary label next to the title (e.g. Customer since). */
  titleAside?: React.ReactNode;
  action?: React.ReactNode;
  children: React.ReactNode;
  /** Refined cards for Sales Overview and similar dense dashboards */
  variant?: "default" | "refined";
  className?: string;
  /** Hover summary of how this card is counted. */
  infoTip?: string;
  /** Replaces the CSV button that shows while the panel holds a table. False leaves it out. */
  csv?: React.ReactNode;
}) {
  const actionLooksLikeLabel = typeof action === "string";
  const refined = variant === "refined";
  return (
    <section
      data-csv
      className={`min-w-0 ${
        refined
          ? "ark-surface ark-surface-flat p-6 sm:p-7"
          : "ark-surface p-6 sm:p-7"
      } ${className}`.trim()}
    >
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
          <h3 className="font-display text-[1.625rem] leading-[1.15] text-heading">
            {titleHref ? (
              <Link href={titleHref} className="hover:underline">
                {title}
              </Link>
            ) : (
              title
            )}
          </h3>
          {infoTip ? (
            <InfoTip text={infoTip} title="How this is counted" ariaLabel={`How ${title} is counted`} />
          ) : null}
          {titleAside}
        </div>
        <div className="flex min-w-0 max-w-full flex-wrap items-center gap-x-3 gap-y-1">
          {csv === undefined ? <TableCsv title={title} /> : csv}
          {action ? (
            actionLooksLikeLabel ? (
              <p
                className={
                  refined
                    ? "badge badge-neutral"
                    : "text-xs uppercase tracking-[0.14em] text-muted"
                }
              >
                {action}
              </p>
            ) : (
              <div className="min-w-0 max-w-full text-xs uppercase tracking-[0.14em] text-muted">
                {action}
              </div>
            )
          ) : null}
        </div>
      </div>
      {children}
    </section>
  );
}