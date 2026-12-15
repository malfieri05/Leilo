"use client";

import { useId } from "react";

export function InfoTip({
  text,
  title,
  ariaLabel = "More information",
  onDark = false,
  placement = "below",
}: {
  text: string;
  title?: string;
  ariaLabel?: string;
  onDark?: boolean;
  placement?: "below" | "above" | "below-end";
}) {
  const tipId = useId();
  const triggerClass = onDark
    ? "border-white/25 text-on-chrome/70 hover:border-lime hover:text-lime focus-visible:border-lime focus-visible:text-lime focus-visible:outline-lime"
    : "border-line text-muted hover:border-heading hover:text-heading focus-visible:border-heading focus-visible:text-heading focus-visible:outline-sky";
  const panelPos =
    placement === "above"
      ? "bottom-[calc(100%+0.55rem)] left-1/2 -translate-x-1/2"
      : placement === "below-end"
        ? "top-[calc(100%+0.4rem)] right-0"
        : "top-[calc(100%+0.4rem)] left-0";
  return (
    <span className="group/tip relative z-20 inline-flex shrink-0">
      <button
        type="button"
        aria-describedby={tipId}
        aria-label={ariaLabel}
        className={`flex h-4 w-4 items-center justify-center rounded-full border text-[10px] font-semibold italic leading-none transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 ${triggerClass}`}
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
        }}
        onPointerDown={(event) => event.stopPropagation()}
      >
        i
      </button>
      <span
        id={tipId}
        role="tooltip"
        className={`pointer-events-none invisible absolute ${panelPos} z-50 w-[min(11rem,calc(100vw-2.5rem))] rounded-lg border border-line bg-paper px-2.5 py-2 text-left text-[11px] leading-snug font-normal normal-case tracking-normal text-muted opacity-0 shadow-[0_10px_28px_rgba(15,23,42,0.12)] transition duration-150 ease-out group-hover/tip:visible group-hover/tip:opacity-100 group-focus-within/tip:visible group-focus-within/tip:opacity-100`}
      >
        {title ? (
          <span className="mb-1 block font-display text-[11px] font-semibold normal-case tracking-normal text-heading">
            {title}
          </span>
        ) : null}
        <span className="normal-case tracking-normal">{asSentenceCase(text)}</span>
      </span>
    </span>
  );
}

/** Soften ALL-CAPS / shouty paste without forcing every word lowercase mid-sentence. */
function asSentenceCase(value: string) {
  const trimmed = value.trim();
  if (!trimmed) return value;
  const letters = trimmed.replace(/[^A-Za-z]/g, "");
  if (letters.length >= 8 && letters === letters.toUpperCase()) {
    const lower = trimmed.toLowerCase();
    return lower.replace(/(^|[.!?]\s+)([a-z])/g, (_, prefix: string, ch: string) => `${prefix}${ch.toUpperCase()}`);
  }
  return value;
}
