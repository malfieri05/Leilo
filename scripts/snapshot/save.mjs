#!/usr/bin/env node
/**
 * Save a snapshot of every number the app shows, to compare before and after a change.
 *
 *   npm run snapshot:save -- <name> [--ref <commit>] [--groups ov,ch] [--today 2026-12-21]
 *
 * Writes tmp-snapshots/<name>/<group>.json. With --ref, it runs the code of that commit (copied to a temp folder),
 * so old and new code can be snapshotted back to back on the same data. Reads the database in .env.local; it only
 * reads. See "Number snapshot" in CLAUDE.md.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const GROUPS = ["rr", "ov", "q", "ch", "fill", "dir", "rec", "xt", "gaps", "supply", "se"];

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, "../..");
const args = process.argv.slice(2);
const option = (flag) => {
  const at = args.indexOf(flag);
  if (at < 0) return null;
  const [value] = args.splice(at, 2).slice(1);
  return value;
};
const ref = option("--ref");
const only = option("--groups");
const today = option("--today");
const name = args[0];
if (!name || name.startsWith("-")) {
  console.error("Usage: npm run snapshot:save -- <name> [--ref <commit>] [--groups a,b] [--today YYYY-MM-DD]");
  process.exit(1);
}
const groups = only ? only.split(",").map((g) => g.trim()) : GROUPS;
for (const g of groups) if (!GROUPS.includes(g)) throw new Error(`Unknown group ${g}. Groups: ${GROUPS.join(", ")}`);

let root = repo;
if (ref) {
  const sha = execFileSync("git", ["rev-parse", "--short", ref], { cwd: repo, encoding: "utf8" }).trim();
  root = join(tmpdir(), "leilo-snapshot-code", sha);
  if (!existsSync(join(root, "package.json"))) {
    rmSync(root, { recursive: true, force: true });
    mkdirSync(root, { recursive: true });
    const tar = execFileSync("git", ["archive", "--format=tar", sha], { cwd: repo, maxBuffer: 1 << 30 });
    execFileSync("tar", ["-x"], { cwd: root, input: tar, maxBuffer: 1 << 30 });
    symlinkSync(join(repo, "node_modules"), join(root, "node_modules"), "junction");
  }
  console.log(`Code of ${ref} (${sha}) in ${root}`);
}

const outDir = join(repo, "tmp-snapshots", name);
mkdirSync(outDir, { recursive: true });
console.log(`Snapshot "${name}" started ${new Date().toISOString()}`);
let failed = 0;
for (const group of groups) {
  const run = spawnSync(
    "npx",
    ["--no-install", "tsx", `--env-file=${join(repo, ".env.local")}`, "-r", join(here, "hook.cjs"), join(here, "groups.cjs"), root, join(outDir, `${group}.json`), group],
    { cwd: root, stdio: "inherit", shell: process.platform === "win32", env: { ...process.env, ...(today ? { SNAPSHOT_TODAY: today } : {}) } },
  );
  if (run.status !== 0) failed += 1;
}
console.log(`Snapshot "${name}" finished ${new Date().toISOString()} in tmp-snapshots/${name}${failed ? `, ${failed} group(s) with errors` : ""}`);
process.exit(failed ? 1 : 0);
