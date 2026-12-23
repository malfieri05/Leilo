#!/usr/bin/env node
/**
 * Times the key pages on the live site and saves the results to docs/perf/live-<UTC time>.md. Report only: it never
 * fails a deploy. Run it after a deploy:
 *
 *   ARK_PERF_COOKIE="<the Cookie header from a signed-in browser>" node scripts/perf-live.mjs
 *
 * Options (environment): ARK_PERF_URL (default: the production site), ARK_PERF_RUNS (default 5).
 *
 * Each run downloads the whole page the way a browser's first request does, including every section that streams in
 * after the first screen, so "done" is when the slowest section on the page has arrived. "first byte" is when the
 * header and filters can show. The cookie is read from the environment only and is never printed or saved.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const base = (process.env.ARK_PERF_URL || "https://ark-platform-weston-version.vercel.app").replace(/\/$/, "");
const runs = Math.max(1, Number(process.env.ARK_PERF_RUNS) || 5);
const cookie = process.env.ARK_PERF_COOKIE || "";

/** Every sidebar page, the common filters, and one detail page of each kind (ids are looked up from the lists). */
const PAGES = [
  "/my-accounts",
  "/sales",
  "/sales?range=mtd",
  "/sales?range=all",
  "/sales?region=california",
  "/sales?region=southeast",
  "/sales/direct",
  "/sales/dsd",
  "/sales/dsd?partner=alabev",
  "/sales/kehe",
  "/sales/unfi",
  "/accounts",
  "/accounts?level=locations",
  "/chain-accounts",
  "/reorder-radar",
  "/new-customers",
  "/retailer-map",
  "/distributors",
  "/stock-status",
  "/dsd-map",
  "/skus",
  "/spins",
  "/promo-calendar",
  "/order-tracking",
  "/customer-service",
  "/finance",
  "/sources",
  "/locator",
  "/admin/users",
  "/admin/needs-attention",
  "/admin/data-issues",
];

/** Pages that budget.md holds to the "under 500 KB" rule are measured on what the browser downloads (compressed). */
async function timePage(path) {
  const started = performance.now();
  const response = await fetch(base + path, {
    headers: { cookie, "accept-encoding": "gzip, br", "user-agent": "ark-perf-live" },
    redirect: "manual",
  });
  const firstByte = performance.now() - started;
  if (response.status >= 300 && response.status < 400) {
    return { path, error: `redirected to ${response.headers.get("location") ?? "?"} (is the cookie signed in?)` };
  }
  let bytes = 0;
  const reader = response.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
  }
  return { path, status: response.status, firstByte, done: performance.now() - started, kb: bytes / 1024 };
}

function quantile(values, q) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(q * sorted.length) - 1))];
}

async function detailPaths() {
  const found = [];
  for (const [list, pattern] of [
    ["/accounts", /href="(\/accounts\/[0-9a-f-]{36})"/],
    ["/accounts?level=locations", /href="(\/locations\/[0-9a-f-]{36})"/],
    ["/distributors", /href="(\/distributors\/[0-9a-f-]{36})"/],
  ]) {
    const html = await fetch(base + list, { headers: { cookie } }).then((response) => response.text());
    const match = html.match(pattern);
    if (match) found.push(match[1]);
  }
  return found;
}

async function main() {
  if (!cookie) {
    console.error("Set ARK_PERF_COOKIE to the Cookie header of a signed-in browser session. See the top of this file.");
    process.exit(1);
  }
  const pages = [...PAGES, ...(await detailPaths())];
  const results = new Map(pages.map((path) => [path, []]));
  // Run 1 may be a first visit after a deploy; later runs are cached visits. Both count in p95.
  for (let run = 0; run < runs; run += 1) {
    for (const path of pages) {
      const result = await timePage(path).catch((error) => ({ path, error: String(error) }));
      results.get(path).push(result);
      process.stdout.write(".");
    }
  }
  process.stdout.write("\n");

  const at = new Date().toISOString().replace(/:\d\d\.\d+Z$/, "Z");
  const lines = [
    `# Live page timing, ${at}`,
    "",
    `${base}, ${runs} runs per page, one page at a time. Milliseconds. Run 1 can be a first visit; the rest are cached.`,
    "",
    "| Page | first byte p50 | done p50 | done p95 | run 1 done | KB (compressed) | errors |",
    "|---|---:|---:|---:|---:|---:|---|",
  ];
  for (const [path, list] of results) {
    const ok = list.filter((result) => !result.error && result.status === 200);
    const errors = list.filter((result) => result.error || result.status !== 200);
    const done = ok.map((result) => result.done);
    const fmt = (value) => (value == null ? "-" : Math.round(value));
    lines.push(
      `| ${path.replace(/[0-9a-f-]{36}/, "<id>")} | ${fmt(ok.length ? quantile(ok.map((r) => r.firstByte), 0.5) : null)} | ${fmt(
        done.length ? quantile(done, 0.5) : null,
      )} | ${fmt(done.length ? quantile(done, 0.95) : null)} | ${fmt(list[0]?.done)} | ${fmt(ok[0]?.kb)} | ${
        errors.map((result) => result.error ?? `HTTP ${result.status}`).join("; ") || ""
      } |`,
    );
  }
  const dir = join(process.cwd(), "docs", "perf");
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `live-${at.replace(/:/g, "")}.md`);
  writeFileSync(file, `${lines.join("\n")}\n`);
  console.log(`Saved ${file}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
