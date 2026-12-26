import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { test } from "node:test";

/**
 * Browser code ("use client" files and everything they import) must not reach the database driver or Node's crypto
 * library. Either one is bundled into the page's JavaScript (the Dec 26 audit found 200 KB and 430 KB of it on every
 * page). Put browser-safe helpers in a `*-model.ts` file and import that from components instead.
 */
const SRC = resolve(process.cwd(), "src");
const SERVER_ONLY = /^(node:)?crypto$|^@neondatabase\/|^pg$|^postgres$|^@\/lib\/db$/;

function files(dir: string, out: string[] = []) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) files(path, out);
    else if (/\.(tsx?|mjs|js)$/.test(name) && !/\.test\./.test(name)) out.push(path);
  }
  return out;
}

function resolveImport(from: string, spec: string) {
  let base: string;
  if (spec.startsWith("@/")) base = join(SRC, spec.slice(2));
  else if (spec.startsWith(".")) base = resolve(dirname(from), spec);
  else return null;
  for (const ext of ["", ".ts", ".tsx", ".js", ".mjs", "/index.ts", "/index.tsx"]) {
    const path = base + ext;
    if (existsSync(path) && statSync(path).isFile()) return path;
  }
  return null;
}

type Info = { deps: string[]; bad: string[]; server: boolean; client: boolean };
const seen = new Map<string, Info>();

function info(file: string): Info {
  const known = seen.get(file);
  if (known) return known;
  const text = readFileSync(file, "utf8");
  const deps: string[] = [];
  const bad: string[] = [];
  const pattern =
    /(?:^|\n)\s*(?:import|export)\s+(type\s+)?([^;]*?)\s+from\s+["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)|(?:^|\n)\s*import\s+["']([^"']+)["']/g;
  for (const match of text.matchAll(pattern)) {
    if (match[1]) continue; // `import type` is erased
    if (match[2] && /^\{\s*(type\s+[^,}]+,?\s*)+\}$/.test(match[2].trim())) continue; // only types
    const spec = match[3] ?? match[4] ?? match[5];
    if (SERVER_ONLY.test(spec)) bad.push(spec);
    const path = resolveImport(file, spec);
    if (path) deps.push(path);
  }
  const result = {
    deps,
    bad,
    server: /^\s*["']use server["']/.test(text),
    client: /^\s*["']use client["']/.test(text),
  };
  seen.set(file, result);
  return result;
}

test("browser code does not import the database or Node's crypto library", () => {
  const problems: string[] = [];
  for (const file of files(SRC)) {
    if (!info(file).client) continue;
    const previous = new Map<string, string | null>([[file, null]]);
    const queue = [file];
    while (queue.length) {
      const current = queue.shift()!;
      const current_ = info(current);
      if (current_.bad.length) {
        const chain: string[] = [];
        for (let step: string | null = current; step; step = previous.get(step) ?? null) chain.unshift(relative(SRC, step));
        problems.push(`${chain.join(" > ")} imports ${current_.bad.join(", ")}`);
        continue;
      }
      for (const dep of current_.deps) {
        // Server actions become a reference in the browser bundle, so their imports stay on the server.
        if (previous.has(dep) || info(dep).server) continue;
        previous.set(dep, current);
        queue.push(dep);
      }
    }
  }
  assert.deepEqual([...new Set(problems)], []);
});
