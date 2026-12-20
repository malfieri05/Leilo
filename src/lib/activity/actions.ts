"use server";

import { revalidatePath } from "next/cache";
import { saveCreatedActivity } from "@/lib/activity/sync";
import { loadCompanyContacts } from "@/lib/activity/queries";
import { generateSummary } from "@/lib/activity/summary";
import { isSubjectType, resolveSubject } from "@/lib/activity/subject";
import { activityWritesEnabled, createHubSpotActivity, type WriteKind } from "@/lib/activity/write";
import { currentWriter } from "@/lib/activity/writer";
import { getSessionUser } from "@/lib/auth/server";
import { ensureSchema, getSql, leiloOrganizationId } from "@/lib/db";
import { hubspotActivityRecordUrl } from "@/lib/hubspot-record-url";
import { geminiConfigured } from "@/lib/ask/prompt";

export type ActivityFormState =
  | { status: "idle" }
  | { status: "error"; message: string }
  | { status: "done"; message: string; url: string | null; nonce: number };

const PRIORITIES = ["LOW", "MEDIUM", "HIGH"] as const;
const text = (data: FormData, key: string) => String(data.get(key) ?? "").trim();

export async function submitActivityAction(_previous: ActivityFormState, data: FormData): Promise<ActivityFormState> {
  if (!activityWritesEnabled()) return { status: "error", message: "Writing to HubSpot is not turned on yet." };
  const kind = text(data, "kind") as WriteKind;
  if (kind !== "note" && kind !== "call" && kind !== "task") return { status: "error", message: "Choose note, call or task." };
  const subjectType = text(data, "subjectType");
  if (!isSubjectType(subjectType)) return { status: "error", message: "This page cannot take new activity." };

  const writer = await currentWriter();
  if (!writer.ok) return { status: "error", message: writer.reason };

  const sql = getSql();
  if (!sql) return { status: "error", message: "The database is not connected." };
  await ensureSchema();
  const organizationId = await leiloOrganizationId(sql);
  const subject = await resolveSubject(sql, organizationId, subjectType, text(data, "subjectId"));
  if (!subject?.hubspotId) return { status: "error", message: "This record has no HubSpot company to attach to." };

  const body = text(data, "text");
  if (body.length > 8000) return { status: "error", message: "Keep the text under 8,000 characters." };
  const contactId = text(data, "contactId") || null;
  if (contactId) {
    const contacts = await loadCompanyContacts(sql, organizationId, [subject.hubspotId]);
    if (!contacts.some((contact) => contact.id === contactId)) return { status: "error", message: "Pick a contact from the list." };
  }

  let at: string | null = null;
  let title: string | null = null;
  let outcomeId: string | null = null;
  let priority: (typeof PRIORITIES)[number] | null = null;
  let ownerId = writer.owner.id;

  if (kind === "note" && !body) return { status: "error", message: "Write the note first." };
  if (kind === "call") {
    const when = new Date(text(data, "at"));
    if (Number.isNaN(when.getTime())) return { status: "error", message: "Enter the date and time of the call." };
    if (when.getTime() > Date.now() + 10 * 60_000) return { status: "error", message: "A logged call cannot be in the future." };
    at = when.toISOString();
    outcomeId = text(data, "outcome") || null;
    if (!outcomeId) return { status: "error", message: "Choose the call outcome." };
  }
  if (kind === "task") {
    title = text(data, "title");
    if (!title) return { status: "error", message: "Give the task a title." };
    if (title.length > 200) return { status: "error", message: "Keep the task title under 200 characters." };
    const due = new Date(text(data, "at"));
    if (Number.isNaN(due.getTime())) return { status: "error", message: "Choose a due date." };
    at = due.toISOString();
    const priorityValue = text(data, "priority") as (typeof PRIORITIES)[number];
    priority = PRIORITIES.includes(priorityValue) ? priorityValue : "MEDIUM";
    const assignee = text(data, "assignee");
    if (assignee) {
      if (!writer.owners.some((entry) => entry.id === assignee)) return { status: "error", message: "Pick an assignee from the list." };
      ownerId = assignee;
    }
  }

  const result = await createHubSpotActivity({ kind, companyId: subject.hubspotId, contactId, ownerId, text: body, at, title, outcomeId, priority });
  if (!result.ok) return { status: "error", message: result.message };

  await saveCreatedActivity(sql, organizationId, {
    kind,
    id: result.id,
    occurredAt: result.occurredAt,
    ownerId,
    ownerName: writer.owners.find((entry) => entry.id === ownerId)?.name ?? null,
    companyId: subject.hubspotId,
    title,
    text: body,
    dueAt: kind === "task" ? at : null,
  });
  revalidatePath(`/${subjectType === "account" ? "accounts" : subjectType === "location" ? "locations" : "distributors"}/${subject.id}`);
  const label = kind === "note" ? "Note" : kind === "call" ? "Call" : "Task";
  return { status: "done", message: `${label} saved to HubSpot.`, url: hubspotActivityRecordUrl(kind, result.id), nonce: Date.now() };
}

export type SummaryActionState = { status: "idle" } | { status: "error"; message: string } | { status: "done" };

export async function regenerateSummaryAction(subjectType: string, subjectId: string): Promise<SummaryActionState> {
  if (!isSubjectType(subjectType)) return { status: "error", message: "This page has no summary." };
  const user = await getSessionUser();
  if (!user) return { status: "error", message: "Sign in to continue." };
  if (!geminiConfigured()) return { status: "error", message: "The AI key is not configured." };
  const sql = getSql();
  if (!sql) return { status: "error", message: "The database is not connected." };
  await ensureSchema();
  const organizationId = await leiloOrganizationId(sql);
  const subject = await resolveSubject(sql, organizationId, subjectType, subjectId);
  if (!subject) return { status: "error", message: "That record was not found." };
  const made = await generateSummary(sql, organizationId, subject);
  if (!made.ok) return { status: "error", message: made.message };
  revalidatePath(`/${subjectType === "account" ? "accounts" : subjectType === "location" ? "locations" : "distributors"}/${subject.id}`);
  return { status: "done" };
}
