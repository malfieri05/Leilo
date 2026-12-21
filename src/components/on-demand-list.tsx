"use client";

import { useEffect, useState } from "react";

type Loaded<T> = { ok: true; data: T } | { ok: false; message: string };

/**
 * Loads a list the first time it is wanted and keeps it while the page shows the same numbers.
 * `version` changes whenever the server recomputes the page, so an open list reloads with it and
 * never disagrees with the totals above it. `load` must be a stable function, such as a Server Action.
 */
export function useOnDemand<I, T>(version: string, input: I, wanted: boolean, load: (input: I) => Promise<Loaded<T>>) {
  const key = JSON.stringify(input);
  const [store, setStore] = useState<{ version: string; results: Record<string, Loaded<T>> }>({ version, results: {} });
  const [attempt, setAttempt] = useState(0);
  const current = store.version === version ? store.results[key] : undefined;
  const missing = wanted && !current;

  useEffect(() => {
    if (!missing) return;
    let cancelled = false;
    const save = (result: Loaded<T>) => {
      if (cancelled) return;
      setStore((prev) => ({
        version,
        results: { ...(prev.version === version ? prev.results : {}), [key]: result },
      }));
    };
    load(JSON.parse(key) as I)
      .then(save)
      .catch(() => save({ ok: false, message: "The list could not load." }));
    return () => {
      cancelled = true;
    };
  }, [attempt, key, load, missing, version]);

  function retry() {
    setStore({ version, results: {} });
    setAttempt((count) => count + 1);
  }

  return {
    data: current?.ok ? current.data : null,
    error: current && !current.ok ? current.message : null,
    retry,
  };
}

/** Placeholder rows while a list loads, or the reason it did not with a retry. */
export function ListPending({ noun, error, onRetry }: { noun: string; error: string | null; onRetry: () => void }) {
  if (error) {
    return (
      <p role="alert" className="mt-3 text-sm text-muted">
        {error}{" "}
        <button type="button" className="font-medium text-heading underline" onClick={onRetry}>
          Try again
        </button>
      </p>
    );
  }
  return (
    <div role="status" className="mt-3">
      <p className="text-sm text-muted">Loading {noun}…</p>
      <div className="mt-3 flex animate-pulse flex-col gap-2 motion-reduce:animate-none" aria-hidden>
        {Array.from({ length: 5 }, (_, index) => (
          <div key={index} className="h-9 rounded-[10px] bg-cream" />
        ))}
      </div>
    </div>
  );
}
