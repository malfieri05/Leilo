"use client";

import { useCallback, useRef, type KeyboardEvent } from "react";

export type ChartLegendItem = {
  id: string;
  label: string;
  color?: string;
  swatchClass?: string;
  hidden?: boolean;
  muted?: boolean;
};

export function ChartLegend({
  items,
  onToggle,
  onHover,
  ariaLabel = "Chart legend",
}: {
  items: ChartLegendItem[];
  onToggle?: (id: string) => void;
  onHover?: (id: string | null) => void;
  ariaLabel?: string;
}) {
  const itemRefs = useRef<Map<string, HTMLButtonElement>>(new Map());

  const focusSibling = useCallback(
    (id: string, direction: 1 | -1) => {
      const index = items.findIndex((item) => item.id === id);
      const next = items[index + direction];
      next && itemRefs.current.get(next.id)?.focus();
    },
    [items],
  );

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>, id: string) {
    if (event.key === "ArrowRight") {
      event.preventDefault();
      focusSibling(id, 1);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      focusSibling(id, -1);
    }
  }

  return (
    <ul className="flex flex-wrap gap-x-3 gap-y-2 text-xs text-muted" role="list" aria-label={ariaLabel}>
      {items.map((item) => (
        <li key={item.id}>
          <button
            ref={(node) => {
              if (node) itemRefs.current.set(item.id, node);
              else itemRefs.current.delete(item.id);
            }}
            type="button"
            className={`flex items-center gap-2 rounded-md px-1.5 py-0.5 transition-opacity duration-100 motion-reduce:transition-none ${
              item.hidden ? "opacity-40 line-through" : item.muted ? "opacity-50" : "opacity-100"
            }`}
            aria-pressed={!item.hidden}
            onClick={() => onToggle?.(item.id)}
            onMouseEnter={() => onHover?.(item.id)}
            onMouseLeave={() => onHover?.(null)}
            onFocus={() => onHover?.(item.id)}
            onBlur={() => onHover?.(null)}
            onKeyDown={(event) => onKeyDown(event, item.id)}
          >
            <span
              className={`inline-block h-2.5 w-2.5 rounded-full ${item.swatchClass ?? ""}`}
              style={item.color ? { backgroundColor: item.color } : undefined}
              aria-hidden
            />
            <span className="font-medium text-heading">{item.label}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}