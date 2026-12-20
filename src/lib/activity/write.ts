/**
 * The ONLY code that writes to HubSpot, and the ONLY code that reads HUBSPOT_ACTIVITY_WRITE_TOKEN.
 *
 * It can create exactly three kinds of records: a note, a call, or a task, each with its associations to one
 * company and optionally one contact, sent in the same create request. It cannot update, delete, merge or
 * list anything, and it cannot touch companies, contacts, deals, orders, properties or lists.
 *
 * Every request goes through `send`, which refuses anything except a POST to one of the three create URLs.
 * The sync (read) token is never imported here. `write.test.ts` fails the build if either rule is broken.
 */
import { APP_MARKER, WRITE_TOKEN_ENV } from "@/lib/activity/constants";
import { HUBSPOT_CRM_VERSION } from "@/lib/sources/hubspot-api";

export type WriteKind = "note" | "call" | "task";

const OBJECT: Record<WriteKind, string> = { note: "notes", call: "calls", task: "tasks" };

/** The complete list of HubSpot requests this app is allowed to make with the write token. */
export const ALLOWED_WRITE_REQUESTS: readonly { method: "POST"; url: string }[] = (
  Object.keys(OBJECT) as WriteKind[]
).map((kind) => ({ method: "POST" as const, url: `https://api.hubapi.com/crm/objects/${HUBSPOT_CRM_VERSION}/${OBJECT[kind]}` }));

/** HubSpot-defined association type ids from the engagement to a company or contact. */
const ASSOCIATION_TYPES: Record<WriteKind, { company: number; contact: number }> = {
  note: { company: 190, contact: 202 },
  call: { company: 182, contact: 194 },
  task: { company: 192, contact: 204 },
};

export function activityWriteToken() {
  return (process.env[WRITE_TOKEN_ENV] ?? "").trim().replace(/^["']+|["']+$/g, "").trim();
}

/** The Add note, Log a call and Create task buttons stay off until the write token exists. */
export function activityWritesEnabled() {
  return activityWriteToken().length > 0;
}

export type WriteInput = {
  kind: WriteKind;
  companyId: string;
  contactId?: string | null;
  ownerId: string;
  /** Note or call text, or task notes. The marker is added here. */
  text: string;
  /** Call: ISO time of the call. Task: ISO due time. Note: ignored (now). */
  at?: string | null;
  /** Task title. */
  title?: string | null;
  /** Call outcome id from HubSpot. */
  outcomeId?: string | null;
  /** Task priority. */
  priority?: "LOW" | "MEDIUM" | "HIGH" | null;
};

export type WriteResult = { ok: true; id: string; occurredAt: string } | { ok: false; message: string };

function escapeHtml(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export function withMarker(text: string) {
  const body = text.trim();
  return body ? `${body}\n\n${APP_MARKER}` : APP_MARKER;
}

function properties(input: WriteInput, now: Date) {
  const body = escapeHtml(withMarker(input.text)).replace(/\n/g, "<br>");
  switch (input.kind) {
    case "note":
      return { hs_timestamp: now.toISOString(), hs_note_body: body, hubspot_owner_id: input.ownerId };
    case "call":
      return {
        hs_timestamp: input.at || now.toISOString(),
        hs_call_title: "Call logged from ARK",
        hs_call_body: body,
        hs_call_direction: "OUTBOUND",
        hs_call_status: "COMPLETED",
        ...(input.outcomeId ? { hs_call_disposition: input.outcomeId } : {}),
        hubspot_owner_id: input.ownerId,
      };
    case "task":
      return {
        hs_timestamp: input.at || now.toISOString(),
        hs_task_subject: (input.title ?? "").trim(),
        hs_task_body: body,
        hs_task_status: "NOT_STARTED",
        hs_task_priority: input.priority ?? "MEDIUM",
        hs_task_type: "TODO",
        hubspot_owner_id: input.ownerId,
      };
  }
}

function associations(input: WriteInput) {
  const types = ASSOCIATION_TYPES[input.kind];
  const link = (id: string, typeId: number) => ({
    to: { id },
    types: [{ associationCategory: "HUBSPOT_DEFINED", associationTypeId: typeId }],
  });
  return [link(input.companyId, types.company), ...(input.contactId ? [link(input.contactId, types.contact)] : [])];
}

/** Single choke point for every write request. Anything not on the allow list throws before it leaves the server. */
async function send(method: string, url: string, token: string, body: unknown) {
  const allowed = ALLOWED_WRITE_REQUESTS.some((entry) => entry.method === method && entry.url === url);
  if (!allowed) throw new Error(`Blocked HubSpot write: ${method} ${url} is not an allowed request.`);
  return fetch(url, {
    method,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export async function createHubSpotActivity(input: WriteInput, now = new Date()): Promise<WriteResult> {
  const token = activityWriteToken();
  if (!token) return { ok: false, message: "HubSpot writing is not turned on yet." };
  if (!/^\d+$/.test(input.companyId) || !/^\d+$/.test(input.ownerId) || (input.contactId && !/^\d+$/.test(input.contactId))) {
    return { ok: false, message: "That company, contact or owner id is not valid." };
  }
  const url = `https://api.hubapi.com/crm/objects/${HUBSPOT_CRM_VERSION}/${OBJECT[input.kind]}`;
  let response: Response;
  try {
    response = await send("POST", url, token, { properties: properties(input, now), associations: associations(input) });
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("Blocked HubSpot write")) throw error;
    return { ok: false, message: "HubSpot could not be reached. Nothing was saved. Try again." };
  }
  if (!response.ok) {
    let detail = "";
    try {
      const body = (await response.json()) as { message?: string; context?: { requiredGranularScopes?: string[] } };
      const scopes = body.context?.requiredGranularScopes;
      detail = scopes?.length ? ` The HubSpot token needs one of these scopes: ${scopes.join(", ")}.` : body.message ? ` ${body.message}` : "";
    } catch {
      /* No body to read. */
    }
    if (response.status === 401 || response.status === 403) {
      return { ok: false, message: `HubSpot refused the request (${response.status}).${detail}` };
    }
    return { ok: false, message: `HubSpot rejected the ${input.kind} (${response.status}).${detail}` };
  }
  const created = (await response.json()) as { id?: string };
  if (!created.id) return { ok: false, message: "HubSpot did not return the new record id." };
  return { ok: true, id: String(created.id), occurredAt: String((properties(input, now) as { hs_timestamp: string }).hs_timestamp) };
}
