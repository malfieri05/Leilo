import type { ReactNode } from "react";
import { InfoTip } from "@/components/info-tip";
import { DirectLogo } from "@/components/direct-logo";
import { DsdLogo } from "@/components/dsd-logo";
import { KeheLogo } from "@/components/kehe-logo";
import { UnfiLogo } from "@/components/unfi-logo";
import { SectionMark, type SectionMarkId } from "@/components/section-mark";
import { channelAccent } from "@/lib/sales-channel-theme";
import type { ChannelKey } from "@/lib/sources/sales-overview-model";

type MethodChannel = Exclude<ChannelKey, "all">;

const methodMarkBox: Record<MethodChannel, string> = {
  direct: "border-sky/40 bg-sky/15 text-sky",
  kehe: "border-[#f5c061]/50 bg-[#f5c061]/25 text-kehe-ink",
  dsd: "border-mint/40 bg-mint/15 text-mint",
  unfi: "border-[#c5ced6]/50 bg-[#c5ced6]/25 text-unfi-ink",
};

export function SalesSection({
  title,
  description,
  symbol,
  channel,
  titleHidden = false,
  children,
  id,
}: {
  title: string;
  description?: string;
  symbol?: SectionMarkId;
  /** Direct, DSD, KEHE, or UNFI. Keeps that method's mark and color. */
  channel?: MethodChannel;
  /** For a section that would only repeat the page title. Screen readers still get the name. */
  titleHidden?: boolean;
  children: ReactNode;
  id?: string;
}) {
  if (titleHidden) {
    return (
      <section id={id} className="flex flex-col gap-4" aria-label={title}>
        {children}
      </section>
    );
  }
  return (
    <section id={id} className="flex flex-col gap-4" aria-labelledby={id ? `${id}-heading` : undefined}>
      <header className="flex items-center gap-2.5">
        {channel === "direct" ? (
          <DirectLogo className="h-8 w-8" />
        ) : channel === "kehe" ? (
          <KeheLogo className="h-8 w-8" />
        ) : channel === "dsd" ? (
          <DsdLogo className="h-8" />
        ) : channel === "unfi" ? (
          <UnfiLogo className="h-8 w-8" />
        ) : channel ? (
          <span
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border text-[15px] leading-none ${methodMarkBox[channel]}`}
            aria-hidden
          >
            {channelAccent(channel).symbol}
          </span>
        ) : symbol ? (
          <SectionMark id={symbol} />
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
  id,
}: {
  children: ReactNode;
  className?: string;
  /** `sales-content-chrome-*` from channelAccent when set outside SalesChannelProvider scope. */
  contentChrome?: string;
  id?: string;
}) {
  const borderClass = contentChrome || "border border-line/85";
  return (
    <div
      id={id}
      data-csv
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