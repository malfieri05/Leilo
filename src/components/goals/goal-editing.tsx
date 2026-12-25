"use client";

import { createContext, useContext, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { GoalActionResult } from "@/app/(dashboard)/goals/actions";
import { exactGoalNumber, parseGoalInput, type GoalUnit } from "@/lib/goals/model";

/** Editing pieces for the Goals page. Every field saves on its own when it is left, and each save can be undone. */

export type Dragged = { kind: "goal"; id: string; from: string } | { kind: "section"; id: string; parentId: string | null };

type GoalEditor = {
  /** This person may edit. */
  canEdit: boolean;
  /** Edit mode is on. */
  editing: boolean;
  busy: boolean;
  /** Runs a save and shows its message with Undo. Resolves to whether it worked. */
  run: (action: () => Promise<GoalActionResult>) => Promise<boolean>;
  openGoal: (goalId: string, sectionId: string | null) => void;
  openHistory: (goalId: string) => void;
  dragged: Dragged | null;
  setDragged: (dragged: Dragged | null) => void;
};

const Context = createContext<GoalEditor | null>(null);
export const GoalEditorProvider = Context.Provider;
export function useGoalEditor(): GoalEditor {
  const editor = useContext(Context);
  if (!editor) throw new Error("useGoalEditor needs GoalEditorProvider");
  return editor;
}

const FIELD = "field !min-h-0 w-full !rounded-md !px-1.5 !py-0.5 text-sm";

/** A text box that saves on Enter or when left. Escape puts the old text back. */
export function InlineText({
  value,
  label,
  onSave,
  placeholder,
  className = "",
  rows,
  required = false,
}: {
  value: string | null;
  label: string;
  onSave: (next: string) => Promise<boolean>;
  placeholder?: string;
  className?: string;
  /** More than one line. */
  rows?: number;
  required?: boolean;
}) {
  const saved = value ?? "";
  const [draft, setDraft] = useState<string | null>(null);
  const cancelled = useRef(false);
  const finish = async () => {
    if (cancelled.current) {
      cancelled.current = false;
      return setDraft(null);
    }
    const next = (draft ?? saved).trim();
    // The new value arrives with the refreshed page. A failed save keeps the text, and so does typing on meanwhile.
    if (next !== saved && (next || !required) && !(await onSave(next))) return;
    setDraft((current) => (current === draft ? null : current));
  };
  const props = {
    value: draft ?? saved,
    placeholder,
    "aria-label": label,
    className: `${FIELD} ${className}`,
    onBlur: () => void finish(),
  };
  if (rows) {
    return (
      <textarea
        {...props}
        rows={rows}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Escape") return;
          event.stopPropagation();
          cancelled.current = true;
          event.currentTarget.blur();
        }}
      />
    );
  }
  return (
    <input
      {...props}
      type="text"
      onChange={(event) => setDraft(event.target.value)}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.currentTarget.blur();
        if (event.key !== "Escape") return;
        event.stopPropagation();
        cancelled.current = true;
        event.currentTarget.blur();
      }}
    />
  );
}

export type NumberEdit = { value: number | null; growth: number | null };

/** "$1.95M", "1,950,000", "15%", or "+20%" for growth on the baseline where that is allowed. */
export function InlineNumber({
  value,
  growth = null,
  unit,
  label,
  onSave,
  allowGrowth = false,
  placeholder,
  className = "",
}: {
  value: number | null;
  growth?: number | null;
  unit: GoalUnit;
  label: string;
  onSave: (next: NumberEdit) => Promise<boolean>;
  allowGrowth?: boolean;
  placeholder?: string;
  className?: string;
}) {
  const saved = value != null ? exactGoalNumber(value, unit) : growth != null ? `${growth >= 0 ? "+" : ""}${Math.round(growth * 1000) / 10}%` : "";
  const [draft, setDraft] = useState<string | null>(null);
  const [bad, setBad] = useState(false);
  const cancelled = useRef(false);
  const finish = async () => {
    const parsed = parseGoalInput(draft ?? saved, unit, allowGrowth);
    if (cancelled.current || draft == null || draft.trim() === saved) {
      cancelled.current = false;
      setBad(false);
      return setDraft(null);
    }
    if (parsed.kind === "error") return setBad(true);
    setBad(false);
    if (!(await onSave({ value: parsed.kind === "value" ? parsed.value : null, growth: parsed.kind === "growth" ? parsed.value : null }))) return;
    setDraft((current) => (current === draft ? null : current));
  };
  return (
    <span className={`block ${className}`}>
      <input
        type="text"
        inputMode={allowGrowth ? "text" : "decimal"}
        aria-label={label}
        aria-invalid={bad}
        title={bad ? undefined : `${label}. For example ${unit === "pct" ? "90%" : unit === "count" ? "3,705" : "$1.95M"}${allowGrowth ? ", or +20% for growth on the baseline" : ""}.`}
        value={draft ?? saved}
        placeholder={placeholder}
        className={`${FIELD} text-right tabular-nums ${bad ? "!border-hibiscus" : ""}`}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={() => void finish()}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
          if (event.key !== "Escape") return;
          event.stopPropagation();
          cancelled.current = true;
          event.currentTarget.blur();
        }}
      />
      {bad ? <span role="alert" className="block text-[11px] text-hibiscus">Not a number</span> : null}
    </span>
  );
}

/** Asks once more in place before running. */
export function ConfirmButton({ label, question, onConfirm, className = "" }: { label: string; question: string; onConfirm: () => void; className?: string }) {
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <button type="button" className={`text-xs font-semibold text-muted hover:text-hibiscus ${className}`} onClick={() => setAsking(true)}>
        {label}
      </button>
    );
  }
  return (
    <span role="alertdialog" aria-label={question} className="inline-flex flex-wrap items-center gap-2 text-xs text-ink">
      {question}
      <button
        type="button"
        autoFocus
        className="font-semibold text-hibiscus hover:underline"
        onClick={() => {
          setAsking(false);
          onConfirm();
        }}
      >
        {label}
      </button>
      <button type="button" className="font-semibold text-muted hover:text-heading" onClick={() => setAsking(false)}>
        Cancel
      </button>
    </span>
  );
}

/** Drag to move; with the handle focused, the up and down arrow keys move one place. */
export function DragHandle({ label, onStart, onEnd, onStep }: { label: string; onStart: () => void; onEnd: () => void; onStep: (step: -1 | 1) => void }) {
  return (
    <button
      type="button"
      draggable
      aria-label={`Move ${label}. Drag, or press the up and down arrow keys.`}
      title="Drag to move"
      className="flex h-6 w-4 shrink-0 cursor-grab items-center justify-center rounded text-muted hover:text-heading active:cursor-grabbing"
      onDragStart={(event) => {
        event.dataTransfer.effectAllowed = "move";
        // Its own type, so a box it is dropped on does not take the name as text.
        event.dataTransfer.setData("application/x-ark-goal", label);
        const row = event.currentTarget.closest<HTMLElement>("[data-drag-row]");
        if (row) event.dataTransfer.setDragImage(row, 8, 8);
        onStart();
      }}
      onDragEnd={onEnd}
      onKeyDown={(event) => {
        if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
        event.preventDefault();
        onStep(event.key === "ArrowUp" ? -1 : 1);
      }}
    >
      <svg viewBox="0 0 8 14" aria-hidden className="h-3.5 w-2" fill="currentColor">
        {[2, 7, 12].flatMap((y) => [2, 6].map((x) => <circle key={`${x}${y}`} cx={x} cy={y} r="1.1" />))}
      </svg>
    </button>
  );
}

/** A panel over the page. Escape or a click outside closes it. */
export function GoalDialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    panel.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") return close.current();
      if (event.key !== "Tab" || !panel.current) return;
      const stops = [...panel.current.querySelectorAll<HTMLElement>("a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled)")];
      const [first, last] = [stops[0], stops[stops.length - 1]];
      if (event.shiftKey && (document.activeElement === first || document.activeElement === panel.current)) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    };
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = overflow;
      window.removeEventListener("keydown", onKey);
      before?.focus?.();
    };
  }, []);
  return createPortal(
    <div className="fixed inset-0 z-[55] flex justify-end">
      {/* A field left by clicking here still saves: the click blurs it first. */}
      <div className="absolute inset-0 bg-heading/30" aria-hidden onClick={onClose} />
      <div ref={panel} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} className="menu-surface relative flex h-full w-full max-w-lg flex-col !rounded-none outline-none sm:!rounded-l-2xl">
        <header className="flex items-start justify-between gap-3 border-b border-line px-5 py-3">
          <h2 id={titleId} className="min-w-0 font-display text-lg font-semibold leading-tight text-heading !normal-case">
            {title}
          </h2>
          <button type="button" className="shrink-0 text-sm font-semibold text-muted hover:text-heading" onClick={onClose}>
            Close
          </button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
      </div>
    </div>,
    document.body,
  );
}
