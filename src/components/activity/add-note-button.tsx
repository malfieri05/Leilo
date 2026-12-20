"use client";

/** Fired by the page header's Add note button. The Activity panel opens its note form when it hears it. */
export const ADD_NOTE_EVENT = "ark:add-note";

export function AddNoteButton() {
  return (
    <button
      type="button"
      className="btn btn-secondary btn-sm"
      onClick={() => {
        window.dispatchEvent(new Event(ADD_NOTE_EVENT));
        document.getElementById("activity")?.scrollIntoView({ behavior: "smooth", block: "start" });
      }}
    >
      Add note
    </button>
  );
}
