"use client";

/**
 * ARK standard segmented control — use this for all multi-option toggles (see docs/ark-ui.md).
 */

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

export function SlideToggle<T extends string>({
  label,
  value,
  options,
  onChange,
  onIntent,
  size = "default",
  selectedTextClass = "text-heading",
  selectedTextById,
}: {
  label: string;
  value: T;
  options: { id: T; label: string }[];
  onChange: (id: T) => void;
  onIntent?: (id: T) => void;
  size?: "default" | "comfortable" | "compact";
  /** Text color class for the active pill when no per-option override is set. */
  selectedTextClass?: string;
  /** Per-option selected text (e.g. method pills tinted by channel). */
  selectedTextById?: Partial<Record<T, string>>;
}) {
  const compact = size === "compact";
  const comfortable = size === "comfortable";
  const trackRef = useRef<HTMLDivElement>(null);
  const [thumb, setThumb] = useState({ left: 0, width: 0, ready: false });

  const measure = useCallback(() => {
    const track = trackRef.current;
    const active = track?.querySelector<HTMLElement>("[aria-selected='true']");
    if (!track || !active) return;
    setThumb({ left: active.offsetLeft, width: active.offsetWidth, ready: true });
  }, []);

  useLayoutEffect(() => {
    measure();
  }, [measure, options, value]);

  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    const observer = new ResizeObserver(() => measure());
    observer.observe(track);
    return () => observer.disconnect();
  }, [measure]);

  return (
    <div
      ref={trackRef}
      role="tablist"
      aria-label={label}
      className={`relative inline-flex max-w-full items-center rounded-full bg-heading/[0.06] ${
        compact ? "p-0.5" : comfortable ? "p-[3px]" : "p-1"
      }`}
    >
      <span
        aria-hidden
        className={`absolute rounded-full bg-paper shadow-[0_1px_2px_rgba(15,23,42,0.12)] ring-1 ring-lime ${
          compact ? "top-0.5 bottom-0.5" : comfortable ? "top-[3px] bottom-[3px]" : "top-1 bottom-1"
        } ${
          thumb.ready
            ? "transition-[left,width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
            : ""
        }`}
        style={{ left: thumb.left, width: thumb.width, opacity: thumb.ready ? 1 : 0 }}
      />
      {options.map((option) => {
        const selected = option.id === value;
        const selectedText =
          selected && selectedTextById?.[option.id]
            ? selectedTextById[option.id]
            : selected
              ? selectedTextClass
              : undefined;
        return (
          <button
            key={option.id}
            type="button"
            role="tab"
            aria-selected={selected}
            onClick={() => onChange(option.id)}
            onMouseEnter={() => onIntent?.(option.id)}
            onFocus={() => onIntent?.(option.id)}
            title={option.label}
            className={`relative z-10 rounded-full font-semibold uppercase transition-colors duration-300 motion-reduce:transition-none ${
              compact
                ? "px-2.5 py-1 text-[10px] tracking-[0.06em]"
                : comfortable
                  ? "px-3 py-1.5 text-[11px] tracking-[0.07em]"
                  : "px-3.5 py-1.5 text-[11px] tracking-[0.08em]"
            } ${selectedText ?? "text-muted hover:text-heading"}`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}