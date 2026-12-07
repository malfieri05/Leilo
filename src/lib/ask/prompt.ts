import { loadArkBrainBody } from "@/lib/sources/ark-brain/overview";
import { pageMetaFor } from "@/lib/page-meta";
import { askCatalog } from "@/lib/ask/catalog";
import type { UIMessage } from "ai";

/** Spoken when the question needs Neon/HubSpot numbers. Phase 1 has no data tools. */
export const LIVE_DATA_REFUSAL = "I cannot query live data yet.";

export const ASK_MODEL = "gemini-3.5-flash-lite";

export function geminiConfigured() {
  return Boolean(process.env.GOOGLE_GENERATIVE_AI_API_KEY?.trim());
}

export async function loadAskBrain(): Promise<string | null> {
  try {
    const body = await loadArkBrainBody();
    const text = body?.trim();
    return text ? text : null;
  } catch {
    return null;
  }
}

export function lastUserText(messages: UIMessage[]) {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (message.role !== "user") continue;
    const text = message.parts
      .filter((part): part is { type: "text"; text: string } => part.type === "text")
      .map((part) => part.text)
      .join(" ")
      .trim();
    if (text) return text;
  }
  return "";
}

export function safeAskPath(pathname: string) {
  if (!pathname.startsWith("/") || pathname.startsWith("//") || pathname.includes("\\")) return "/";
  const path = pathname.split("?")[0]?.split("#")[0] ?? "/";
  return path.length > 200 ? "/" : path;
}

export function askSystemPrompt(input: { search: string; pathname: string; liveData?: boolean }) {
  const path = safeAskPath(input.pathname);
  const page = pageMetaFor(path);
  const catalog = askCatalog()
    .map((tab) => `- ${tab.href} — ${tab.label}: ${tab.purpose}`)
    .join("\n");
  const live = input.liveData
    ? `The question asks for live numbers. Say exactly: ${LIVE_DATA_REFUSAL} Then link the matching tab. Do not invent figures.`
    : `This is a definition or navigation question. Answer from the excerpts. Do not say you cannot query live data.`;

  return [
    "You are Ask ARK for Leilo Sales HQ.",
    "Answer only from the retrieved Brain excerpts and the tab catalog.",
    "Cite a Brain heading or a tab path.",
    "Never invent dollars, counts, account lists, or SKU sales.",
    live,
    `Current page: ${path} (${page.title}). ${page.description}`,
    "",
    "Tab catalog:",
    catalog,
    "",
    "Retrieved from ARK Brain and tabs:",
    input.search,
  ].join("\n");
}
