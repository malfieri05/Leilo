import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { stableId } from "@/lib/sources/fields";
import { sha256Hex } from "@/lib/sources/sha256";

const node = (text: string) => createHash("sha256").update(text).digest("hex");

test("sha256Hex matches Node's crypto for empty, short, block-edge, long and non-ASCII text", () => {
  const samples = ["", "a", "abc", "Leilo|Kava Bar|123 Main St", "é ü 日本 🍵", "x".repeat(10_000)];
  for (let length = 50; length <= 130; length += 1) samples.push("k".repeat(length));
  for (const sample of samples) assert.equal(sha256Hex(sample), node(sample), `length ${sample.length}`);
});

test("stableId keeps the ids already saved in the database", () => {
  const parts = ["KEHE", "2026-12-01", "Sprouts #123", "LEI-001"];
  assert.equal(stableId(parts), node(parts.join("|")).slice(0, 32));
});

test("random strings match Node's crypto", () => {
  let seed = 7;
  const next = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31);
  for (let round = 0; round < 300; round += 1) {
    const text = Array.from({ length: next() % 200 }, () => String.fromCodePoint(32 + (next() % 2000))).join("");
    assert.equal(sha256Hex(text), node(text));
  }
});
