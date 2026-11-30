const API_BASE = "https://api.heyreach.io";

export function heyreachApiKey(): string | null {
  const key = process.env.HEYREACH_API_KEY?.trim();
  return key || null;
}

async function heyreachRequest(path: string, init?: RequestInit) {
  const key = heyreachApiKey();
  if (!key) return null;
  const headers = new Headers(init?.headers);
  headers.set("X-API-KEY", key);
  if (init?.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  return fetch(`${API_BASE}${path}`, { ...init, headers, cache: "no-store" });
}

export async function checkHeyreachApiKey(): Promise<boolean> {
  const response = await heyreachRequest("/api/public/auth/CheckApiKey", { method: "GET" });
  return response?.ok === true;
}

type CampaignListResponse = {
  totalCount?: number | string;
  items?: Array<{
    name?: string;
    status?: string | null;
    progressStats?: {
      totalUsersInProgress?: number | string;
    };
  }>;
};

export type HeyreachOutboundSnapshot =
  | { state: "no-key" }
  | { state: "error"; message: string }
  | {
      state: "ready";
      totalCampaigns: number;
      activeCampaigns: number;
      activeNames: string[];
      leadsInProgress: number;
    };

export async function loadHeyreachOutboundSnapshot(): Promise<HeyreachOutboundSnapshot> {
  if (!heyreachApiKey()) return { state: "no-key" };
  try {
    const ok = await checkHeyreachApiKey();
    if (!ok) return { state: "error", message: "HeyReach rejected the API key." };

    const response = await heyreachRequest("/api/public/campaign/GetAll", {
      method: "POST",
      body: JSON.stringify({
        offset: 0,
        limit: 100,
        keyword: "",
        statuses: ["DRAFT", "IN_PROGRESS", "PAUSED", "FINISHED", "CANCELED", "FAILED", "STARTING", "SCHEDULED"],
        accountIds: [],
      }),
    });
    if (!response?.ok) {
      return { state: "error", message: `HeyReach campaigns request failed (${response?.status ?? "network"}).` };
    }
    const body = (await response.json()) as CampaignListResponse;
    const items = Array.isArray(body.items) ? body.items : [];
    const totalCampaigns = num(body.totalCount, items.length);
    const active = items.filter((item) => item.status === "IN_PROGRESS" || item.status === "STARTING");
    const activeCampaigns = active.length;
    const activeNames = active.map((item) => item.name?.trim() || "Untitled campaign");
    const leadsInProgress = items.reduce(
      (sum, item) => sum + num(item.progressStats?.totalUsersInProgress),
      0,
    );
    return { state: "ready", totalCampaigns, activeCampaigns, activeNames, leadsInProgress };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not reach HeyReach.";
    return { state: "error", message: message.slice(0, 200) };
  }
}

export type HeyreachCampaignStat = {
  id: number | null;
  name: string;
  status: string | null;
  messagesSent: number;
};

export async function loadHeyreachCampaignStats(startDate: string, endDate: string): Promise<HeyreachCampaignStat[]> {
  const response = await heyreachRequest("/api/public/stats/GetOverallStatsByCampaign", {
    method: "POST",
    body: JSON.stringify({
      accountIds: [],
      campaignIds: [],
      startDate,
      endDate,
    }),
  });
  if (!response?.ok) return [];
  const body = (await response.json()) as { overallStats?: unknown };
  return campaignStatsFromPayload(body.overallStats);
}

export function campaignStatsFromPayload(value: unknown): HeyreachCampaignStat[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => {
    const row = item && typeof item === "object" ? (item as Record<string, unknown>) : {};
    const messages = num(row.messagesSent) + num(row.inmailMessagesSent);
    return {
      id: typeof row.campaignId === "number" ? row.campaignId : null,
      name: typeof row.campaignName === "string" && row.campaignName.trim() ? row.campaignName.trim() : "Campaign",
      status: null,
      messagesSent: messages,
    };
  });
}

export type HeyreachConversation = {
  id: string;
  lead: string;
  preview: string;
  at: string | null;
  accountId: number | null;
};

export async function loadHeyreachConversations(): Promise<HeyreachConversation[]> {
  const response = await heyreachRequest("/api/public/inbox/GetConversationsV2", {
    method: "POST",
    body: JSON.stringify({
      filters: { linkedInAccountIds: [], campaignIds: [] },
      offset: 0,
      limit: 20,
    }),
  });
  if (!response?.ok) return [];
  const body = (await response.json()) as { items?: unknown };
  if (!Array.isArray(body.items)) return [];
  return body.items.map((item) => {
    const row = item && typeof item === "object" ? (item as Record<string, unknown>) : {};
    const profile = row.correspondentProfile && typeof row.correspondentProfile === "object"
      ? (row.correspondentProfile as Record<string, unknown>)
      : {};
    const lead = [profile.firstName, profile.lastName].filter((part) => typeof part === "string" && part).join(" ");
    return {
      id: typeof row.id === "string" ? row.id : "",
      lead: lead || "LinkedIn lead",
      preview: typeof row.lastMessageText === "string" ? row.lastMessageText : "",
      at: typeof row.lastMessageAt === "string" ? row.lastMessageAt : null,
      accountId: typeof row.linkedInAccountId === "number" ? row.linkedInAccountId : null,
    };
  }).filter((row) => row.id);
}

export async function sendHeyreachMessage(input: { conversationId: string; message: string; linkedInAccountId: number }) {
  const response = await heyreachRequest("/api/public/inbox/SendMessage", {
    method: "POST",
    body: JSON.stringify({
      conversationId: input.conversationId,
      message: input.message,
      subject: "",
      linkedInAccountId: input.linkedInAccountId,
    }),
  });
  return response?.ok === true;
}

function num(value: unknown, fallback = 0) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}