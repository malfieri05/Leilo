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
  variant?: "default" | "hero";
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
  const toneClass = tone === "up" ? "text-[#2f6b4f]" : tone === "down" ? "text-hibiscus" : "text-muted";
  const surface = flat ? "ark-surface ark-surface-flat" : "ark-surface";
  const hero = variant === "hero";
  const accentTheme = accent ? channelAccent(accent) : null;
  const heroSkin = accentTheme?.hero ?? "sales-hero-all";
  const chromeClass = accentTheme?.contentChrome ?? "";
  const barClass = shareBarClass ?? "bg-sky";
  const neutralFlat = flat ? "border border-line/85" : "";
  const neutralHero = "border border-sky/25";

  const defaultLabelClass = hero
    ? "text-xs font-medium uppercase tracking-[0.14em] text-muted"
    : "text-xs uppercase tracking-[0.14em] text-muted";

  return (
    <article
      className={`${surface} relative h-full ${
        hero
          ? `${heroSkin} p-6 sm:p-7 ${chromeClass || neutralHero}`
          : `p-5 ${chromeClass || neutralFlat}`
      } ${className}`}
    >
      {glyph ? (
        <span className="pointer-events-none absolute right-4 top-4 text-lg text-heading/20" aria-hidden>
          {glyph}
        </span>
      ) : null}
      <p className={labelClassName ?? defaultLabelClass}>{label}</p>
      <p
        className={`mt-2 font-display tabular-nums text-heading ${
          hero ? "text-4xl sm:text-[2.75rem] sm:leading-none" : "mt-3 text-3xl"
        }`}
      >
        {value}
      </p>
      {share != null && share > 0 ? (
        <div className="mt-4">
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-heading/[0.07]">
            <div
              className={`h-full rounded-full ${barClass} transition-[width] duration-500 motion-reduce:transition-none`}
              style={{ width: `${Math.min(100, Math.round(share * 1000) / 10)}%` }}
            />
          </div>
        </div>
      ) : null}
      <p className={`${share != null && share > 0 ? "mt-3" : hero ? "mt-3" : "mt-2"} text-sm leading-snug ${toneClass}`}>
        {delta}
      </p>
    </article>
  );
}