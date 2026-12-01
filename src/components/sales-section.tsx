import type { ReactNode } from "react";
import { InfoTip } from "@/components/info-tip";

export function SalesSection({
  title,
  description,
  symbol,
  children,
  id,
}: {
  title: string;
  description?: string;
  symbol?: string;
  children: ReactNode;
  id?: string;
}) {
  return (
    <section id={id} className="flex flex-col gap-4" aria-labelledby={id ? `${id}-heading` : undefined}>
      <header className="flex gap-3">
        {symbol ? (
          <span
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-line/80 bg-paper text-lg text-muted"
            aria-hidden
          >
            {symbol}
          </span>
        ) : null}
        <div className="min-w-0">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <h2
              id={id ? `${id}-heading` : undefined}
              className="font-display text-xl tracking-tight text-heading sm:text-[1.35rem]"
            >
              {title}
            </h2>
            {description ? <InfoTip text={description} ariaLabel={`About ${title}`} /> : null}
          </div>
        </div>
      </header>
      {children}
    </section>
  );
}

export function SalesInset({
  children,
  className = "",
  contentChrome = "",
}: {
  children: ReactNode;
  className?: string;
  /** `sales-content-chrome-*` from channelAccent when set outside SalesChannelProvider scope. */
  contentChrome?: string;
}) {
  const borderClass = contentChrome || "border border-line/85";
  return (
    <div
      className={`sales-channel-bordered rounded-2xl ${borderClass} bg-paper/80 p-4 shadow-[0_8px_32px_rgba(15,23,42,0.04)] sm:p-5 ${className}`}
    >
      {children}
    </div>
  );
}

export function SalesNote({ children }: { children: ReactNode }) {
  return (
    <p className="text-sm leading-relaxed text-muted before:mr-1.5 before:text-sky before:content-['ℹ']">{children}</p>
  );
}