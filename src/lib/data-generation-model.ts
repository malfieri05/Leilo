/** The rules for publishing a data version, kept apart from the database so they can be tested. See data-generation.ts. */

/** A refresh that has not finished after this long is published anyway, so a broken refresh cannot freeze the data. */
export const MAX_BUILD_MS = 20 * 60_000;

export type GenerationState = {
  published: number;
  publishedAt: string | null;
  building: number | null;
  buildingSince: string | null;
};

/** The version a refresh loads: the one a sync started, or the published one after a deploy or a new day. */
export function refreshTarget(state: GenerationState): number {
  return state.building ?? state.published;
}

/** True when a version has been loading longer than MAX_BUILD_MS, or since a time that cannot be read. */
export function buildOverdue(state: GenerationState, now: number): boolean {
  if (state.building == null) return false;
  const since = Date.parse(state.buildingSince ?? "");
  return !Number.isFinite(since) || now - since > MAX_BUILD_MS;
}

/** Publish when every view loaded for the building version, or when it is overdue. Never with nothing building. */
export function shouldPublish(state: GenerationState, loadedAll: boolean, now: number): boolean {
  return state.building != null && (loadedAll || buildOverdue(state, now));
}
