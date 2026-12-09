import { DirectLogo } from "@/components/direct-logo";
import { DsdLogo } from "@/components/dsd-logo";
import { InfoTip } from "@/components/info-tip";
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
  revealDeltaOnHover = false,
  hoverHighlight = false,
  infoTip,
  className = "",
  onClick,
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
  /** Keeps the caption hidden until hover or focus. */
  revealDeltaOnHover?: boolean;
  /** Expands and highlights the card on hover while keeping the caption visible. */
  hoverHighlight?: boolean;
  infoTip?: string;
  className?: string;
  onClick?: () => void;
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

  const renderFace = (withTip: boolean) => (
    <>
      {glyph ? (
        <span
          className={`pointer-events-none absolute text-heading/20 ${compact ? "right-2.5 top-2 text-sm" : "right-4 top-4 text-lg"}`}
          aria-hidden
        >
          {glyph}
        </span>
      ) : null}
      <p
        className={`${methodMark || infoTip ? "flex items-start gap-1.5 " : ""}${compact && hoverHighlight ? "min-h-[2.5rem] " : ""}${glyph ? "pr-4 " : ""}${labelClassName ?? defaultLabelClass}`}
      >
        {directMark ? <DirectLogo className={compact ? "h-3.5 w-3.5" : "h-4 w-4"} /> : null}
        {keheMark ? <KeheLogo className={compact ? "h-3.5 w-3.5" : "h-4 w-4"} /> : null}
        {dsdMark ? <DsdLogo className={compact ? "h-3.5" : "h-4"} /> : null}
        {unfiMark ? <UnfiLogo className={compact ? "h-3.5 w-3.5" : "h-4 w-4"} /> : null}
        <span className="min-w-0 flex-1 leading-tight line-clamp-2">{label}</span>
        {infoTip ? (
          withTip ? (
            <InfoTip
              text={infoTip}
              title="How this is counted"
              ariaLabel={`How ${label} is counted`}
              placement="above"
            />
          ) : (
            <span className="h-5 w-5 shrink-0" aria-hidden />
          )
        ) : null}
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
    </>
  );

  if (revealDeltaOnHover || hoverHighlight) {
    const pad = compact ? "px-3 py-2.5" : hero ? "p-6 sm:p-7" : "p-5";
    const deltaPad = share != null && share > 0 ? (compact ? "mt-1.5" : "mt-3") : compact ? "mt-1" : hero ? "mt-3" : "mt-2";
    const deltaSize = compact ? "text-xs" : "text-sm";
    const deltaLock = compact && hoverHighlight ? "min-h-[2.5rem] line-clamp-2" : "";
    const showDelta = () => (
      <p className={`${deltaPad} leading-snug ${deltaSize} ${deltaLock} ${toneClass}`}>{delta}</p>
    );
    const hiddenDelta = () => (
      <p
        className={`grid grid-rows-[0fr] ${deltaSize} leading-snug transition-[grid-template-rows] duration-200 ease-out group-hover:grid-rows-[1fr] group-focus-visible:grid-rows-[1fr] motion-reduce:transition-none ${toneClass}`}
      >
        <span className="overflow-hidden">
          <span className={`${deltaPad} block opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-visible:opacity-100 motion-reduce:transition-none`}>
            {delta}
          </span>
        </span>
      </p>
    );
    const overlayClass = hoverHighlight
      ? "absolute inset-0 z-10 transition-[top,right,bottom,left] duration-200 ease-out group-hover:-inset-2.5 group-focus-visible:-inset-2.5 motion-reduce:transition-none"
      : "absolute left-1/2 top-1/2 z-10 w-full -translate-x-1/2 -translate-y-1/2 transition-[width] duration-200 ease-out group-hover:w-[calc(100%+1.25rem)] group-focus-visible:w-[calc(100%+1.25rem)] motion-reduce:transition-none";
    const interactive = onClick != null;
    return (
      <div
        tabIndex={0}
        role={interactive ? "button" : undefined}
        onClick={interactive ? onClick : undefined}
        onKeyDown={
          interactive
            ? (event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  onClick();
                }
              }
            : undefined
        }
        className={`group relative z-0 h-full min-w-0 overflow-visible outline-none hover:z-30 focus-visible:z-30${interactive ? " cursor-pointer" : ""} ${className}`}
      >
        <div className={`invisible h-full ${pad}`} aria-hidden>
          {renderFace(false)}
          {hoverHighlight ? showDelta() : null}
        </div>
        <div className={overlayClass}>
          <article
            className={`${surface} kpi-hover-card relative ${hoverHighlight ? "h-full overflow-visible " : ""}${pad} ${chromeClass || neutralFlat} transition-[background-color,border-color,box-shadow] duration-200 ease-out motion-reduce:transition-none`}
          >
            {renderFace(true)}
            {hoverHighlight ? showDelta() : hiddenDelta()}
          </article>
        </div>
      </div>
    );
  }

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
      {renderFace(true)}
      <p
        className={`${share != null && share > 0 ? (compact ? "mt-1.5" : "mt-3") : compact ? "mt-1" : hero ? "mt-3" : "mt-2"} leading-snug ${compact ? "text-xs" : "text-sm"} ${toneClass}`}
      >
        {delta}
      </p>
    </article>
  );
}