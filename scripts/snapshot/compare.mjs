#!/usr/bin/env node
/**
 * Compare two saved snapshots value by value.
 *
 *   npm run snapshot:compare -- <before> <after> [--allow <regex>] [--show 5]
 *
 * Prints each item as "same" or with its differences, then the totals per group. Lists in any order compare as the
 * same when their rows have an id. --allow takes a regular expression of paths ("item name.path.to.value") whose
 * differences are expected; they are counted apart and do not fail the run. Fields that exist only in <after> are
 * listed as new, not as differences. Exits 1 when an unexpected difference is found.
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const args = process.argv.slice(2);
const option = (flag) => {
  const at = args.indexOf(flag);
  if (at < 0) return null;
  const [value] = args.splice(at, 2).slice(1);
  return value;
};
const allow = option("--allow");
const show = Number(option("--show") ?? 5);
const [before, after] = args;
if (!before || !after) {
  console.error("Usage: npm run snapshot:compare -- <before> <after> [--allow <regex>] [--show 5]");
  process.exit(1);
}
const folder = (name) => (existsSync(name) ? name : join(repo, "tmp-snapshots", name));
const allowed = allow ? new RegExp(allow) : null;

/** Rows with an id compare as a set; everything else in order. */
const normalize = (value) => {
  if (Array.isArray(value) && value[0] && typeof value[0] === "object" && "id" in value[0]) {
    return value.map(normalize).sort((a, b) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1));
  }
  if (Array.isArray(value)) return value.map(normalize);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, normalize(v)]));
  return value;
};

let unexpected = 0;
let expected = 0;
let values = 0;
const added = new Set();
for (const file of readdirSync(folder(before)).filter((f) => f.endsWith(".json")).sort()) {
  const afterFile = join(folder(after), file);
  const group = file.replace(/\.json$/, "");
  if (!existsSync(afterFile)) {
    console.log(`== ${group}: missing in ${after}`);
    unexpected += 1;
    continue;
  }
  const a = JSON.parse(readFileSync(join(folder(before), file), "utf8"));
  const b = JSON.parse(readFileSync(afterFile, "utf8"));
  let groupValues = 0;
  let groupDiff = 0;
  let groupExpected = 0;
  const lines = [];
  for (const item of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const diffs = [];
    const walk = (path, x, y) => {
      if (x && y && typeof x === "object" && typeof y === "object") {
        for (const key of new Set([...Object.keys(x), ...Object.keys(y)])) {
          if (!Array.isArray(x) && !(key in x)) {
            added.add(`${group}: ${path.replace(/\.\d+(?=\.|$)/g, "[]")}.${key}`);
            continue;
          }
          walk(`${path}.${key}`, x[key], y[key]);
        }
        return;
      }
      groupValues += 1;
      const same = x === y || (typeof x === "number" && typeof y === "number" && Math.abs(x - y) < 1e-6);
      if (!same) diffs.push(`${path}: ${JSON.stringify(x)} → ${JSON.stringify(y)}`);
    };
    if (a[item]?.err || b[item]?.err) lines.push(`  ${item}: ERROR ${a[item]?.err ?? ""} | ${b[item]?.err ?? ""}`);
    walk(item, normalize(a[item]), normalize(b[item]));
    const ok = diffs.filter((d) => allowed?.test(d));
    const bad = diffs.filter((d) => !allowed?.test(d));
    groupDiff += bad.length;
    groupExpected += ok.length;
    if (bad.length) lines.push(`  ${item}: ${bad.length} different\n${bad.slice(0, show).map((d) => `    ${d}`).join("\n")}`);
  }
  unexpected += groupDiff;
  expected += groupExpected;
  values += groupValues;
  console.log(`== ${group}: ${groupValues} values, ${groupDiff} different${groupExpected ? `, ${groupExpected} expected (--allow)` : ""}`);
  for (const line of lines) console.log(line);
}
console.log(`\nTotal: ${values} values compared, ${unexpected} different${allowed ? `, ${expected} expected differences` : ""}.`);
if (added.size) console.log(`New fields: ${[...added].slice(0, 20).join(", ")}${added.size > 20 ? ` and ${added.size - 20} more` : ""}`);
process.exit(unexpected ? 1 : 0);
