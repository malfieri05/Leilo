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
    const activeCampaigns = items.filter((item) => item.status === "IN_PROGRESS" || item.status === "STARTING").length;
    const leadsInProgress = items.reduce(
      (sum, item) => sum + num(item.progressStats?.totalUsersInProgress),
      0,
    );
    return { state: "ready", totalCampaigns, activeCampaigns, leadsInProgress };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not reach HeyReach.";
    return { state: "error", message: message.slice(0, 200) };
  }
}

function num(value: unknown, fallback = 0) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}