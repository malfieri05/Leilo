/*
 * Live page timer that runs inside a signed-in browser tab, so no session cookie is ever copied, pasted or printed.
 * Same pages and math as scripts/perf-live.mjs (which needs a cookie in the environment). How to use it:
 * docs/perf/README.md ("Timing the live site without a cookie").
 *
 * 1. Open https://ark-platform-weston-version.vercel.app/sources in a signed-in tab (any page of the site works).
 * 2. Paste this whole file into that tab's console (or run it with a browser tool's "run JavaScript" command).
 * 3. Start a run; it works in the background, so the command returns at once:
 *      arkLive.start()                                  // every page, 5 runs each
 *      arkLive.start({ runs: 3, pages: ["/sales"] })    // a few pages
 *      arkLive.start({ customRanges: true })            // first visits to a never-seen custom date range
 * 4. Check on it with `arkLive.status()`; when it says done, `arkLive.table()` returns the Markdown table.
 *
 * Each run downloads the whole page the way a browser's first request does, including every section that streams in
 * after the first screen ("done" = the slowest section has arrived; "first byte" = header and filters can show).
 * Run 1 of each page is the first visit (slow after a deploy or a sync if the page was not warmed); runs 2 to N are
 * cached visits. KB is the compressed download where the browser reports it.
 */
(() => {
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
    "/pod-gaps",
    "/retailer-map",
    "/distributors",
    "/stock-status",
    "/dsd-map",
    "/lead-gen",
    "/greenspoon",
    "/skus",
    "/spins",
    "/promo-calendar",
    "/order-tracking",
    "/customer-service",
    "/finance",
    "/goals",
    "/sources",
    "/locator",
    "/admin/users",
    "/admin/product-fit",
    "/admin/needs-attention",
    "/admin/data-issues",
  ];

  /** One detail page of each kind, looked up from the lists: [label, list page, link pattern]. */
  const DETAILS = [
    ["/accounts/<chain id>", "/chain-accounts", /href="(\/accounts\/[0-9a-f-]{36})"/],
    ["/accounts/<id>", "/accounts", /href="(\/accounts\/[0-9a-f-]{36})"/],
    ["/locations/<id>", "/accounts?level=locations", /href="(\/locations\/[0-9a-f-]{36})"/],
    ["/distributors/<id>", "/distributors", /href="(\/distributors\/[0-9a-f-]{36})"/],
  ];

  /** Custom ranges nobody has opened: a random past window, so the shared cache cannot have it. */
  function customRangePaths() {
    const day = 86_400_000;
    const end = new Date(Date.now() - (40 + Math.floor(Math.random() * 300)) * day);
    const start = new Date(end.getTime() - (20 + Math.floor(Math.random() * 60)) * day);
    const iso = (date) => date.toISOString().slice(0, 10);
    const query = `range=custom&from=${iso(start)}&to=${iso(end)}`;
    return ["/sales", "/sales/direct", "/sales/dsd", "/sales/kehe"].map((path) => `${path}?${query}`);
  }

  async function timePage(path) {
    const started = performance.now();
    const response = await fetch(path, { cache: "no-store", redirect: "manual", credentials: "same-origin" });
    const firstByte = performance.now() - started;
    if (response.type === "opaqueredirect" || (response.status >= 300 && response.status < 400)) {
      return { path, error: "redirected (signed out?)" };
    }
    let bytes = 0;
    const reader = response.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
    }
    const entry = performance.getEntriesByName(new URL(path, location.origin).href).pop();
    const encoded = entry?.encodedBodySize || 0;
    return {
      path,
      status: response.status,
      firstByte,
      done: performance.now() - started,
      kb: (encoded || bytes) / 1024,
      compressed: encoded > 0,
    };
  }

  function quantile(values, q) {
    const sorted = [...values].sort((a, b) => a - b);
    return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(q * sorted.length) - 1))];
  }

  const state = { running: false, done: 0, total: 0, results: new Map(), startedAt: null, finishedAt: null, label: "" };

  async function detailPaths() {
    const found = [];
    for (const [label, list, pattern] of DETAILS) {
      const html = await fetch(list, { credentials: "same-origin" }).then((response) => response.text());
      const match = html.match(pattern);
      if (match) found.push([label, match[1]]);
    }
    return found;
  }

  async function start({ runs = 5, pages = null, customRanges = false, details = !customRanges && pages === null, label = "" } = {}) {
    if (state.running) return "already running";
    state.running = true;
    state.results = new Map();
    state.startedAt = new Date().toISOString();
    state.finishedAt = null;
    state.label = label;
    (async () => {
      try {
        let list = customRanges ? customRangePaths().map((path) => [path.replace(/from=[^&]+&to=[^&]+/, "from=…&to=…"), path]) : (pages ?? PAGES).map((path) => [path, path]);
        if (details) list = [...list, ...(await detailPaths())];
        state.total = list.length * runs;
        state.done = 0;
        for (const [name] of list) state.results.set(name, []);
        // One page at a time, all its runs back to back: run 1 is the first visit, the rest are cached visits.
        for (const [name, path] of list) {
          for (let run = 0; run < runs; run += 1) {
            const result = await timePage(path).catch((error) => ({ path, error: String(error) }));
            state.results.get(name).push(result);
            state.done += 1;
          }
        }
      } finally {
        state.running = false;
        state.finishedAt = new Date().toISOString();
      }
    })();
    return `started ${state.startedAt}`;
  }

  function status() {
    return state.running ? `running ${state.done}/${state.total}` : `done ${state.done}/${state.total} at ${state.finishedAt}`;
  }

  function table() {
    const fmt = (value) => (value == null ? "-" : Math.round(value));
    const lines = [
      `Started ${state.startedAt}${state.label ? ` (${state.label})` : ""}. Milliseconds. Run 1 is the first visit; the rest are cached.`,
      "",
      "| Page | first byte p50 | done p50 | done p95 | run 1 done | KB | errors |",
      "|---|---:|---:|---:|---:|---:|---|",
    ];
    for (const [name, list] of state.results) {
      const ok = list.filter((result) => !result.error && result.status === 200);
      const errors = list.filter((result) => result.error || result.status !== 200);
      const cached = ok.slice(list[0] === ok[0] ? 1 : 0).map((result) => result.done);
      lines.push(
        `| ${name.replace(/[0-9a-f-]{36}/, "<id>")} | ${fmt(ok.length ? quantile(ok.map((r) => r.firstByte), 0.5) : null)} | ${fmt(
          cached.length ? quantile(cached, 0.5) : null,
        )} | ${fmt(cached.length ? quantile(cached, 0.95) : null)} | ${fmt(list[0]?.done)} | ${fmt(ok[0]?.kb)}${ok[0] && !ok[0].compressed ? " (raw)" : ""} | ${
          errors.map((result) => result.error ?? `HTTP ${result.status}`).join("; ") || ""
        } |`,
      );
    }
    return lines.join("\n");
  }

  window.arkLive = { start, status, table, state };
})();
