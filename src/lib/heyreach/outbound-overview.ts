import { ensureSchema, getSql, hasDatabase, leiloOrganizationId } from "@/lib/db";
import {
  loadHeyreachCampaignStats,
  loadHeyreachConversations,
  loadHeyreachOutboundSnapshot,
  type HeyreachConversation,
  type HeyreachOutboundSnapshot,
} from "@/lib/heyreach/client";
import { heyreachReplyFromPayload, type HeyreachReply } from "@/lib/heyreach/replies";

export type HeyreachOutboundOverview = {
  snapshot: HeyreachOutboundSnapshot;
  activeNames: string[];
  messagesSent14d: number;
  replies: HeyreachReply[];
  conversations: HeyreachConversation[];
  canReply: boolean;
};

export async function loadHeyreachOutboundOverview(): Promise<HeyreachOutboundOverview> {
  const snapshot = await loadHeyreachOutboundSnapshot();
  const end = new Date();
  const start = new Date(end.getTime() - 14 * 24 * 60 * 60 * 1000);
  const [stats, replies, conversations] = await Promise.all([
    snapshot.state === "ready" ? loadHeyreachCampaignStats(start.toISOString(), end.toISOString()) : Promise.resolve([]),
    recentReplies(),
    snapshot.state === "ready" ? loadHeyreachConversations() : Promise.resolve([]),
  ]);
  const activeNames = snapshot.state === "ready" ? snapshot.activeNames : [];
  return {
    snapshot,
    activeNames,
    messagesSent14d: stats.reduce((sum, row) => sum + row.messagesSent, 0),
    replies,
    conversations,
    canReply: process.env.HEYREACH_INBOX_REPLY === "true",
  };
}

async function recentReplies(): Promise<HeyreachReply[]> {
  if (!hasDatabase()) return [];
  const sql = getSql();
  if (!sql) return [];
  await ensureSchema();
  const organizationId = await leiloOrganizationId(sql);
  const rows = (await sql.query(
    `SELECT event_id, payload, received_at
     FROM heyreach_webhook_events
     WHERE organization_id = $1
       AND event_type ILIKE '%REPLY%'
       AND received_at >= now() - interval '14 days'
     ORDER BY received_at DESC
     LIMIT 30`,
    [organizationId],
  )) as { event_id: string; payload: Record<string, unknown>; received_at: string | Date }[];
  if (!Array.isArray(rows)) return [];
  return rows.map((row) =>
    heyreachReplyFromPayload(
      row.event_id,
      row.payload ?? {},
      row.received_at instanceof Date ? row.received_at.toISOString() : String(row.received_at ?? ""),
    ),
  );
}
