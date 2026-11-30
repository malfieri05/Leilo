import { blankToNull } from "@/lib/sources/fields";
import type {
  HubSpotTicketDraft,
  HubSpotTicketPipelineDraft,
  HubSpotTicketStageDraft,
} from "@/lib/sources/types";

const TICKET_PROPERTIES = [
  "subject",
  "content",
  "hs_ticket_priority",
  "hs_pipeline",
  "hs_pipeline_stage",
  "hubspot_owner_id",
  "createdate",
  "closed_date",
];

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

  const owners = await listOwners(token);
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
  for (const pipeline of pipelineDrafts) {
    const stages = stageByPipeline.get(pipeline.pipelineId) ?? new Map();
    const pulled = await searchTicketsInPipeline(token, pipeline.pipelineId, MAX_TICKETS_PER_PIPELINE);
    if (pulled.rateLimited) {
      warnings.push(
        `${pipeline.label}: HubSpot rate-limited ticket search after ${pulled.rows.length.toLocaleString()} tickets. Wait 1–2 minutes and sync HubSpot again (tickets sync first now).`,
      );
    }
    if (pulled.truncated) {
      limits.push(`${pipeline.label} capped at ${MAX_TICKETS_PER_PIPELINE.toLocaleString()}`);
    }
    for (const row of pulled.rows) {
      const properties = row.properties ?? {};
      const pipelineId = properties.hs_pipeline ?? pipeline.pipelineId;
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
    }
    if (pulled.rateLimited) break;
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

async function listTicketPipelines(token: string) {
  const response = await hubspotFetch("https://api.hubapi.com/crm/v3/pipelines/tickets", {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (response.status === 401 || response.status === 403) {
    throw new Error(`HubSpot refused ticket pipelines (${response.status}). Add crm.objects.tickets.read on the private app.`);
  }
  if (!response.ok) throw new Error(`HubSpot ticket pipelines failed (${response.status}).`);
  const body = (await response.json()) as HubSpotPipelineResponse;
  return body.results ?? [];
}

async function searchTicketsInPipeline(token: string, pipelineId: string, maxRows: number) {
  const rows: NonNullable<HubSpotSearchResponse["results"]> = [];
  let after: string | undefined;
  let truncated = false;
  let rateLimited = false;

  for (let page = 0; page < 200; page += 1) {
    let response: Response;
    try {
      response = await hubspotFetch("https://api.hubapi.com/crm/v3/objects/tickets/search", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          filterGroups: [
            {
              filters: [{ propertyName: "hs_pipeline", operator: "EQ", value: pipelineId }],
            },
          ],
          properties: TICKET_PROPERTIES,
          sorts: [{ propertyName: "createdate", direction: "DESCENDING" }],
          limit: SEARCH_PAGE_LIMIT,
          after,
        }),
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "HubSpot ticket search failed.";
      if (message.includes("429") && rows.length > 0) {
        rateLimited = true;
        break;
      }
      throw error;
    }
    if (response.status === 401 || response.status === 403) {
      throw new Error(`HubSpot refused ticket search (${response.status}). Add crm.objects.tickets.read on the private app.`);
    }
    if (!response.ok) {
      if (response.status === 429) {
        rateLimited = true;
        break;
      }
      throw new Error(`HubSpot ticket search failed (${response.status}).`);
    }
    const body = (await response.json()) as HubSpotSearchResponse;
    const pageRows = body.results ?? [];
    rows.push(...pageRows);
    if (rows.length >= maxRows) {
      truncated = rows.length > maxRows;
      rows.length = maxRows;
      break;
    }
    after = body.paging?.next?.after;
    if (!after || pageRows.length === 0) break;
    if (SEARCH_PAGE_DELAY_MS > 0) await sleep(SEARCH_PAGE_DELAY_MS);
  }

  return { rows, truncated, rateLimited };
}

async function listOwners(token: string) {
  const map = new Map<string, string>();
  const response = await fetch("https://api.hubapi.com/crm/v3/owners/?limit=500&archived=false", {
    headers: { Authorization: `Bearer ${token}` },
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
  throw new Error("HubSpot ticket search failed (429).");
}

function sleep(ms: number) {
  return new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });
}