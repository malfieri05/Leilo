export function Panel({
  title,
  action,
  children,
  variant = "default",
}: {
  title: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  /** Refined cards for Sales Overview and similar dense dashboards */
  variant?: "default" | "refined";
}) {
  const actionLooksLikeLabel = typeof action === "string";
  const refined = variant === "refined";
  return (
    <section
      className={
        refined
          ? "ark-surface ark-surface-flat rounded-2xl border border-line/90 p-5 sm:p-6"
          : "ark-surface p-5"
      }
    >
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <h3 className={`font-display text-heading ${refined ? "text-lg sm:text-xl" : "text-xl"}`}>{title}</h3>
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
