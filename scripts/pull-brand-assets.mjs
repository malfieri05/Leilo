/**
 * One-time download of the Leilo brand files from Google Drive into /public/brand.
 *
 * Read-only: drive.readonly scope, supportsAllDrives=true on every call. Credentials come from the
 * GOOGLE_SERVICE_ACCOUNT_JSON env var (same one the Sheets/Drive connectors use) and never leave this script.
 * The app serves the files as static assets. Nothing fetches them from Google Drive at runtime.
 *
 * Run from the repo root:
 *   node --env-file=.env.local scripts/pull-brand-assets.mjs
 */
import { createSign } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const FILES = [
  { name: "UniversBold.ttf", id: "1N14fmUL6cRfcFrLqN4gcpUilS_Z4B3Jd", kind: "ttf" },
  { name: "UniversRegular.ttf", id: "1eCQYUtuNSWjAq9EPHZ4nTzCgsD_ftWuq", kind: "ttf" },
  { name: "logo-wordmark-cream.png", id: "1uGNVv71THk6ow_Sb6vCOq9ZK1D_267qi", kind: "png" },
  { name: "logo-wordmark-navy.png", id: "1tECuFSwPNZbSqDIBEhSwRFHzAns5PDlD", kind: "png" },
];

const SCOPE = "https://www.googleapis.com/auth/drive.readonly";
const OUT_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "public", "brand");

function readServiceAccount() {
  const raw = (process.env.GOOGLE_SERVICE_ACCOUNT_JSON ?? "").trim();
  if (!raw) throw new Error("GOOGLE_SERVICE_ACCOUNT_JSON is not set. Run with --env-file=.env.local.");
  const json = raw.startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8");
  const parsed = JSON.parse(json);
  if (!parsed.client_email || !parsed.private_key) throw new Error("The service account JSON is missing fields.");
  return { email: parsed.client_email, key: String(parsed.private_key).replace(/\\n/g, "\n") };
}

async function accessToken(account) {
  const b64 = (value) => Buffer.from(value).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const header = b64(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = b64(
    JSON.stringify({ iss: account.email, scope: SCOPE, aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 }),
  );
  const signature = createSign("RSA-SHA256").update(`${header}.${claim}`).sign(account.key, "base64url");
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${header}.${claim}.${signature}`,
    }),
  });
  const body = await response.json();
  if (!body.access_token) throw new Error(`Google refused the service account (${response.status}).`);
  return body.access_token;
}

async function driveGet(token, id, query) {
  const url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?${query}&supportsAllDrives=true`;
  return fetch(url, { headers: { Authorization: `Bearer ${token}` } });
}

/** True when the bytes look like the expected file type (guards against saving an HTML error page). */
function looksValid(kind, bytes) {
  if (kind === "png") return bytes.length > 8 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  const tag = bytes.subarray(0, 4).toString("latin1");
  return bytes.length > 12 && (tag === "\u0000\u0001\u0000\u0000" || tag === "true" || tag === "OTTO" || tag === "ttcf");
}

const account = readServiceAccount();
const token = await accessToken(account);
await mkdir(OUT_DIR, { recursive: true });

let failed = false;
for (const file of FILES) {
  const meta = await driveGet(token, file.id, "fields=id,name");
  if (!meta.ok) {
    console.error(`FAILED ${file.name}: metadata ${meta.status} ${await meta.text()}`);
    failed = true;
    continue;
  }
  const driveName = (await meta.json()).name ?? "unknown";
  const media = await driveGet(token, file.id, "alt=media");
  if (!media.ok) {
    console.error(`FAILED ${file.name}: download ${media.status} ${await media.text()}`);
    failed = true;
    continue;
  }
  const bytes = Buffer.from(await media.arrayBuffer());
  if (!looksValid(file.kind, bytes)) {
    console.error(`FAILED ${file.name}: the download is not a valid ${file.kind.toUpperCase()} file.`);
    failed = true;
    continue;
  }
  await writeFile(path.join(OUT_DIR, file.name), bytes);
  console.log(`OK ${file.name} (${bytes.length} bytes, Drive name: ${driveName})`);
}

if (failed) process.exit(1);
