export type HeyreachReply = {
  id: string;
  lead: string;
  campaign: string | null;
  message: string | null;
  receivedAt: string | null;
};

const LEAD_KEYS = ["lead_full_name", "leadName", "full_name", "fullName", "name"];
const CAMPAIGN_KEYS = ["campaign_name", "campaignName"];
const MESSAGE_KEYS = ["message", "last_message", "lastMessage", "text", "body"];

export function heyreachReplyFromPayload(id: string, payload: Record<string, unknown>, receivedAt: string | null): HeyreachReply {
  return {
    id,
    lead: firstString(payload, LEAD_KEYS) || "LinkedIn reply",
    campaign: firstString(payload, CAMPAIGN_KEYS),
    message: firstString(payload, MESSAGE_KEYS),
    receivedAt,
  };
}

function firstString(value: unknown, keys: string[]): string | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  for (const key of keys) {
    const found = record[key];
    if (typeof found === "string" && found.trim()) return found.trim();
  }
  for (const nested of Object.values(record)) {
    if (!nested || typeof nested !== "object" || Array.isArray(nested)) continue;
    const hit = firstString(nested, keys);
    if (hit) return hit;
  }
  return null;
}
