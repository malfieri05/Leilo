import { DirectLogo } from "@/components/direct-logo";
import { DsdLogo } from "@/components/dsd-logo";
import { InfoTip } from "@/components/info-tip";
import { KeheLogo } from "@/components/kehe-logo";
import { UnfiLogo } from "@/components/unfi-logo";
import type { ChannelKey } from "@/lib/sources/sales-overview-model";
import { channelAccent } from "@/lib/sales-channel-theme";

export type KpiCardMeta = {
  /** e.g. "42% of revenue" — shown under the share bar when present */
  shareLabel?: string | null;
  /** e.g. "128 orders" */
  orders?: string | null;
  /** e.g. "+12% vs last year" */
  yoy?: string | null;
  /** e.g. "($1.2M)" — prior period total, own row under yoy */
  prior?: string | null;
  /** Bottom-right line on the hero total, same size as the order count. */
  corner?: string | null;
};

export function KpiCard({
  label,
  value,
  delta,
  tone,
  variant = "default",
  share,
  meta,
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
  valueAction,
}: {
  label: string;
  value: string;
  delta: string;
  tone: "up" | "down" | "flat";
  variant?: "default" | "hero" | "compact";
  /** 0–1 share of total revenue; draws a half-width bar when set */
  share?: number | null;
  /** When set, uses structured value / bar / meta layout */
  meta?: KpiCardMeta | null;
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
  /** Opens a record list from the figure while the rest of the card keeps its own action. */
  valueAction?: () => void;
}) {
  const valueClass = onClick || valueAction ? "underline-offset-2 group-hover:underline" : "";
  const valueNode = (className: string) =>
    valueAction ? (
      <button
        type="button"
        className={`${className} ${valueClass} cursor-pointer text-left outline-none focus-visible:underline`}
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          valueAction();
        }}
        onKeyDown={(event) => event.stopPropagation()}
      >
        {value}
      </button>
    ) : (
      <p className={`${className} ${valueClass}`}>{value}</p>
    );
  const toneClass = tone === "up" ? "text-up" : tone === "down" ? "text-hibiscus" : "text-muted";
  const surface = flat ? "ark-surface ark-surface-flat ark-tile" : "ark-surface ark-tile";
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
  const neutralFlat = "";
  const neutralHero = "";
  const useSplitMeta = meta != null;
  const showShareBar = share != null && share > 0;
  const shareLabel =
    meta?.shareLabel ?? (share != null && share > 0 ? `${Math.round(share * 100)}% of revenue` : null);
  const sideMeta = useSplitMeta ? sideMetaRows(meta, toneClass) : null;
  const pinHeroMeta = hero && useSplitMeta && Boolean(meta?.corner);

  const defaultLabelClass = compact
    ? // Tighter tracking than the larger labels so a long word such as LOCATIONS fits a narrow tile. The ! beats the
      // global .uppercase letter-spacing in globals.css.
      "text-[11px] uppercase tracking-[0.08em]! text-muted"
    : hero
      ? "text-xs uppercase tracking-[0.14em] text-muted"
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
      {onClick || valueAction ? (
        <svg
          viewBox="0 0 20 20"
          aria-hidden="true"
          className="pointer-events-none absolute bottom-3 right-4 h-[18px] w-[18px] text-muted opacity-60 transition-opacity group-hover:opacity-100"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M5 15 15 5M7.5 5H15v7.5" />
        </svg>
      ) : null}
      {pinHeroMeta ? null : <p
        className={`${methodMark || infoTip ? "flex items-start gap-1.5 " : ""}${compact && hoverHighlight ? "min-h-[2.5rem] " : ""}${glyph ? "pr-4 " : ""}${labelClassName ?? defaultLabelClass}`}
      >
        {directMark ? <DirectLogo className={compact ? "h-3.5 w-3.5" : "h-4 w-4"} /> : null}
        {keheMark ? <KeheLogo className={compact ? "h-3.5 w-3.5" : "h-4 w-4"} /> : null}
        {dsdMark ? <DsdLogo className={compact ? "h-3.5" : "h-4"} /> : null}
        {unfiMark ? <UnfiLogo className={compact ? "h-3.5 w-3.5" : "h-4 w-4"} /> : null}
        <span className={`min-w-0 flex-1 leading-tight ${compact ? "line-clamp-3" : "line-clamp-2"}`}>{label}</span>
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
      </p>}
      {pinHeroMeta ? (
        <div>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className={`${infoTip ? "flex items-start gap-1.5 " : ""}${labelClassName ?? defaultLabelClass}`}>
                <span className="leading-tight">{label}</span>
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
              {valueNode("mt-2 font-display text-[2.75rem] tabular-nums leading-none tracking-tight text-heading sm:text-[3.5rem]")}
            </div>
            {sideMeta ? (
              <div className="flex shrink-0 flex-col items-end gap-0.5 text-right text-xs leading-snug sm:text-[13px]">
                {sideMeta}
              </div>
            ) : null}
          </div>
          {meta?.corner ? (
            <p className="mt-2 text-right text-[11px] leading-tight text-muted">{meta.corner}</p>
          ) : null}
        </div>
      ) : useSplitMeta && hero ? (
        <div className="mt-2 flex flex-col gap-1.5">
          {valueNode("font-display text-[2.75rem] tabular-nums leading-none text-heading sm:text-[3.5rem]")}
          {sideMeta ? (
            <div className="flex flex-col gap-0.5 text-xs leading-snug sm:text-[13px]">{sideMeta}</div>
          ) : null}
        </div>
      ) : useSplitMeta ? (
        <div className={`mt-1 grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-2.5`}>
          <div className="min-w-0">
            {valueNode(`font-display tabular-nums leading-none text-heading ${compact ? "text-[1.5rem]" : "text-[1.875rem]"}`)}
            {showShareBar && share != null ? (
              <div className="mt-1.5 w-[55%]">
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-heading/[0.07]">
                  <div
                    className={`h-full rounded-full ${barClass} transition-[width] duration-500 motion-reduce:transition-none`}
                    style={{ width: `${Math.min(100, Math.round(share * 1000) / 10)}%` }}
                  />
                </div>
                {shareLabel ? (
                  <p className={`mt-0.5 leading-tight text-muted ${compact ? "text-[11px]" : "text-xs"}`}>
                    {shareLabel}
                  </p>
                ) : null}
              </div>
            ) : shareLabel ? (
              <p className={`mt-1 text-muted ${compact ? "text-[11px]" : "text-xs"}`}>{shareLabel}</p>
            ) : null}
          </div>
          {sideMeta ? (
            <div
              className={`flex min-w-0 max-w-[10.5rem] flex-col items-end gap-0.5 text-right leading-tight ${
                compact ? "text-[13px]" : "text-sm"
              }`}
            >
              {sideMeta}
            </div>
          ) : null}
        </div>
      ) : (
        <>
          {valueNode(
            `font-display tabular-nums leading-none text-heading ${
              hero ? "mt-2 text-[2.75rem] sm:text-[3.5rem]" : compact ? "mt-1 text-[1.5rem]" : "mt-3 text-[1.875rem]"
            }`,
          )}
          {showShareBar && share != null ? (
            <div className={compact ? "mt-2 w-1/2" : "mt-4 w-1/2"}>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-heading/[0.07]">
                <div
                  className={`h-full rounded-full ${barClass} transition-[width] duration-500 motion-reduce:transition-none`}
                  style={{ width: `${Math.min(100, Math.round(share * 1000) / 10)}%` }}
                />
              </div>
            </div>
          ) : null}
        </>
      )}
    </>
  );

  if (revealDeltaOnHover || hoverHighlight) {
    const pad = compact ? "px-5 py-[18px]" : hero ? "p-5 sm:p-6" : "px-5 py-[18px]";
    const deltaPad = showShareBar || useSplitMeta ? (compact ? "mt-1.5" : "mt-2") : compact ? "mt-1" : hero ? "mt-3" : "mt-2";
    const deltaSize = compact ? "text-xs" : "text-sm";
    const deltaLock = compact && hoverHighlight ? "min-h-[2.5rem] line-clamp-2" : "";
    const showDelta = () =>
      useSplitMeta ? null : <p className={`${deltaPad} leading-snug ${deltaSize} ${deltaLock} ${toneClass}`}>{delta}</p>;
    const hiddenDelta = () =>
      useSplitMeta ? null : (
        <p
          className={`grid grid-rows-[0fr] ${deltaSize} leading-snug transition-[grid-template-rows] duration-200 ease-out group-hover:grid-rows-[1fr] group-focus-visible:grid-rows-[1fr] motion-reduce:transition-none ${toneClass}`}
        >
          <span className="overflow-hidden">
            <span
              className={`${deltaPad} block opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-visible:opacity-100 motion-reduce:transition-none`}
            >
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

  const plainInteractive = onClick != null;
  return (
    <article
      tabIndex={plainInteractive ? 0 : undefined}
      role={plainInteractive ? "button" : undefined}
      onClick={plainInteractive ? onClick : undefined}
      onKeyDown={
        plainInteractive
          ? (event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                onClick();
              }
            }
          : undefined
      }
      className={`${surface} group relative ${compact ? "h-auto" : "h-full"} ${
        hero
          ? `${heroSkin} kpi-hero p-6 sm:p-7 ${chromeClass || neutralHero}`
          : compact
            ? `px-5 py-[18px] ${chromeClass || neutralFlat}`
            : `px-5 py-[18px] ${chromeClass || neutralFlat}`
      } ${plainInteractive ? "cursor-pointer outline-none" : ""} ${className}`}
    >
      {renderFace(true)}
      {useSplitMeta ? null : (
        <p
          className={`${showShareBar ? (compact ? "mt-1.5" : "mt-3") : compact ? "mt-1" : hero ? "mt-3" : "mt-2"} leading-snug ${compact ? "text-xs" : "text-sm"} ${toneClass}`}
        >
          {delta}
        </p>
      )}
    </article>
  );
}

function sideMetaRows(meta: KpiCardMeta, toneClass: string) {
  const rows: { key: string; text: string; className?: string }[] = [];
  if (meta.orders) rows.push({ key: "orders", text: meta.orders, className: "text-muted" });
  if (meta.yoy) rows.push({ key: "yoy", text: meta.yoy, className: `${toneClass} yoy-pill` });
  if (meta.prior) rows.push({ key: "prior", text: meta.prior, className: "text-muted" });
  if (rows.length === 0) return null;
  return rows.map((row) => (
    <span key={row.key} className={row.className}>
      {row.text}
    </span>
  ));
}
