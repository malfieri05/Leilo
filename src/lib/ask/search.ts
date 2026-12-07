import { askCatalog, type AskTab } from "@/lib/ask/catalog";
import { LIVE_DATA_REFUSAL } from "@/lib/ask/prompt";

export type AskHit = { heading: string; excerpt: string };
export type AskSearch = {
  tabs: AskTab[];
  sections: AskHit[];
  liveData: boolean;
  brainMissing: boolean;
};

const STOP = new Set([
  "a",
  "an",
  "the",
  "is",
  "are",
  "was",
  "what",
  "where",
  "how",
  "do",
  "does",
  "did",
  "i",
  "we",
  "you",
  "me",
  "my",
  "our",
  "and",
  "or",
  "of",
  "for",
  "in",
  "on",
  "at",
  "it",
  "this",
  "that",
  "with",
  "from",
  "about",
  "can",
  "could",
  "should",
  "would",
  "please",
  "tell",
  "show",
  "find",
  "open",
  "go",
  "get",
  "need",
  "want",
  "difference",
  "between",
]);

const KEEP = new Set(["pod", "sku", "dsd", "pos", "ltl", "kehe", "unfi"]);

const LIVE = /\b(how much|how many|this month|this year|year to date|month to date|\bytd\b|\bmtd\b|total revenue|what did we sell)\b/i;

export function searchAsk(query: string, brain: string | null): AskSearch {
  const terms = queryTerms(query);
  const liveData = LIVE.test(query);
  if (terms.size === 0) {
    return { tabs: [], sections: [], liveData, brainMissing: !brain };
  }

  const tabs = askCatalog()
    .map((tab) => ({ tab, score: scoreText(`${tab.label} ${tab.href} ${tab.purpose}`, terms) }))
    .filter((row) => row.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map((row) => row.tab);

  const sections = brainHits(brain, terms);

  return { tabs, sections, liveData, brainMissing: !brain };
}

export function formatAskSearch(result: AskSearch): string {
  const lines: string[] = [];
  if (result.liveData) lines.push(LIVE_DATA_REFUSAL);
  for (const tab of result.tabs) {
    lines.push(`${tab.label}: ${tab.purpose} ${tab.href}`);
  }
  for (const section of result.sections) {
    if (lines.length) lines.push("");
    lines.push(section.heading);
    lines.push(section.excerpt);
  }
  if (!result.tabs.length && !result.sections.length) {
    lines.push(
      result.brainMissing
        ? "ARK Brain is not synced. Open /sources and run Sync on ARK Brain."
        : "Nothing matched. Try a tab name or a Brain term such as POD.",
    );
  }
  return lines.join("\n");
}

function queryTerms(query: string) {
  const terms = new Set<string>();
  const lowered = query.toLowerCase();
  if (lowered.includes("sales to")) terms.add("sales to");
  if (lowered.includes("sales through")) terms.add("sales through");
  if (lowered.includes("stock status") || /\bstock\b/.test(lowered)) terms.add("stock");
  for (const token of tokens(query)) {
    if (!STOP.has(token)) terms.add(token);
  }
  return terms;
}

function tokens(text: string) {
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length >= 3 || KEEP.has(token));
}

function scoreText(haystack: string, terms: Set<string>) {
  const hay = haystack.toLowerCase();
  let n = 0;
  for (const term of terms) {
    if (hay.includes(term)) n += term.includes(" ") ? 4 : 1;
  }
  return n;
}

function brainHits(brain: string | null, terms: Set<string>): AskHit[] {
  if (!brain) return [];
  const text = brain.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const hay = text.toLowerCase();
  const found: number[] = [];
  for (const term of terms) {
    let from = 0;
    while (from < hay.length && found.length < 12) {
      const index = indexOfTerm(hay, term, from);
      if (index < 0) break;
      found.push(index);
      from = index + Math.max(term.length, 1);
    }
  }
  found.sort((a, b) => a - b);
  const hits: AskHit[] = [];
  const picked: number[] = [];
  for (const index of found) {
    if (picked.some((prior) => Math.abs(prior - index) < 500)) continue;
    picked.push(index);
    hits.push({ heading: headingAt(text, index), excerpt: windowAt(text, index) });
    if (hits.length === 3) break;
  }
  return hits;
}

function indexOfTerm(hay: string, term: string, from: number) {
  if (term.includes(" ")) {
    const index = hay.indexOf(term, from);
    return index;
  }
  const slice = hay.slice(from);
  const match = slice.match(new RegExp(`\\b${term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`));
  return match?.index == null ? -1 : from + match.index;
}

function headingAt(text: string, index: number) {
  const start = text.lastIndexOf("\n", index - 1) + 1;
  const end = text.indexOf("\n", index);
  const line = text.slice(start, end < 0 ? text.length : end).replace(/^[#*\-•]+\s*/, "").trim();
  const title = line.split(":")[0]?.replace(/^#+\s*/, "").trim() ?? "";
  return title.slice(0, 80) || "ARK Brain";
}

function windowAt(text: string, index: number) {
  const start = Math.max(0, index - 160);
  const end = Math.min(text.length, index + 420);
  let slice = text.slice(start, end).replace(/\s+/g, " ").trim();
  if (start > 0) slice = `…${slice}`;
  if (end < text.length) slice = `${slice}…`;
  return slice;
}
