import { createHash } from "node:crypto";
import { google } from "@ai-sdk/google";
import { generateText } from "ai";
import type { Sql } from "@/lib/db";
import { loadActivityFeed, type ActivityItem } from "@/lib/activity/queries";
import type { Subject } from "@/lib/activity/subject";
import { ASK_MODEL, geminiConfigured } from "@/lib/ask/prompt";

/**
 * AI summary of a company's recent HubSpot activity. Generated on the server with the Gemini key, cached in our
 * own database, and never written to HubSpot.
 *
 * A summary is generated only when a user clicks Regenerate, or on first view when AI_SUMMARIES_AUTO=true.
 * It refreshes on its own only when there is new activity or a new order (the input hash changes).
 * With no activity there is no AI call: the page shows "No recent activity".
 */
export const SUMMARY_MODEL = ASK_MODEL;
export const SUMMARY_ACTIVITY_LIMIT = 25;

export function summariesAutoEnabled() {
  return process.env.AI_SUMMARIES_AUTO === "true" && geminiConfigured();
}

export type SummaryState =
  | { kind: "no-activity" }
  | { kind: "unavailable"; reason: string }
  | { kind: "none"; canGenerate: boolean }
  | { kind: "ready"; summary: string; generatedAt: string; stale: boolean };

function describe(item: ActivityItem) {
  const day = item.occurredAt.slice(0, 10);
  const where = item.companyName ? ` at ${item.companyName}` : "";
  const text = [item.title, item.body].filter(Boolean).join(": ").slice(0, 320);
  const status = item.status ? ` [${item.status}]` : "";
  return `${day} ${item.type}${status}${where}${item.owner ? ` by ${item.owner}` : ""}${text ? ` - ${text}` : ""}`;
}

/** The text sent to the model. Also what the cost estimate is measured on. */
export function summaryPrompt(subject: Subject, items: ActivityItem[]) {
  const facts = subject.facts;
  const orderLine = facts.lastOrder
    ? `Orders: last order ${facts.lastOrder}; ${facts.orders12m} orders and about $${facts.revenue12m} in the last 12 months.`
    : "Orders: none on record.";
  return [
    `Company: ${subject.name} (${subject.type}).`,
    orderLine,
    "Recent HubSpot activity, newest first:",
    ...items.map(describe),
  ].join("\n");
}

export const SUMMARY_SYSTEM =
  "You write two to three plain sentences for a sales team about one company's recent HubSpot activity. " +
  "Say who was contacted, what was discussed or decided, and what is open or overdue. Use only the facts given. " +
  "Do not invent names, dates, or numbers. No headings, bullets, or filler.";

function hashOf(subject: Subject, items: ActivityItem[]) {
  const key = [
    ...items.map((item) => `${item.type}:${item.id}:${item.occurredAt}:${item.status ?? ""}`),
    `last:${subject.facts.lastOrder ?? ""}`,
    `n12:${subject.facts.orders12m}`,
  ].join("|");
  return createHash("sha256").update(key).digest("hex").slice(0, 32);
}

async function cached(sql: Sql, organizationId: string, subject: Subject) {
  const rows = (await sql.query(
    `SELECT summary, input_hash, generated_at FROM activity_summaries
      WHERE organization_id = $1 AND subject_type = $2 AND subject_id = $3`,
    [organizationId, subject.type, subject.id],
  )) as { summary: string; input_hash: string; generated_at: Date | string }[];
  return rows[0] ?? null;
}

/** `feed` is the subject's activity, newest first, with at least SUMMARY_ACTIVITY_LIMIT items when there are that many. */
export async function loadSummaryState(
  sql: Sql,
  organizationId: string,
  subject: Subject,
  feed: ActivityItem[],
): Promise<SummaryState> {
  const items = feed.slice(0, SUMMARY_ACTIVITY_LIMIT);
  if (items.length === 0) return { kind: "no-activity" };
  const hash = hashOf(subject, items);
  const row = await cached(sql, organizationId, subject);
  const generatedAt = row ? new Date(row.generated_at).toISOString() : null;
  if (row && row.input_hash === hash) return { kind: "ready", summary: row.summary, generatedAt: generatedAt!, stale: false };
  if (!geminiConfigured()) {
    return row
      ? { kind: "ready", summary: row.summary, generatedAt: generatedAt!, stale: true }
      : { kind: "unavailable", reason: "GOOGLE_GENERATIVE_AI_API_KEY is not set." };
  }
  if (summariesAutoEnabled()) {
    const made = await generateSummary(sql, organizationId, subject);
    if (made.ok) return { kind: "ready", summary: made.summary, generatedAt: made.generatedAt, stale: false };
  }
  return row
    ? { kind: "ready", summary: row.summary, generatedAt: generatedAt!, stale: true }
    : { kind: "none", canGenerate: true };
}

export type GenerateResult =
  | { ok: true; summary: string; generatedAt: string }
  | { ok: false; message: string };

export async function generateSummary(sql: Sql, organizationId: string, subject: Subject): Promise<GenerateResult> {
  if (!geminiConfigured()) return { ok: false, message: "The AI key is not configured." };
  const feed = await loadActivityFeed(
    sql,
    organizationId,
    subject.companies.map((company) => company.hubspotId),
    SUMMARY_ACTIVITY_LIMIT,
  );
  if (feed.items.length === 0) return { ok: false, message: "No recent activity." };
  const hash = hashOf(subject, feed.items);
  try {
    const { text } = await generateText({
      model: google(SUMMARY_MODEL),
      system: SUMMARY_SYSTEM,
      prompt: summaryPrompt(subject, feed.items),
      maxOutputTokens: 220,
      temperature: 0.2,
    });
    const summary = text.trim();
    if (!summary) return { ok: false, message: "The AI returned an empty summary." };
    const saved = (await sql.query(
      `INSERT INTO activity_summaries (organization_id, subject_type, subject_id, summary, input_hash, model, generated_at)
       VALUES ($1, $2, $3, $4, $5, $6, now())
       ON CONFLICT (organization_id, subject_type, subject_id) DO UPDATE SET
         summary = EXCLUDED.summary, input_hash = EXCLUDED.input_hash, model = EXCLUDED.model, generated_at = now()
       RETURNING generated_at`,
      [organizationId, subject.type, subject.id, summary, hash, SUMMARY_MODEL],
    )) as { generated_at: Date | string }[];
    return { ok: true, summary, generatedAt: new Date(saved[0]!.generated_at).toISOString() };
  } catch {
    return { ok: false, message: "The summary could not be generated. Try again in a minute." };
  }
}
