import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { ALLOWED_WRITE_REQUESTS, createHubSpotActivity, withMarker, type WriteInput } from "@/lib/activity/write";
import { APP_MARKER, WRITE_TOKEN_ENV } from "@/lib/activity/constants";

const SRC = path.resolve(process.cwd(), "src");

function sourceFiles(dir = SRC, out: string[] = []) {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) sourceFiles(full, out);
    else if (/\.(ts|tsx)$/.test(name) && !/\.test\.(ts|tsx)$/.test(name)) out.push(full);
  }
  return out;
}

const rel = (file: string) => path.relative(SRC, file).replaceAll("\\", "/");

describe("HubSpot write token: runtime", () => {
  const realFetch = globalThis.fetch;
  const calls: { url: string; method: string; auth: string; body: Record<string, unknown> }[] = [];
  beforeEach(() => {
    calls.length = 0;
    process.env[WRITE_TOKEN_ENV] = "write-token-123";
    process.env.HUBSPOT_ACCESS_TOKEN = "read-token-456";
    globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
      calls.push({
        url: String(url),
        method: String(init?.method),
        auth: String((init?.headers as Record<string, string>).Authorization),
        body: JSON.parse(String(init?.body)),
      });
      return new Response(JSON.stringify({ id: "999" }), { status: 201 });
    }) as typeof fetch;
  });
  afterEach(() => {
    globalThis.fetch = realFetch;
    delete process.env[WRITE_TOKEN_ENV];
  });

  const base: Omit<WriteInput, "kind"> = { companyId: "111", contactId: "222", ownerId: "333", text: "Spoke with the buyer", title: "Follow up" };

  it("only allows a POST to the note, call and task create URLs", () => {
    assert.deepEqual(
      ALLOWED_WRITE_REQUESTS.map((entry) => entry.url.split("/").at(-1)),
      ["notes", "calls", "tasks"],
    );
    assert.ok(ALLOWED_WRITE_REQUESTS.every((entry) => entry.method === "POST"));
  });

  it("creates notes, calls and tasks with the write token only, marked and associated", async () => {
    for (const kind of ["note", "call", "task"] as const) {
      const result = await createHubSpotActivity({ ...base, kind });
      assert.equal(result.ok, true);
    }
    assert.equal(calls.length, 3);
    for (const call of calls) {
      assert.equal(call.method, "POST");
      assert.ok(ALLOWED_WRITE_REQUESTS.some((entry) => entry.url === call.url));
      assert.equal(call.auth, "Bearer write-token-123");
      assert.ok(!call.auth.includes("read-token-456"));
      const props = call.body.properties as Record<string, string>;
      assert.ok(Object.values(props).some((value) => String(value).includes(APP_MARKER)));
      const targets = (call.body.associations as { to: { id: string } }[]).map((entry) => entry.to.id);
      assert.deepEqual(targets, ["111", "222"]);
    }
  });

  it("refuses to write without the write token, even when the read token exists", async () => {
    delete process.env[WRITE_TOKEN_ENV];
    const result = await createHubSpotActivity({ ...base, kind: "note" });
    assert.equal(result.ok, false);
    assert.equal(calls.length, 0);
  });

  it("rejects ids that are not numeric before calling HubSpot", async () => {
    const result = await createHubSpotActivity({ ...base, kind: "note", companyId: "../companies/1" });
    assert.equal(result.ok, false);
    assert.equal(calls.length, 0);
  });

  it("adds the marker once", () => {
    assert.equal(withMarker("Hi"), `Hi\n\n${APP_MARKER}`);
    assert.equal(withMarker("  "), APP_MARKER);
  });
});

describe("HubSpot write token: source rules (fails the build when broken)", () => {
  const files = sourceFiles().map((file) => ({ file: rel(file), text: readFileSync(file, "utf8") }));

  it("reads the write token only in constants.ts and write.ts", () => {
    const users = files.filter((entry) => entry.text.includes(WRITE_TOKEN_ENV) || /\bactivityWriteToken\b/.test(entry.text));
    assert.deepEqual(users.map((entry) => entry.file).sort(), ["lib/activity/constants.ts", "lib/activity/write.ts"]);
  });

  it("never lets the write module touch the read token", () => {
    const write = files.find((entry) => entry.file === "lib/activity/write.ts")!;
    assert.ok(!/HUBSPOT_ACCESS_TOKEN|hubspotAccessToken/.test(write.text));
  });

  it("has no other code that creates, updates or deletes HubSpot records", () => {
    const hubspotFiles = files.filter(
      (entry) =>
        entry.file !== "lib/activity/write.ts" &&
        (entry.text.includes("hubapi.com") || /from "@\/lib\/sources\/hubspot-api"/.test(entry.text)),
    );
    assert.ok(hubspotFiles.length > 3);
    const problems: string[] = [];
    for (const { file, text } of hubspotFiles) {
      if (/method:\s*["'](PUT|PATCH|DELETE)["']/.test(text)) problems.push(`${file}: PUT, PATCH or DELETE`);
      for (const match of text.matchAll(/hubspotObjectsUrl\(\s*[^,)]+(?:,\s*([^)]*))?\)/g)) {
        const suffix = (match[1] ?? "").trim();
        const before = text.slice(Math.max(0, (match.index ?? 0) - 20), match.index);
        if (before.includes("function ")) continue;
        if (suffix === "" && !before.includes("new URL(")) problems.push(`${file}: object URL without /search or /batch/read`);
        if (suffix !== "" && !/^["'`]\/(search|batch\/read)["'`]$/.test(suffix)) problems.push(`${file}: object URL suffix ${suffix}`);
      }
      for (const match of text.matchAll(/method:\s*["']POST["']/g)) {
        const upTo = text.slice(Math.max(0, (match.index ?? 0) - 260), match.index);
        const call = upTo.slice(Math.max(upTo.lastIndexOf("hubspotFetch"), 0));
        if (!/\/search["'`]|\/batch\/read["'`]|hubspotAssociationsUrl\(|hubspotObjectsUrl\(\s*"contacts"/.test(call)) {
          problems.push(`${file}: POST that is not a search or batch read near "${call.slice(0, 80).replace(/\s+/g, " ")}"`);
        }
      }
    }
    assert.deepEqual(problems, []);
  });
});
