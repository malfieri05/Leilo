import {
  TICKET_SEARCH_PROPERTIES,
  formatHubSpotFailure,
  hubspotAuthHeaders,
  hubspotObjectsUrl,
  hubspotOwnersUrl,
  hubspotPipelinesUrl,
  propertiesAfterSearch400,
  readHubSpotError,
} from "@/lib/sources/hubspot-api";
import { blankToNull } from "@/lib/sources/fields";
import type {
  HubSpotTicketDraft,
  HubSpotTicketPipelineDraft,
  HubSpotTicketStageDraft,
} from "@/lib/sources/types";
import { cursorObjectId, type HubSpotSyncState } from "@/lib/sources/hubspot-sync-cursor";

const MAX_TICKET_PROPERTY_DROPS = 8;

const MAX_TICKETS_PER_PIPELINE = 12_000;
const SEARCH_PAGE_LIMIT = 100;
const SEARCH_PAGE_DELAY_MS = Number(process.env.HUBSPOT_TICKET_SEARCH_DELAY_MS ?? 150);
const HUBSPOT_MAX_ATTEMPTS = 8;

type HubSpotPipelineResponse = {
  results?: {
    id: string;
    label: string;
    stages?: {
      id: string;
      label: string;
      displayOrder: number;
      metadata?: { isClosed?: string };
    }[];
  }[];
};

type HubSpotSearchResponse = {
  results?: { id: string; properties?: Record<string, string | null> }[];
  paging?: { next?: { after?: string } };
};

type HubSpotOwnersResponse = {
  results?: { id: string; email?: string; firstName?: string; lastName?: string }[];
};

export function pipelineKindFromLabel(label: string): "dtc" | "b2b" | null {
  const normalized = label.trim().toLowerCase();
  if (!normalized) return null;
  const forcedDtc = (process.env.HUBSPOT_TICKET_PIPELINE_DTC ?? "DTC Support").trim().toLowerCase();
  const forcedB2b = (process.env.HUBSPOT_TICKET_PIPELINE_B2B ?? "B2B Support").trim().toLowerCase();
  if (normalized === forcedDtc || normalized.includes("dtc")) return "dtc";
  if (normalized === forcedB2b || normalized.includes("b2b") || normalized.includes("btb")) return "b2b";
  return null;
}

export function formatTicketPriority(value: string | null | undefined): string | null {
  const raw = blankToNull(value);
  if (!raw) return null;
  const key = raw.toLowerCase();
  if (key === "high" || key === "urgent") return "High";
  if (key === "medium") return "Medium";
  if (key === "low") return "Low";
  return raw
    .replace(/_/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

export function openDurationLabel(createdAt: string | null, closedAt: string | null, now = new Date()): string {
  const start = parseHubSpotInstant(createdAt);
  if (!start) return "Open";
  const end = parseHubSpotInstant(closedAt) ?? now;
  const diffMs = Math.max(0, end.getTime() - start.getTime());
  const hours = Math.floor(diffMs / (1000 * 60 * 60));
  if (hours < 48) {
    if (hours <= 1) return "Open for 1 hour";
    return `Open for ${hours} hours`;
  }
  const days = Math.floor(hours / 24);
  if (days < 60) return days === 1 ? "Open for 1 day" : `Open for ${days} days`;
  const years = Math.floor(days / 365);
  if (years >= 1) return years === 1 ? "Open for 1 year" : `Open for ${years} years`;
  const months = Math.floor(days / 30);
  return months === 1 ? "Open for 1 month" : `Open for ${months} months`;
}

export async function pullHubSpotTickets(token: string): Promise<{
  tickets: HubSpotTicketDraft[];
  pipelines: HubSpotTicketPipelineDraft[];
  message: string;
  rowCount: number;
  warnings: string[];
}> {
  const pipelines = await listTicketPipelines(token);
  const tracked = pipelines.filter((pipeline) => pipelineKindFromLabel(pipeline.label));
  if (tracked.length === 0) {
    return {
      tickets: [],
      pipelines: [],
      message:
        "HubSpot ticket pipelines were read, but none matched DTC Support or B2B Support. Set HUBSPOT_TICKET_PIPELINE_DTC / HUBSPOT_TICKET_PIPELINE_B2B to your pipeline labels and sync again.",
      rowCount: 0,
      warnings: [],
    };
  }

  const owners = await listHubSpotOwners(token);
  const stageByPipeline = new Map<string, Map<string, HubSpotTicketStageDraft>>();
  const pipelineDrafts: HubSpotTicketPipelineDraft[] = [];

  for (const pipeline of tracked) {
    const kind = pipelineKindFromLabel(pipeline.label);
    if (!kind) continue;
    const stages = (pipeline.stages ?? [])
      .map((stage) => ({
        id: stage.id,
        label: stage.label,
        displayOrder: stage.displayOrder,
        isClosed: stage.metadata?.isClosed === "true",
      }))
      .sort((a, b) => a.displayOrder - b.displayOrder);
    pipelineDrafts.push({
      pipelineId: pipeline.id,
      label: pipeline.label,
      kind,
      stages,
    });
    stageByPipeline.set(
      pipeline.id,
      new Map(stages.map((stage) => [stage.id, stage])),
    );
  }

  const tickets: HubSpotTicketDraft[] = [];
  const limits: string[] = [];
  const warnings: string[] = [];
  const trackedIds = new Set(pipelineDrafts.map((pipeline) => pipeline.pipelineId));
  const pulled = await listTickets(token);
  if (pulled.rateLimited) {
    warnings.push(
      `HubSpot rate-limited ticket list after ${pulled.rows.length.toLocaleString()} tickets. Wait 1–2 minutes and sync HubSpot again.`,
    );
  }
  const keptByPipeline = new Map<string, number>();
  for (const row of pulled.rows) {
    const properties = row.properties ?? {};
    const pipelineId = properties.hs_pipeline ?? "";
    if (!trackedIds.has(pipelineId)) continue;
    const kept = keptByPipeline.get(pipelineId) ?? 0;
    if (kept >= MAX_TICKETS_PER_PIPELINE) continue;
    const pipeline = pipelineDrafts.find((item) => item.pipelineId === pipelineId);
    if (!pipeline) continue;
    const stages = stageByPipeline.get(pipeline.pipelineId) ?? new Map();
    const stageId = properties.hs_pipeline_stage ?? "";
    const stage = stages.get(stageId);
    if (!stage) continue;
    const ownerId = blankToNull(properties.hubspot_owner_id);
    const owner = ownerId ? (owners.get(ownerId) ?? null) : null;
    const createdAt = blankToNull(properties.createdate);
    const closedAt = blankToNull(properties.closed_date);
    const isClosed = stage.isClosed || Boolean(closedAt);
    tickets.push({
      externalId: row.id,
      pipelineId,
      pipelineKind: pipeline.kind,
      stageId: stage.id,
      stageLabel: stage.label,
      stageDisplayOrder: stage.displayOrder,
      subject: blankToNull(properties.subject) ?? `(Ticket ${row.id})`,
      description: blankToNull(properties.content),
      priority: formatTicketPriority(properties.hs_ticket_priority),
      ownerId,
      ownerName: owner,
      createdAt,
      closedAt,
      isClosed,
    });
    keptByPipeline.set(pipelineId, kept + 1);
  }
  for (const pipeline of pipelineDrafts) {
    if ((keptByPipeline.get(pipeline.pipelineId) ?? 0) >= MAX_TICKETS_PER_PIPELINE) {
      limits.push(`${pipeline.label} capped at ${MAX_TICKETS_PER_PIPELINE.toLocaleString()}`);
    }
  }

  const limitNote = limits.length ? ` ${limits.join(". ")}.` : "";
  const warnNote = warnings.length ? ` ${warnings.join(" ")}` : "";
  const pipelineNote = pipelineDrafts.map((p) => `${p.label} (${p.stages.length} stages)`).join(", ");
  return {
    tickets,
    pipelines: pipelineDrafts,
    rowCount: tickets.length,
    message: `HubSpot tickets: ${tickets.length.toLocaleString()} in ${pipelineNote}.${limitNote}${warnNote}`,
    warnings,
  };
}

export async function pullHubSpotTicketSlice(
  token: string,
  input: { state: HubSpotSyncState; deadlineMs: number },
): Promise<{
  tickets: HubSpotTicketDraft[];
  pipelines: HubSpotTicketPipelineDraft[];
  exhausted: boolean;
  lastObjectId: string;
}> {
  const pipelines = await listTicketPipelines(token);
  const tracked = pipelines.filter((pipeline) => pipelineKindFromLabel(pipeline.label));
  const owners = await listHubSpotOwners(token);
  const pipelineDrafts: HubSpotTicketPipelineDraft[] = [];
  const stageByPipeline = new Map<string, Map<string, HubSpotTicketStageDraft>>();
  for (const pipeline of tracked) {
    const kind = pipelineKindFromLabel(pipeline.label);
    if (!kind) continue;
    const stages = (pipeline.stages ?? [])
      .map((stage) => ({
        id: stage.id,
        label: stage.label,
        displayOrder: stage.displayOrder,
        isClosed: stage.metadata?.isClosed === "true",
      }))
      .sort((a, b) => a.displayOrder - b.displayOrder);
    pipelineDrafts.push({ pipelineId: pipeline.id, label: pipeline.label, kind, stages });
    stageByPipeline.set(pipeline.id, new Map(stages.map((stage) => [stage.id, stage])));
  }
  const modified =
    input.state.mode === "incremental" && input.state.watermark ? Date.parse(input.state.watermark) : null;
  const found = await searchTicketsUntil(token, cursorObjectId(input.state.lastObjectId), modified, input.deadlineMs);
  const trackedIds = new Set(pipelineDrafts.map((pipeline) => pipeline.pipelineId));
  const tickets: HubSpotTicketDraft[] = [];
  for (const row of found.rows) {
    const properties = row.properties ?? {};
    const pipelineId = properties.hs_pipeline ?? "";
    if (!trackedIds.has(pipelineId)) continue;
    const pipeline = pipelineDrafts.find((item) => item.pipelineId === pipelineId);
    const stage = pipeline ? stageByPipeline.get(pipeline.pipelineId)?.get(properties.hs_pipeline_stage ?? "") : undefined;
    if (!pipeline || !stage) continue;
    const ownerId = blankToNull(properties.hubspot_owner_id);
    tickets.push({
      externalId: row.id,
      pipelineId,
      pipelineKind: pipeline.kind,
      stageId: stage.id,
      stageLabel: stage.label,
      stageDisplayOrder: stage.displayOrder,
      subject: blankToNull(properties.subject) ?? `(Ticket ${row.id})`,
      description: blankToNull(properties.content),
      priority: formatTicketPriority(properties.hs_ticket_priority),
      ownerId,
      ownerName: ownerId ? (owners.get(ownerId) ?? null) : null,
      createdAt: blankToNull(properties.createdate),
      closedAt: blankToNull(properties.closed_date),
      isClosed: stage.isClosed || Boolean(blankToNull(properties.closed_date)),
    });
  }
  return {
    tickets,
    pipelines: pipelineDrafts,
    exhausted: found.exhausted,
    lastObjectId: found.lastId,
  };
}

async function listTicketPipelines(token: string) {
  const response = await hubspotFetch(hubspotPipelinesUrl("tickets"), {
    headers: hubspotAuthHeaders(token),
  });
  if (response.status === 401 || response.status === 403) {
    throw new Error(`HubSpot refused ticket pipelines (${response.status}). Add crm.objects.tickets.read on the private app.`);
  }
  if (!response.ok) throw new Error(`HubSpot ticket pipelines failed (${response.status}).`);
  const body = (await response.json()) as HubSpotPipelineResponse;
  return body.results ?? [];
}

async function listTickets(token: string) {
  const rows: NonNullable<HubSpotSearchResponse["results"]> = [];
  let after: string | null = null;
  let rateLimited = false;
  let properties: string[] = [...TICKET_SEARCH_PROPERTIES];
  let propertyDrops = 0;

  for (let page = 0; page < 200; page += 1) {
    const url = new URL(hubspotObjectsUrl("tickets"));
    url.searchParams.set("limit", String(SEARCH_PAGE_LIMIT));
    url.searchParams.set("properties", properties.join(","));
    url.searchParams.set("archived", "false");
    if (after) url.searchParams.set("after", after);

    let response: Response;
    try {
      response = await hubspotFetch(url.toString(), { headers: hubspotAuthHeaders(token) });
    } catch (error) {
      const message = error instanceof Error ? error.message : "HubSpot ticket list failed.";
      if (message.includes("429") && rows.length > 0) {
        rateLimited = true;
        break;
      }
      throw error;
    }
    if (response.status === 401 || response.status === 403) {
      const errorBody = await readHubSpotError(response);
      const formatted = formatHubSpotFailure("HubSpot refused ticket list", response.status, errorBody);
      throw new Error(`${formatted} Add crm.objects.tickets.read on the private app.`);
    }
    if (response.status === 400 && propertyDrops < MAX_TICKET_PROPERTY_DROPS) {
      const errorBody = await readHubSpotError(response);
      const next = propertiesAfterSearch400(properties, errorBody);
      if (next) {
        properties = next;
        propertyDrops += 1;
        page -= 1;
        continue;
      }
      throw new Error(formatHubSpotFailure("HubSpot ticket list failed", response.status, errorBody));
    }
    if (!response.ok) {
      if (response.status === 429) {
        rateLimited = true;
        break;
      }
      const errorBody = await readHubSpotError(response);
      throw new Error(formatHubSpotFailure("HubSpot ticket list failed", response.status, errorBody));
    }
    const body = (await response.json()) as HubSpotSearchResponse;
    const pageRows = body.results ?? [];
    rows.push(...pageRows);
    after = body.paging?.next?.after ?? null;
    if (!after || pageRows.length === 0) break;
    if (SEARCH_PAGE_DELAY_MS > 0) await sleep(SEARCH_PAGE_DELAY_MS);
  }

  return { rows, rateLimited };
}

async function searchTicketsUntil(token: string, startId: string, modifiedSinceMs: number | null, deadlineMs: number) {
  const rows: NonNullable<HubSpotSearchResponse["results"]> = [];
  let lastId = startId || "0";
  let properties: string[] = [...TICKET_SEARCH_PROPERTIES];
  let propertyDrops = 0;
  let exhausted = false;
  const filters: { propertyName: string; operator: string; value: string }[] = [];
  if (modifiedSinceMs != null && Number.isFinite(modifiedSinceMs)) {
    filters.push({ propertyName: "hs_lastmodifieddate", operator: "GTE", value: String(modifiedSinceMs) });
  }
  for (let page = 0; page < 400; page += 1) {
    if (Date.now() >= deadlineMs) break;
    if (page > 0 && SEARCH_PAGE_DELAY_MS > 0) await sleep(SEARCH_PAGE_DELAY_MS);
    const response = await hubspotFetch(hubspotObjectsUrl("tickets", "/search"), {
      method: "POST",
      headers: { ...hubspotAuthHeaders(token), "Content-Type": "application/json" },
      body: JSON.stringify({
        filterGroups: [{ filters: [...filters, { propertyName: "hs_object_id", operator: "GT", value: lastId }] }],
        sorts: [{ propertyName: "hs_object_id", direction: "ASCENDING" }],
        properties,
        limit: SEARCH_PAGE_LIMIT,
      }),
    });
    if (response.status === 401 || response.status === 403) {
      const errorBody = await readHubSpotError(response);
      throw new Error(formatHubSpotFailure("HubSpot refused the ticket search", response.status, errorBody));
    }
    if (response.status === 400 && propertyDrops < MAX_TICKET_PROPERTY_DROPS) {
      const errorBody = await readHubSpotError(response);
      const next = propertiesAfterSearch400(properties, errorBody);
      if (next) {
        properties = next;
        propertyDrops += 1;
        page -= 1;
        continue;
      }
      throw new Error(formatHubSpotFailure("HubSpot ticket search failed", response.status, errorBody));
    }
    if (!response.ok) {
      const errorBody = await readHubSpotError(response);
      throw new Error(formatHubSpotFailure("HubSpot ticket search failed", response.status, errorBody));
    }
    const body = (await response.json()) as HubSpotSearchResponse;
    const pageRows = body.results ?? [];
    if (pageRows.length === 0) {
      exhausted = true;
      break;
    }
    rows.push(...pageRows);
    const nextId = pageRows[pageRows.length - 1]?.id;
    if (!nextId || nextId === lastId) {
      exhausted = true;
      break;
    }
    lastId = nextId;
    if (rows.length >= 2000) break;
    if (pageRows.length < SEARCH_PAGE_LIMIT) {
      exhausted = true;
      break;
    }
  }
  return { rows, lastId, exhausted };
}

export async function listHubSpotOwners(token: string) {
  const map = new Map<string, string>();
  const response = await fetch(hubspotOwnersUrl(), {
    headers: hubspotAuthHeaders(token),
  });
  if (!response.ok) return map;
  const body = (await response.json()) as HubSpotOwnersResponse;
  for (const owner of body.results ?? []) {
    const name = [owner.firstName, owner.lastName].filter(Boolean).join(" ").trim() || owner.email || owner.id;
    map.set(String(owner.id), name);
  }
  return map;
}

function parseHubSpotInstant(value: string | null | undefined) {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

async function hubspotFetch(url: string, init: RequestInit) {
  for (let attempt = 0; attempt < HUBSPOT_MAX_ATTEMPTS; attempt += 1) {
    const response = await fetch(url, init);
    if (response.status !== 429) return response;
    const retryAfter = Number(response.headers.get("Retry-After") ?? 0);
    const waitMs = Math.min(retryAfter > 0 ? retryAfter * 1000 : 2000 + attempt * 750, 15_000);
    await sleep(waitMs);
  }
  throw new Error("HubSpot ticket list failed (429).");
}

function sleep(ms: number) {
  return new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });
}