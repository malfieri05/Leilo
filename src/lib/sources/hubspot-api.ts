export type HubSpotErrorContext = Record<string, string | string[] | undefined>;

export type HubSpotErrorItem = {
  message?: string;
  code?: string;
  context?: HubSpotErrorContext;
};

export type HubSpotErrorBody = {
  message?: string;
  category?: string;
  errors?: HubSpotErrorItem[];
  context?: HubSpotErrorContext;
};

/** Current HubSpot CRM version. Service keys are documented against this, not /crm/v3. */
export const HUBSPOT_CRM_VERSION = "2026-09";

export function hubspotAccessToken(raw = process.env.HUBSPOT_ACCESS_TOKEN) {
  return (raw ?? "").trim().replace(/^["']+|["']+$/g, "").trim();
}

export function hubspotAuthHeaders(token: string): HeadersInit {
  return { Authorization: `Bearer ${token}` };
}

export function hubspotObjectsUrl(object: string, suffix = "") {
  return `https://api.hubapi.com/crm/objects/${HUBSPOT_CRM_VERSION}/${object}${suffix}`;
}

export function hubspotAssociationsUrl(fromObject: string, toObject: string) {
  return `https://api.hubapi.com/crm/associations/${HUBSPOT_CRM_VERSION}/${fromObject}/${toObject}/batch/read`;
}

export function hubspotPipelinesUrl(object: string) {
  return `https://api.hubapi.com/crm/pipelines/${HUBSPOT_CRM_VERSION}/${object}`;
}

export function hubspotOwnersUrl() {
  return `https://api.hubapi.com/crm/owners/${HUBSPOT_CRM_VERSION}/?limit=500&archived=false`;
}

export const TICKET_CORE_PROPERTIES = [
  "subject",
  "hs_ticket_priority",
  "hs_pipeline",
  "hs_pipeline_stage",
  "hubspot_owner_id",
  "createdate",
] as const;

export const TICKET_OPTIONAL_PROPERTIES = ["content", "closed_date"] as const;

export const TICKET_SEARCH_PROPERTIES = [...TICKET_CORE_PROPERTIES, ...TICKET_OPTIONAL_PROPERTIES];

export const CONTACT_READ_PROPERTIES = ["firstname", "lastname", "email"] as const;

export async function readHubSpotError(response: Response): Promise<HubSpotErrorBody> {
  const text = await response.text();
  if (!text.trim()) return {};
  try {
    const parsed = JSON.parse(text) as HubSpotErrorBody;
    return parsed && typeof parsed === "object" ? parsed : { message: text.slice(0, 240) };
  } catch {
    return { message: text.slice(0, 240) };
  }
}

export function formatHubSpotFailure(label: string, status: number, body: HubSpotErrorBody): string {
  const detail = body.message?.trim();
  const base = detail ? `${label} (${status}): ${detail}` : `${label} (${status}).`;
  const scopes = missingScopesFrom(body);
  if (!scopes.length) return base;
  return `${base} Missing scopes: ${scopes.join(", ")}.`;
}

export function missingScopesFrom(body: HubSpotErrorBody): string[] {
  const values: string[] = [];
  collectScopes(body.context, values);
  for (const error of body.errors ?? []) collectScopes(error.context, values);
  return [...new Set(values)];
}

export function hubSpotErrorMentionsSensitive(body: HubSpotErrorBody): boolean {
  return JSON.stringify(body).toLowerCase().includes("sensitive");
}

export function contactReadForbiddenMessage(status: number, body: HubSpotErrorBody): string {
  const formatted = formatHubSpotFailure("HubSpot contacts request failed", status, body);
  if (missingScopesFrom(body).length) {
    return `${formatted} Regenerate the private app token after adding scopes.`;
  }
  if (hubSpotErrorMentionsSensitive(body)) {
    return `${formatted} Add crm.objects.contacts.sensitive.read.v2 and crm.objects.contacts.read on the private app, then regenerate the token.`;
  }
  return `${formatted} Add crm.objects.contacts.read on the private app and regenerate the token.`;
}

export function contactPropertiesWithoutEmail(requested: readonly string[]): string[] | null {
  if (!requested.includes("email")) return null;
  return requested.filter((name) => name !== "email");
}

export function propertiesAfterSearch400(
  requested: readonly string[],
  body: HubSpotErrorBody,
  fallbackOptional: readonly string[] = TICKET_OPTIONAL_PROPERTIES,
): string[] | null {
  const named = propertyNamesFromHubSpotError(body, requested);
  if (named.length) {
    const next = requested.filter((name) => !named.includes(name));
    if (next.length > 0 && next.length < requested.length) return [...next];
  }
  const optional = fallbackOptional.find((name) => requested.includes(name));
  if (!optional) return null;
  return requested.filter((name) => name !== optional);
}

const HUBSPOT_FETCH_ATTEMPTS = 8;

/** Retry HubSpot 429s. Search is limited per second; sleep between pages too. */
export async function hubspotFetchWithRetry(url: string, init: RequestInit, attempts = HUBSPOT_FETCH_ATTEMPTS) {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const response = await fetch(url, init);
    if (response.status !== 429) return response;
    const retryAfter = Number(response.headers.get("Retry-After") ?? 0);
    const waitMs = Math.min(retryAfter > 0 ? retryAfter * 1000 : 2000 + attempt * 750, 15_000);
    await new Promise<void>((resolve) => {
      setTimeout(resolve, waitMs);
    });
  }
  throw new Error("HubSpot request failed (429). Wait a minute and sync again.");
}

function propertyNamesFromHubSpotError(body: HubSpotErrorBody, requested: readonly string[]): string[] {
  const names: string[] = [];
  collectPropertyNames(body.context, names);
  for (const error of body.errors ?? []) collectPropertyNames(error.context, names);
  const prose = [body.message, ...(body.errors ?? []).map((error) => error.message)].filter(Boolean).join(" ");
  for (const name of requested) {
    if (new RegExp(`\\b${name}\\b`).test(prose)) names.push(name);
  }
  return [...new Set(names)].filter((name) => requested.includes(name));
}

function collectScopes(context: HubSpotErrorContext | undefined, into: string[]) {
  if (!context) return;
  for (const [key, value] of Object.entries(context)) {
    if (!/scope/i.test(key) || value == null) continue;
    const list = Array.isArray(value) ? value : [value];
    for (const item of list) {
      if (item) into.push(String(item));
    }
  }
}

function collectPropertyNames(context: HubSpotErrorContext | undefined, into: string[]) {
  if (!context) return;
  for (const [key, value] of Object.entries(context)) {
    if (!/property/i.test(key) || value == null) continue;
    const list = Array.isArray(value) ? value : [value];
    for (const item of list) {
      if (item) into.push(String(item));
    }
  }
}
