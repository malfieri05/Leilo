import { cache } from "react";
import { ensureSchema, getSql, hasDatabase, leiloOrganizationId } from "@/lib/db";
import type { HubSpotTicketStageDraft } from "@/lib/sources/types";

type Row = {
  external_id: string;
  stage_id: string;
  stage_label: string;
  stage_display_order: number;
  subject: string;
  description: string | null;
  priority: string | null;
  owner_id: string | null;
  owner_name: string | null;
  created_at: Date | null;
  closed_at: Date | null;
  is_closed: boolean;
};

export type CustomerServiceTicket = {
  id: string;
  subject: string;
  description: string | null;
  stageId: string;
  stageLabel: string;
  stageDisplayOrder: number;
  priority: string | null;
  ownerId: string | null;
  ownerName: string | null;
  createdAt: string | null;
  closedAt: string | null;
  isClosed: boolean;
};

export type CustomerServiceBoard = {
  state: "ready";
  pipeline: "dtc" | "b2b";
  pipelineLabel: string;
  stages: HubSpotTicketStageDraft[];
  tickets: CustomerServiceTicket[];
  hubspotSyncedAt: string | null;
  syncNote: string | null;
};

type OverviewResult =
  | { state: "no-database" }
  | { state: "error"; message: string }
  | CustomerServiceBoard
  | { state: "empty"; pipeline: "dtc" | "b2b"; message: string; hubspotSyncedAt: string | null; syncNote: string | null };

export const loadCustomerServiceBoard = cache(async (pipeline: "dtc" | "b2b"): Promise<OverviewResult> => {
  if (!hasDatabase()) return { state: "no-database" };
  try {
    await ensureSchema();
    const sql = getSql();
    if (!sql) return { state: "no-database" };
    const organizationId = await leiloOrganizationId(sql);
    const [pipelineRow, syncRow, ticketRows] = await Promise.all([
      sql`
        SELECT label, stages
        FROM hubspot_ticket_pipelines
        WHERE organization_id = ${organizationId} AND pipeline_kind = ${pipeline}
        ORDER BY updated_at DESC
        LIMIT 1
      `,
      sql`
        SELECT sr.finished_at, sr.message
        FROM sync_runs sr
        INNER JOIN source_connections sc ON sc.id = sr.connection_id
        WHERE sc.organization_id = ${organizationId}
          AND sc.source = 'hubspot'
          AND sc.partner = ''
          AND sr.status = 'ok'
        ORDER BY sr.finished_at DESC NULLS LAST
        LIMIT 1
      `,
      sql`
        SELECT
          external_id,
          stage_id,
          stage_label,
          stage_display_order,
          subject,
          description,
          priority,
          owner_id,
          owner_name,
          created_at,
          closed_at,
          is_closed
        FROM hubspot_tickets
        WHERE organization_id = ${organizationId} AND pipeline_kind = ${pipeline}
        ORDER BY stage_display_order ASC, created_at DESC NULLS LAST
      `,
    ]);

    const syncMeta = syncRow[0] as { finished_at: Date | null; message: string | null } | undefined;
    const hubspotSyncedAt = syncMeta?.finished_at?.toISOString() ?? null;
    const syncNote = ticketSyncNote(syncMeta?.message ?? null);
    if (!pipelineRow[0]) {
      return {
        state: "empty",
        pipeline,
        hubspotSyncedAt,
        syncNote,
        message: syncNote
          ? `Last HubSpot sync did not load tickets. ${syncNote}`
          : "No HubSpot ticket board yet. Sync HubSpot on Data Sources (the private app needs crm.objects.tickets.read; regenerate the token after adding scopes). Tickets sync at the start of the HubSpot run.",
      };
    }

    const pipelineMeta = pipelineRow[0] as { label: string; stages: unknown };
    const stages = normalizeStages(pipelineMeta.stages);
    const tickets: CustomerServiceTicket[] = (ticketRows as Row[]).map((row) => ({
      id: row.external_id,
      subject: row.subject,
      description: row.description,
      stageId: row.stage_id,
      stageLabel: row.stage_label,
      stageDisplayOrder: row.stage_display_order,
      priority: row.priority,
      ownerId: row.owner_id,
      ownerName: row.owner_name,
      createdAt: row.created_at?.toISOString() ?? null,
      closedAt: row.closed_at?.toISOString() ?? null,
      isClosed: row.is_closed,
    }));

    return {
      state: "ready",
      pipeline,
      pipelineLabel: pipelineMeta.label,
      stages,
      tickets,
      hubspotSyncedAt,
      syncNote,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Customer service data could not be loaded.";
    return { state: "error", message };
  }
});

function ticketSyncNote(message: string | null) {
  if (!message) return null;
  const ticketChunk = message.includes("HubSpot tickets:") ? message.slice(message.indexOf("HubSpot tickets:")) : null;
  if (ticketChunk) return ticketChunk.trim();
  if (/ticket (search|list) failed \(429\)/i.test(message)) return "HubSpot ticket list hit rate limits (429). Wait 1–2 minutes and sync again.";
  if (/ticket/i.test(message)) {
    const parts = message.split(".").filter((part) => /ticket/i.test(part));
    return parts.join(". ").trim() || null;
  }
  return null;
}

function normalizeStages(value: unknown): HubSpotTicketStageDraft[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => {
      if (!item || typeof item !== "object") return null;
      const row = item as Record<string, unknown>;
      const id = typeof row.id === "string" ? row.id : "";
      const label = typeof row.label === "string" ? row.label : "";
      const displayOrder = typeof row.displayOrder === "number" ? row.displayOrder : 0;
      const isClosed = row.isClosed === true;
      if (!id || !label) return null;
      return { id, label, displayOrder, isClosed };
    })
    .filter((item): item is HubSpotTicketStageDraft => item !== null)
    .sort((a, b) => a.displayOrder - b.displayOrder);
}
/**
 * Each ticket board's name for the tabs, null where the board has no pipeline yet (as `loadCustomerServiceBoard` would
 * show it). Reads the two names only, not every ticket.
 */
export async function loadCustomerServicePipelineLabels(): Promise<Record<"dtc" | "b2b", string | null>> {
  const labels: Record<"dtc" | "b2b", string | null> = { dtc: null, b2b: null };
  if (!hasDatabase()) return labels;
  try {
    await ensureSchema();
    const sql = getSql();
    if (!sql) return labels;
    const organizationId = await leiloOrganizationId(sql);
    const rows = (await sql`
      SELECT DISTINCT ON (pipeline_kind) pipeline_kind, label
      FROM hubspot_ticket_pipelines
      WHERE organization_id = ${organizationId} AND pipeline_kind IN ('dtc', 'b2b')
      ORDER BY pipeline_kind, updated_at DESC
    `) as { pipeline_kind: "dtc" | "b2b"; label: string }[];
    for (const row of rows) labels[row.pipeline_kind] = row.label;
    return labels;
  } catch {
    return labels;
  }
}
