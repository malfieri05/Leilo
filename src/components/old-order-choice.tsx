"use client";

import { useState, useTransition } from "react";
import { chooseOldOrderAction } from "@/app/(dashboard)/admin/data-issues/old-orders-action";

const CHOICES = [
  ["keep", "Keep"],
  ["exclude", "Exclude"],
] as const;

export function OldOrderChoiceButtons({
  externalId,
  orderNumber,
  choice,
  chosen,
  canChoose,
}: {
  externalId: string;
  orderNumber: string;
  choice: "keep" | "exclude" | null;
  /** Who chose and when. */
  chosen: string | null;
  canChoose: boolean;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const choose = (next: "keep" | "exclude") =>
    startTransition(async () => {
      setError(null);
      const result = await chooseOldOrderAction(externalId, next).catch(() => ({ ok: false, message: "That could not be saved. Try again." }));
      if (!result.ok) setError(result.message);
    });
  return (
    <div>
      <div role="group" aria-label={`Count ${orderNumber}?`} className="flex gap-2">
        {CHOICES.map(([value, label]) => (
          <button
            key={value}
            type="button"
            className={`btn btn-sm ${choice === value ? "btn-primary" : "btn-secondary"}`}
            aria-pressed={choice === value}
            disabled={!canChoose || pending}
            onClick={() => choice !== value && choose(value)}
          >
            {label}
          </button>
        ))}
      </div>
      <p className="mt-1 text-xs text-muted" aria-live="polite">
        {pending ? "Saving…" : (chosen ?? "Not counted yet")}
      </p>
      {error ? (
        <p role="alert" className="mt-1 text-xs text-hibiscus">
          {error}
        </p>
      ) : null}
    </div>
  );
}
