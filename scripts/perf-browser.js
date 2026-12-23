/*
 * In-browser page timer for the live site (the method in docs/perf/baseline.md).
 *
 * Paste into the console of a signed-in tab on the site, keep that window in front, then:
 *   await arkPerf.run(["/sales", "/accounts"], { runs: 5 })               // desktop 1440×900
 *   await arkPerf.run(["/sales"], { runs: 3, width: 390, height: 844 })   // phone
 * When a tool drives the tab (the window comes to the front only while a command runs), time one page per command,
 * so no run waits in the background.
 * Each page is loaded once first (not counted), then `runs` times in a frame. Per run it records, in ms from the start:
 *   ready  first screen ready: the main area has content and no loading placeholder inside the first screen
 *   stream the server finished sending the page (every streamed section has arrived)
 *   full   fully loaded: stream finished and no loading placeholder left anywhere on the page, except placeholders
 *          that are still there 8 s after the last change (lists that load only when opened); those are listed in `idle`
 * A run is thrown away and repeated when the window was hidden or not in front during it: Chrome then draws new frames
 * only about once a second, so the clock measures the browser, not the site (a Dec 23 run read 0.9 s on pages that
 * take 0.5 s). A run whose longest pause between frames (`gap`) is over 250 ms is thrown away too. Results: p50 and p95 per page
 * (with 5 runs, p95 is the slowest).
 */
(() => {
  const worker = new Worker(URL.createObjectURL(new Blob(["onmessage=e=>setTimeout(()=>postMessage(e.data[0]),e.data[1])"])));
  const waiting = {};
  let next = 0;
  worker.onmessage = (event) => {
    waiting[event.data]();
    delete waiting[event.data];
  };
  const sleep = (ms) => new Promise((resolve) => {
    const id = ++next;
    waiting[id] = resolve;
    worker.postMessage([id, ms]);
  });

  let gap = 0;
  let last = performance.now();
  const tick = (now) => {
    gap = Math.max(gap, now - last);
    last = now;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);

  const box = document.createElement("div");
  box.style.cssText = "position:fixed;inset:0;z-index:2147483647;background:#777;overflow:hidden";
  document.body.appendChild(box);
  const frame = document.createElement("iframe");
  box.appendChild(frame);

  const pulses = (main, height, onlyFirstScreen) =>
    [...main.querySelectorAll(".animate-pulse,[aria-busy=true]")].filter((element) => {
      const box = element.getBoundingClientRect();
      if (box.height <= 0 || element.closest("details:not([open])")) return false;
      return !onlyFirstScreen || (box.top < height && box.bottom > 0);
    });

  async function once(url, width, height) {
    frame.style.cssText = `border:0;position:absolute;left:0;top:0;width:${width}px;height:${height}px`;
    frame.src = "about:blank";
    await sleep(150);
    gap = 0;
    last = performance.now();
    let slowed = document.hidden;
    const start = performance.now();
    frame.src = url;
    let ready = null;
    let stream = null;
    let full = null;
    let count = -1;
    let changed = 0;
    let idle = [];
    for (;;) {
      await sleep(20);
      const elapsed = Math.round(performance.now() - start);
      slowed = slowed || document.hidden || !document.hasFocus();
      if (elapsed > 45_000) break;
      let main;
      try {
        main = frame.contentDocument?.querySelector("#main");
      } catch {
        main = null;
      }
      if (!main || main.innerText.length < 200) continue;
      if (ready === null && pulses(main, height, true).length === 0) ready = elapsed;
      if (stream === null) {
        const nav = frame.contentWindow.performance.getEntriesByType("navigation")[0];
        if (nav && nav.responseEnd > 0) stream = Math.round(nav.responseEnd);
      }
      const left = pulses(main, height, false);
      if (left.length !== count) {
        count = left.length;
        changed = elapsed;
      }
      if (ready !== null && stream !== null && elapsed - changed > 8_000) {
        full = Math.max(stream, changed, ready);
        idle = left.map((element) => (element.closest("section,[id]")?.id || element.parentElement?.innerText || "").slice(0, 40));
        break;
      }
      if (ready !== null && stream !== null && count === 0) {
        full = Math.max(stream, changed, ready);
        break;
      }
    }
    const longest = Math.round(gap);
    return { ready: ready ?? 45_000, stream: stream ?? 45_000, full: full ?? 45_000, idle, slowed: slowed || longest > 250, gap: longest };
  }

  async function timed(url, width, height) {
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const result = await once(url, width, height);
      if (!result.slowed) return result;
      while (document.hidden || !document.hasFocus()) await sleep(1000);
    }
    return null;
  }

  const pick = (values, share) => {
    const sorted = values.filter((value) => value != null).sort((a, b) => a - b);
    return sorted[Math.min(sorted.length - 1, Math.ceil(share * sorted.length) - 1)];
  };

  async function run(pages, { runs = 5, width = 1440, height = 900, warm = true } = {}) {
    const results = {};
    for (const page of pages) {
      const first = warm ? await timed(page, width, height) : null;
      const list = [];
      for (let index = 0; index < runs; index += 1) list.push(await timed(page, width, height));
      const ok = list.filter(Boolean);
      const stat = (key) => [pick(ok.map((run) => run[key]), 0.5), pick(ok.map((run) => run[key]), 0.95)];
      results[page] = {
        first,
        ready: stat("ready"),
        stream: stat("stream"),
        full: stat("full"),
        idle: ok[0]?.idle ?? [],
        runs: ok.map((run) => [run.ready, run.stream, run.full, run.gap]),
      };
      window.arkPerf.last = results;
    }
    return results;
  }

  window.arkPerf = { run, once: timed, last: null };
})();
