import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";

/**
 * A cached function's body does not see the version its caller chose (Next runs it in a clean context). If it reaches
 * dataGeneration() it reads the published version instead, so a refresh would save results that mix two versions.
 * Each such body must pass its own `generation` down (an inner `xFor(generation, ...)` call or `withGeneration`).
 *
 * This follows calls by function name across src, so it is approximate; dataGeneration() also refuses this outside
 * production at run time.
 */
describe("data versions inside shared results", () => {
  it("no cached function reaches dataGeneration() without passing its version down", () => {
    const root = join(process.cwd(), "src");
    const files = readdirSync(root, { recursive: true, encoding: "utf8" })
      .map((file) => file.replaceAll("\\", "/"))
      .filter((file) => /\.tsx?$/.test(file) && !file.endsWith(".test.ts"));
    const defs = new Map<string, { file: string; body: string }[]>();
    const start = /(?:^|\n)(?:export )?(?:async )?function (\w+)\s*(?:<[^>]*>)?\(|(?:^|\n)(?:export )?const (\w+)\s*=\s*(?:cache\()?(?:async )?(?:function\s*\w*)?\(/g;
    for (const file of files) {
      const source = readFileSync(join(root, file), "utf8");
      const starts = [...source.matchAll(start)].map((match) => [match[1] ?? match[2], match.index] as const);
      starts.forEach(([name, at], index) => {
        const body = source.slice(at, starts[index + 1]?.[1] ?? source.length);
        defs.set(name, [...(defs.get(name) ?? []), { file, body }]);
      });
    }
    // Calls made under withGeneration(...) see the right version.
    const calls = (body: string) =>
      new Set([...body.replace(/withGeneration\([\s\S]*?\)\)/g, "").matchAll(/\b(\w+)\s*\(/g)].map((match) => match[1]));
    const memo = new Map<string, string[] | null>();
    const reaches = (name: string, seen: Set<string>): string[] | null => {
      if (memo.has(name)) return memo.get(name)!;
      if (seen.has(name)) return null;
      seen.add(name);
      let path: string[] | null = null;
      for (const { body } of defs.get(name) ?? []) {
        if (name !== "dataGeneration" && /dataGeneration\(\)/.test(body)) path = [name];
        for (const callee of calls(body)) {
          if (path) break;
          if (callee === name || !defs.has(callee)) continue;
          const below = reaches(callee, seen);
          if (below) path = [name, ...below];
        }
        if (path) break;
      }
      seen.delete(name);
      memo.set(name, path);
      return path;
    };
    const problems: string[] = [];
    let checked = 0;
    for (const [name, list] of defs) {
      for (const { file, body } of list) {
        if (!/"use cache: remote"/.test(body.split("\n").slice(0, 8).join("\n"))) continue;
        checked += 1;
        for (const callee of calls(body)) {
          if (callee === name || !defs.has(callee)) continue;
          const path = reaches(callee, new Set([name]));
          if (path) {
            problems.push(`${file} ${name} -> ${path.join(" -> ")}`);
            break;
          }
        }
      }
    }
    assert.ok(checked >= 20, `found ${checked}`);
    assert.deepEqual(problems, []);
  });
});
