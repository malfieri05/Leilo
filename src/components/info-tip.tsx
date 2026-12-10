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
      ? "bottom-[calc(100%+0.7rem)] left-1/2 -translate-x-1/2"
      : placement === "below-end"
        ? "top-[calc(100%+0.55rem)] right-0"
        : "top-[calc(100%+0.55rem)] left-0";
  return (
    <span className="group/tip relative z-20 inline-flex shrink-0">
      <button
        type="button"
        aria-describedby={tipId}
        aria-label={ariaLabel}
        className={`flex h-5 w-5 items-center justify-center rounded-full border text-[11px] font-semibold italic leading-none transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 ${triggerClass}`}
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
        className={`pointer-events-none invisible absolute ${panelPos} z-50 w-[min(22rem,calc(100vw-2.5rem))] rounded-xl border border-line bg-paper px-3.5 py-3 text-left text-sm leading-relaxed font-normal text-muted opacity-0 shadow-[0_16px_40px_rgba(15,23,42,0.12)] transition duration-150 ease-out group-hover/tip:visible group-hover/tip:opacity-100 group-focus-within/tip:visible group-focus-within/tip:opacity-100`}
      >
        {title ? <span className="mb-2 block font-display text-sm font-semibold text-heading">{title}</span> : null}
        {text}
      </span>
    </span>
  );
}
