/**
 * Read-only HubSpot reads for activity and contacts. Uses the sync (read) token only.
 * Every call here is a GET, a search, or a batch read. Nothing is created, changed or deleted in HubSpot.
 */
import {
  formatHubSpotFailure,
  hubspotAssociationsUrl,
  hubspotAuthHeaders,
  hubspotFetchWithRetry,
  hubspotObjectsUrl,
  hubspotOwnersUrl,
  readHubSpotError,
} from "@/lib/sources/hubspot-api";

export type ActivityType = "note" | "call" | "email" | "meeting" | "task";

export const ACTIVITY_TYPES: ActivityType[] = ["note", "call", "email", "meeting", "task"];

const OBJECT: Record<ActivityType, string> = {
  note: "notes",
  call: "calls",
  email: "emails",
  meeting: "meetings",
  task: "tasks",
};

const PROPERTIES: Record<ActivityType, string[]> = {
  note: ["hs_timestamp", "hs_note_body", "hubspot_owner_id"],
  call: ["hs_timestamp", "hs_call_title", "hs_call_body", "hs_call_disposition", "hs_call_direction", "hubspot_owner_id"],
  email: ["hs_timestamp", "hs_email_subject", "hs_email_text", "hs_email_direction", "hubspot_owner_id"],
  meeting: ["hs_timestamp", "hs_meeting_title", "hs_meeting_body", "hs_meeting_outcome", "hubspot_owner_id"],
  task: ["hs_timestamp", "hs_task_subject", "hs_task_body", "hs_task_status", "hs_task_priority", "hubspot_owner_id"],
};

export type RawActivity = {
  type: ActivityType;
  id: string;
  occurredAt: string;
  ownerId: string | null;
  title: string | null;
  body: string | null;
  status: string | null;
  direction: string | null;
  dueAt: string | null;
};

/** Standard HubSpot call outcome ids. HubSpot stores the id, not the label. */
export const CALL_OUTCOMES: { id: string; label: string }[] = [
  { id: "f240bbac-87c9-4f6e-bf70-924b57d47db7", label: "Connected" },
  { id: "9d9162e7-6cf3-4944-bf63-4dff82258764", label: "Busy" },
  { id: "a4c4c377-d246-4b32-a13b-75a56a4cd0ff", label: "Left live message" },
  { id: "b2cf5968-551e-4856-9783-52b3da59a7d0", label: "Left voicemail" },
  { id: "73a0d17f-1163-4015-bdd5-ec830791da20", label: "No answer" },
  { id: "17b47fee-58de-441e-a44c-c6300d46f273", label: "Wrong number" },
];

export function callOutcomeLabel(id: string | null | undefined) {
  if (!id) return null;
  return CALL_OUTCOMES.find((outcome) => outcome.id === id.toLowerCase())?.label ?? null;
}

export function previewText(html: string | null | undefined, max = 400) {
  const text = (html ?? "")
    .replace(/<\s*br\s*\/?>/gi, " ")
    .replace(/<\/(p|div|li|tr)>/gi, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
  if (text.length <= max) return text;
  // Do not cut an emoji (a two-part character) in half: Postgres rejects the leftover half in JSON.
  const cut = text.slice(0, max - 1).replace(/[\uD800-\uDBFF]$/, "");
  return `${cut.trimEnd()}…`;
}

function sleep(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

function headers(token: string) {
  return { ...hubspotAuthHeaders(token), "Content-Type": "application/json" };
}

export class ActivityScopeError extends Error {}

/**
 * Search one engagement type by time window (the search API returns at most 10,000 rows per query).
 * `modifiedSince` keeps incremental runs small. Returns null when the token lacks the read scope for the type.
 */
export async function searchActivities(
  token: string,
  type: ActivityType,
  from: Date,
  to: Date | null,
  modifiedSince: Date | null,
): Promise<RawActivity[]> {
  const out: RawActivity[] = [];
  let after: string | undefined;
  for (;;) {
    const filters: { propertyName: string; operator: string; value: string }[] = [
      { propertyName: "hs_timestamp", operator: "GTE", value: from.toISOString() },
    ];
    if (to) filters.push({ propertyName: "hs_timestamp", operator: "LT", value: to.toISOString() });
    if (modifiedSince) filters.push({ propertyName: "hs_lastmodifieddate", operator: "GTE", value: modifiedSince.toISOString() });
    const response = await hubspotFetchWithRetry(hubspotObjectsUrl(OBJECT[type], "/search"), {
      method: "POST",
      headers: headers(token),
      body: JSON.stringify({
        filterGroups: [{ filters }],
        properties: PROPERTIES[type],
        sorts: [{ propertyName: "hs_timestamp", direction: "DESCENDING" }],
        limit: 200,
        ...(after ? { after } : {}),
      }),
    });
    if (response.status === 403 || response.status === 401) {
      const body = await readHubSpotError(response);
      throw new ActivityScopeError(formatHubSpotFailure(`HubSpot refused the ${OBJECT[type]} read`, response.status, body));
    }
    if (!response.ok) {
      const body = await readHubSpotError(response);
      throw new Error(formatHubSpotFailure(`HubSpot ${OBJECT[type]} search failed`, response.status, body));
    }
    const body = (await response.json()) as {
      results?: { id: string; properties?: Record<string, string | null> }[];
      paging?: { next?: { after?: string } };
    };
    for (const row of body.results ?? []) {
      const p = row.properties ?? {};
      const stamp = p.hs_timestamp;
      if (!stamp) continue;
      out.push(toRaw(type, row.id, p, stamp));
    }
    after = body.paging?.next?.after;
    if (!after) break;
    await sleep(220);
  }
  return out;
}

function toRaw(type: ActivityType, id: string, p: Record<string, string | null>, stamp: string): RawActivity {
  const base = { type, id, occurredAt: stamp, ownerId: p.hubspot_owner_id || null, dueAt: null as string | null };
  switch (type) {
    case "note":
      return { ...base, title: null, body: p.hs_note_body ?? null, status: null, direction: null };
    case "call":
      return {
        ...base,
        title: p.hs_call_title ?? null,
        body: p.hs_call_body ?? null,
        status: callOutcomeLabel(p.hs_call_disposition),
        direction: p.hs_call_direction ?? null,
      };
    case "email":
      return { ...base, title: p.hs_email_subject ?? null, body: p.hs_email_text ?? null, status: null, direction: p.hs_email_direction ?? null };
    case "meeting":
      return { ...base, title: p.hs_meeting_title ?? null, body: p.hs_meeting_body ?? null, status: p.hs_meeting_outcome ?? null, direction: null };
    case "task":
      return { ...base, title: p.hs_task_subject ?? null, body: p.hs_task_body ?? null, status: p.hs_task_status ?? null, direction: null, dueAt: stamp };
  }
}

type AssociationRow = { from?: { id?: string | number }; to?: { toObjectId?: string | number; associationTypes?: { typeId?: number }[] }[] };

/** Batch association read. Returns target ids per source id, primary association first. */
export async function readAssociations(
  token: string,
  from: string,
  to: string,
  ids: string[],
  primaryTypeId?: number,
): Promise<Map<string, string[]>> {
  const result = new Map<string, string[]>();
  for (let index = 0; index < ids.length; index += 1000) {
    const group = ids.slice(index, index + 1000);
    const response = await hubspotFetchWithRetry(hubspotAssociationsUrl(from, to), {
      method: "POST",
      headers: headers(token),
      body: JSON.stringify({ inputs: group.map((id) => ({ id })) }),
    });
    if (!response.ok && response.status !== 207) {
      const body = await readHubSpotError(response);
      throw new Error(formatHubSpotFailure(`HubSpot ${from} to ${to} associations failed`, response.status, body));
    }
    const body = (await response.json()) as { results?: AssociationRow[] };
    for (const row of body.results ?? []) {
      const source = row.from?.id;
      if (source == null) continue;
      const targets = (row.to ?? []).map((target) => ({
        id: String(target.toObjectId),
        primary: primaryTypeId != null && (target.associationTypes ?? []).some((type) => type.typeId === primaryTypeId),
      }));
      targets.sort((a, b) => Number(b.primary) - Number(a.primary) || Number(a.id) - Number(b.id));
      result.set(String(source), targets.map((target) => target.id));
    }
    await sleep(120);
  }
  return result;
}

export type RawContact = {
  id: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  jobTitle: string | null;
};

/** Batch read of contact fields. Retries without email when the token lacks the sensitive-data scope. */
export async function readContactDetails(token: string, ids: string[]) {
  const out = new Map<string, RawContact>();
  let properties = ["firstname", "lastname", "email", "phone", "jobtitle"];
  let emailSkipped = false;
  for (let index = 0; index < ids.length; index += 100) {
    const group = ids.slice(index, index + 100);
    const call = () =>
      hubspotFetchWithRetry(hubspotObjectsUrl("contacts", "/batch/read"), {
        method: "POST",
        headers: headers(token),
        body: JSON.stringify({ properties, inputs: group.map((id) => ({ id })) }),
      });
    let response = await call();
    if (response.status === 403 && properties.includes("email")) {
      properties = properties.filter((name) => name !== "email");
      emailSkipped = true;
      response = await call();
    }
    if (!response.ok) {
      const body = await readHubSpotError(response);
      throw new Error(formatHubSpotFailure("HubSpot contacts request failed", response.status, body));
    }
    const body = (await response.json()) as { results?: { id: string; properties?: Record<string, string | null> }[] };
    for (const row of body.results ?? []) {
      const p = row.properties ?? {};
      const name = [p.firstname, p.lastname].filter(Boolean).join(" ").trim() || p.email || "";
      if (!name) continue;
      out.set(row.id, { id: row.id, fullName: name, email: p.email || null, phone: p.phone || null, jobTitle: p.jobtitle || null });
    }
    await sleep(120);
  }
  return { contacts: out, emailSkipped };
}

export type HubSpotOwner = { id: string; name: string; email: string | null };

let ownersCache: { at: number; owners: HubSpotOwner[] } | null = null;

/** Read-only list of HubSpot owners (name and email), cached for ten minutes. */
export async function readOwners(token: string): Promise<HubSpotOwner[]> {
  if (ownersCache && Date.now() - ownersCache.at < 10 * 60_000) return ownersCache.owners;
  const owners: HubSpotOwner[] = [];
  let after: string | undefined;
  for (let page = 0; page < 10; page += 1) {
    const url = new URL(hubspotOwnersUrl());
    if (after) url.searchParams.set("after", after);
    const response = await hubspotFetchWithRetry(url.toString(), { headers: hubspotAuthHeaders(token) });
    // A partial list would remove the owners it is missing from the saved copy, so a failed page fails the whole read.
    if (!response.ok) throw new Error(`HubSpot owners page ${page + 1} answered ${response.status}.`);
    const body = (await response.json()) as {
      results?: { id: string; firstName?: string; lastName?: string; email?: string }[];
      paging?: { next?: { after?: string } };
    };
    for (const owner of body.results ?? []) {
      const name = [owner.firstName, owner.lastName].filter(Boolean).join(" ").trim() || owner.email || owner.id;
      owners.push({ id: String(owner.id), name, email: owner.email?.toLowerCase() ?? null });
    }
    after = body.paging?.next?.after;
    if (!after) break;
  }
  if (after) throw new Error("HubSpot has more owners than this reads (10 pages).");
  if (owners.length) ownersCache = { at: Date.now(), owners };
  return owners;
}

/** Call outcomes from HubSpot when it lists them, else the standard set. */
export async function readCallOutcomes(token: string): Promise<{ id: string; label: string }[]> {
  return (await fetchCallOutcomes(token)) ?? CALL_OUTCOMES;
}

/** Call outcomes exactly as HubSpot lists them, or null when it does not answer with any. */
export async function fetchCallOutcomes(token: string): Promise<{ id: string; label: string }[] | null> {
  try {
    const response = await hubspotFetchWithRetry("https://api.hubapi.com/calls/v1/dispositions", {
      headers: hubspotAuthHeaders(token),
    });
    if (response.ok) {
      const body = (await response.json()) as { id?: string; label?: string }[];
      const mapped = body.filter((row) => row.id && row.label).map((row) => ({ id: String(row.id), label: String(row.label) }));
      if (mapped.length) return mapped;
    }
  } catch {
    /* Fall through to the standard set. */
  }
  return null;
}
