"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ADD_NOTE_EVENT } from "@/components/activity/add-note-button";
import { regenerateSummaryAction, submitActivityAction, type ActivityFormState } from "@/lib/activity/actions";

type Option = { id: string; label: string };

type Kind = "note" | "call" | "task";

const BUTTON =
  "btn btn-secondary btn-sm disabled:cursor-not-allowed disabled:opacity-60";
const FIELD = "field";

const LABELS: Record<Kind, string> = { note: "Add note", call: "Log a call", task: "Create follow-up task" };

function localInputValue(date: Date) {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function ActivityActions({
  subjectType,
  subjectId,
  contacts,
  owners,
  outcomes,
  defaultOwnerId,
  openKind,
  blockedReason,
}: {
  subjectType: string;
  subjectId: string;
  contacts: Option[];
  owners: Option[];
  outcomes: Option[];
  defaultOwnerId: string | null;
  openKind: Kind | null;
  /** Why the buttons are disabled for this person (signed out, no matching HubSpot owner). Null when they can write. */
  blockedReason: string | null;
}) {
  const router = useRouter();
  const [kind, setKind] = useState<Kind | null>(blockedReason ? null : openKind);

  useEffect(() => {
    if (blockedReason) return;
    const openNote = () => setKind("note");
    window.addEventListener(ADD_NOTE_EVENT, openNote);
    return () => window.removeEventListener(ADD_NOTE_EVENT, openNote);
  }, [blockedReason]);

  return (
    <div className="mb-4 flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        {(Object.keys(LABELS) as Kind[]).map((entry) => (
          <button
            key={entry}
            type="button"
            className={BUTTON}
            disabled={Boolean(blockedReason)}
            aria-expanded={kind === entry}
            onClick={() => setKind(kind === entry ? null : entry)}
          >
            {LABELS[entry]}
          </button>
        ))}
        {blockedReason ? <span className="text-xs text-muted">{blockedReason}</span> : null}
      </div>
      {kind ? (
        <ActivityForm
          key={kind}
          kind={kind}
          subjectType={subjectType}
          subjectId={subjectId}
          contacts={contacts}
          owners={owners}
          outcomes={outcomes}
          defaultOwnerId={defaultOwnerId}
          onSaved={() => router.refresh()}
          onClose={() => setKind(null)}
        />
      ) : null}
    </div>
  );
}

function ActivityForm({
  kind,
  subjectType,
  subjectId,
  contacts,
  owners,
  outcomes,
  defaultOwnerId,
  onSaved,
  onClose,
}: {
  kind: Kind;
  subjectType: string;
  subjectId: string;
  contacts: Option[];
  owners: Option[];
  outcomes: Option[];
  defaultOwnerId: string | null;
  onSaved: () => void;
  onClose: () => void;
}) {
  const [state, action, pending] = useActionState<ActivityFormState, FormData>(submitActivityAction, { status: "idle" });
  const [when, setWhen] = useState(() =>
    kind === "task" ? localInputValue(new Date(Date.now() + 2 * 86_400_000)) : localInputValue(new Date()),
  );
  const [clientError, setClientError] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const savedNonce = useRef<number | null>(null);

  useEffect(() => {
    if (state.status === "done" && savedNonce.current !== state.nonce) {
      savedNonce.current = state.nonce;
      onSaved();
    }
  }, [state, onSaved]);

  if (state.status === "done") {
    return (
      <div role="status" className="rounded-[14px] bg-cream p-4 text-sm text-heading">
        {state.message}{" "}
        {state.url ? (
          <a href={state.url} target="_blank" rel="noreferrer" className="underline">
            Open in HubSpot
          </a>
        ) : null}
        <button type="button" className="ml-3 text-muted underline" onClick={onClose}>
          Close
        </button>
      </div>
    );
  }

  return (
    <form
      ref={formRef}
      action={(data) => {
        // The browser knows the person's time zone. Send an exact instant, never a bare local time.
        setClientError(null);
        if (kind !== "note") {
          const parsed = new Date(when);
          if (Number.isNaN(parsed.getTime())) {
            setClientError(kind === "call" ? "Enter the date and time of the call." : "Choose a due date.");
            return;
          }
          data.set("at", parsed.toISOString());
        }
        action(data);
      }}
      className="grid gap-3 rounded-[14px] bg-cream p-5 md:grid-cols-2"
    >
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="subjectType" value={subjectType} />
      <input type="hidden" name="subjectId" value={subjectId} />
      <h4 className="font-display text-[1.375rem] leading-tight text-heading md:col-span-2">{LABELS[kind]}</h4>

      {kind === "task" ? (
        <label className="flex flex-col gap-1 text-sm md:col-span-2">
          <span className="font-medium text-heading">Task title</span>
          <input name="title" required maxLength={200} className={FIELD} />
        </label>
      ) : null}

      {kind === "call" ? (
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium text-heading">Outcome</span>
          <select name="outcome" required defaultValue="" className={FIELD}>
            <option value="" disabled>
              Choose an outcome
            </option>
            {outcomes.map((outcome) => (
              <option key={outcome.id} value={outcome.id}>
                {outcome.label}
              </option>
            ))}
          </select>
        </label>
      ) : null}

      {kind !== "note" ? (
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium text-heading">{kind === "call" ? "Date and time" : "Due date"}</span>
          <input
            type="datetime-local"
            required
            value={when}
            onChange={(event) => setWhen(event.target.value)}
            className={FIELD}
          />
        </label>
      ) : null}

      {kind === "task" ? (
        <>
          <label className="flex flex-col gap-1 text-sm">
            <span className="font-medium text-heading">Assignee</span>
            <select name="assignee" defaultValue={defaultOwnerId ?? ""} className={FIELD}>
              {owners.map((owner) => (
                <option key={owner.id} value={owner.id}>
                  {owner.label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm">
            <span className="font-medium text-heading">Priority</span>
            <select name="priority" defaultValue="MEDIUM" className={FIELD}>
              <option value="LOW">Low</option>
              <option value="MEDIUM">Medium</option>
              <option value="HIGH">High</option>
            </select>
          </label>
        </>
      ) : null}

      <label className="flex flex-col gap-1 text-sm">
        <span className="font-medium text-heading">Contact (optional)</span>
        <select name="contactId" defaultValue="" className={FIELD}>
          <option value="">No contact</option>
          {contacts.map((contact) => (
            <option key={contact.id} value={contact.id}>
              {contact.label}
            </option>
          ))}
        </select>
      </label>

      <label className="flex flex-col gap-1 text-sm md:col-span-2">
        <span className="font-medium text-heading">{kind === "note" ? "Note" : "Notes"}</span>
        <textarea name="text" rows={4} required={kind === "note"} maxLength={8000} className={FIELD} />
      </label>

      {clientError || state.status === "error" ? (
        <p role="alert" className="text-sm text-negative md:col-span-2">
          {clientError ?? (state.status === "error" ? state.message : "")}
        </p>
      ) : null}

      <div className="flex items-center gap-3 md:col-span-2">
        <button type="submit" className="btn btn-primary btn-sm disabled:cursor-not-allowed disabled:opacity-60" disabled={pending}>
          {pending ? "Saving to HubSpot…" : "Save to HubSpot"}
        </button>
        <button type="button" className="text-sm text-muted underline" onClick={onClose} disabled={pending}>
          Cancel
        </button>
        <span className="text-xs text-muted">Saved items are tagged “[Logged from ARK]”.</span>
      </div>
    </form>
  );
}

export function RegenerateSummaryButton({
  subjectType,
  subjectId,
  label = "Regenerate",
}: {
  subjectType: string;
  subjectId: string;
  label?: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        className={BUTTON}
        disabled={pending}
        onClick={() =>
          start(async () => {
            setError(null);
            const result = await regenerateSummaryAction(subjectType, subjectId);
            if (result.status === "error") setError(result.message);
            else router.refresh();
          })
        }
      >
        {pending ? "Working…" : label}
      </button>
      {error ? <span className="text-xs text-negative">{error}</span> : null}
    </span>
  );
}
