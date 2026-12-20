"use client";

import { InfoTip } from "@/components/info-tip";

export function Panel({
  title,
  titleAside,
  action,
  children,
  variant = "default",
  className = "",
  infoTip,
}: {
  title: string;
  /** Secondary label next to the title (e.g. Customer since). */
  titleAside?: React.ReactNode;
  action?: React.ReactNode;
  children: React.ReactNode;
  /** Refined cards for Sales Overview and similar dense dashboards */
  variant?: "default" | "refined";
  className?: string;
  /** Hover summary of how this card is counted. */
  infoTip?: string;
}) {
  const actionLooksLikeLabel = typeof action === "string";
  const refined = variant === "refined";
  return (
    <section
      className={`${
        refined
          ? "ark-surface ark-surface-flat rounded-2xl p-5 sm:p-6"
          : "ark-surface p-5"
      } ${className}`.trim()}
    >
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
          <h3 className={`font-display text-heading ${refined ? "text-lg sm:text-xl" : "text-xl"}`}>{title}</h3>
          {infoTip ? (
            <InfoTip text={infoTip} title="How this is counted" ariaLabel={`How ${title} is counted`} />
          ) : null}
          {titleAside}
        </div>
        {action ? (
          actionLooksLikeLabel ? (
            <p
              className={
                refined
                  ? "rounded-full bg-cream/70 px-2.5 py-0.5 text-xs font-medium text-muted"
                  : "text-xs uppercase tracking-[0.14em] text-muted"
              }
            >
              {action}
            </p>
          ) : (
            <div className={refined ? "text-xs font-medium text-muted" : "text-xs uppercase tracking-[0.14em] text-muted"}>
              {action}
            </div>
          )
        ) : null}
      </div>
      {children}
    </section>
  );
}