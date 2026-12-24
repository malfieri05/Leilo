"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { hideFromMyListAction, restoreToMyListAction } from "@/app/(dashboard)/my-accounts/actions";
import { REASON_MAX, type HideKind } from "@/lib/reps/hidden";

type Target = { kind: HideKind; id: string; name: string };

/** "Remove" on a My Accounts row: asks for an optional reason, then hides the row for this person only. */
export function HideButton(target: Target) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className="whitespace-nowrap rounded-full px-2 py-1 text-xs font-semibold text-muted transition-colors hover:text-heading"
        aria-label={`Remove ${target.name} from my list`}
        title="Remove from my list"
        onClick={() => setOpen(true)}
      >
        Remove
      </button>
      {open ? <HideDialog {...target} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function HideDialog({ kind, id, name, onClose }: Target & { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [hidden, setHidden] = useState(false);
  const [saving, start] = useTransition();

  useEffect(() => {
    ref.current?.showModal();
  }, []);

  // Stays open while the lists refresh, so the row never looks as if nothing happened.
  useEffect(() => {
    if (hidden && !saving) ref.current?.close();
  }, [hidden, saving]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) event.currentTarget.close();
      }}
      className="menu-surface m-auto w-[min(26rem,calc(100vw-2rem))] whitespace-normal p-0 text-left backdrop:bg-[#0b1220]/55"
    >
      <form
        className="flex flex-col gap-4 p-5"
        onSubmit={(event) => {
          event.preventDefault();
          setError(null);
          start(async () => {
            try {
              const result = await hideFromMyListAction({ kind, id, reason });
              if (result.ok) setHidden(true);
              else setError(result.message);
            } catch {
              setError("Your list could not be saved. Check your connection and try again.");
            }
          });
        }}
      >
        <div>
          <h2 id={titleId} className="text-lg font-semibold text-heading">
            Remove from my list
          </h2>
          <p className="mt-1 text-sm text-ink">
            <span className="font-semibold text-heading">{name}</span>
            {kind === "account" ? " and its locations leave" : " leaves"} your My Accounts lists only. It comes back when a
            new paid order for it reaches ARK, even a late report dated earlier, or when you restore it from Hidden.
          </p>
        </div>
        <label className="flex flex-col gap-1.5 text-sm font-medium text-heading">
          Reason (optional)
          <input
            className="field"
            value={reason}
            maxLength={REASON_MAX}
            placeholder="Owner said never"
            autoFocus
            onChange={(event) => setReason(event.target.value)}
          />
        </label>
        {error ? (
          <p role="alert" className="text-sm text-hibiscus">
            {error}
          </p>
        ) : null}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => ref.current?.close()}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary btn-sm" disabled={saving || hidden}>
            {saving || hidden ? "Removing" : "Remove"}
          </button>
        </div>
      </form>
    </dialog>
  );
}

export function RestoreButton({ kind, id, name }: Target) {
  const [failed, setFailed] = useState(false);
  const [saving, start] = useTransition();
  return (
    <button
      type="button"
      className="btn btn-secondary btn-sm"
      aria-label={`Restore ${name} to my lists`}
      disabled={saving}
      onClick={() =>
        start(async () => {
          try {
            setFailed(!(await restoreToMyListAction({ kind, id })).ok);
          } catch {
            setFailed(true);
          }
        })
      }
    >
      {saving ? "Restoring" : failed ? "Try again" : "Restore"}
    </button>
  );
}
