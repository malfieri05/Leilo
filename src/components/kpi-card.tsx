import { DirectLogo } from "@/components/direct-logo";
import { DsdLogo } from "@/components/dsd-logo";
import { KeheLogo } from "@/components/kehe-logo";
import { UnfiLogo } from "@/components/unfi-logo";
import type { ChannelKey } from "@/lib/sources/sales-overview-model";
import { channelAccent } from "@/lib/sales-channel-theme";

export function KpiCard({
  label,
  value,
  delta,
  tone,
  variant = "default",
  share,
  flat = false,
  glyph,
  accent,
  shareBarClass,
  labelClassName,
  className = "",
}: {
  label: string;
  value: string;
  delta: string;
  tone: "up" | "down" | "flat";
  variant?: "default" | "hero" | "compact";
  /** 0–1 share of total revenue; draws a bar when set */
  share?: number | null;
  flat?: boolean;
  glyph?: string | null;
  accent?: ChannelKey;
  shareBarClass?: string;
  /** Replaces the default muted label styles when set. */
  labelClassName?: string;
  className?: string;
}) {
  const toneClass = tone === "up" ? "text-up" : tone === "down" ? "text-hibiscus" : "text-muted";
  const surface = flat ? "ark-surface ark-surface-flat" : "ark-surface";
  const hero = variant === "hero";
  const compact = variant === "compact";
  const accentTheme = accent ? channelAccent(accent) : null;
  const heroSkin = accentTheme?.hero ?? "sales-hero-all";
  const chromeClass = accentTheme?.contentChrome ?? "";
  const barClass = shareBarClass ?? "bg-sky";
  const directMark = accent === "direct" && label.trim().toLowerCase() === "direct";
  const keheMark = accent === "kehe" && label.trim().toLowerCase() === "kehe";
  const dsdMark = accent === "dsd" && label.trim().toLowerCase() === "dsd";
  const unfiMark = accent === "unfi" && label.trim().toLowerCase() === "unfi";
  const methodMark = directMark || keheMark || dsdMark || unfiMark;
  const neutralFlat = flat ? "border border-line/85" : "";
  const neutralHero = "border border-sky/25";

  const defaultLabelClass = compact
    ? "text-[11px] font-medium uppercase tracking-[0.12em] text-muted"
    : hero
      ? "text-xs font-medium uppercase tracking-[0.14em] text-muted"
      : "text-xs uppercase tracking-[0.14em] text-muted";

  return (
    <article
      className={`${surface} relative ${compact ? "h-auto" : "h-full"} ${
        hero
          ? `${heroSkin} p-6 sm:p-7 ${chromeClass || neutralHero}`
          : compact
            ? `px-3 py-2.5 ${chromeClass || neutralFlat}`
            : `p-5 ${chromeClass || neutralFlat}`
      } ${className}`}
    >
      {glyph ? (
        <span
          className={`pointer-events-none absolute text-heading/20 ${compact ? "right-2.5 top-2 text-sm" : "right-4 top-4 text-lg"}`}
          aria-hidden
        >
          {glyph}
        </span>
      ) : null}
      <p className={`${methodMark ? "flex items-center gap-1.5 " : ""}${labelClassName ?? defaultLabelClass}`}>
        {directMark ? <DirectLogo className={compact ? "h-3.5 w-3.5" : "h-4 w-4"} /> : null}
        {keheMark ? <KeheLogo className={compact ? "h-3.5 w-3.5" : "h-4 w-4"} /> : null}
        {dsdMark ? <DsdLogo className={compact ? "h-3.5" : "h-4"} /> : null}
        {unfiMark ? <UnfiLogo className={compact ? "h-3.5 w-3.5" : "h-4 w-4"} /> : null}
        {label}
      </p>
      <p
        className={`font-display tabular-nums leading-none text-heading ${
          hero ? "mt-2 text-4xl sm:text-[2.75rem] sm:leading-none" : compact ? "mt-1 text-xl" : "mt-3 text-3xl"
        }`}
      >
        {value}
      </p>
      {share != null && share > 0 ? (
        <div className={compact ? "mt-2" : "mt-4"}>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-heading/[0.07]">
            <div
              className={`h-full rounded-full ${barClass} transition-[width] duration-500 motion-reduce:transition-none`}
              style={{ width: `${Math.min(100, Math.round(share * 1000) / 10)}%` }}
            />
          </div>
        </div>
      ) : null}
      <p
        className={`${share != null && share > 0 ? (compact ? "mt-1.5" : "mt-3") : compact ? "mt-1" : hero ? "mt-3" : "mt-2"} leading-snug ${compact ? "text-xs" : "text-sm"} ${toneClass}`}
      >
        {delta}
      </p>
    </article>
  );
}