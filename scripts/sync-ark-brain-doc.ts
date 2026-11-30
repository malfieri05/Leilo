#!/usr/bin/env npx tsx
/**
 * Pull ARK Brain from Google Docs and overwrite docs/ark-brain.md (dev mirror).
 * Requires GOOGLE_SERVICE_ACCOUNT_JSON in the environment.
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { arkBrainDocumentId, arkBrainDocumentUrl } from "../src/lib/sources/ark-brain/doc-config";
import { exportGoogleDocPlainText } from "../src/lib/sources/google/export-doc";
import { GOOGLE_SCOPE, googleAccessToken, readServiceAccount } from "../src/lib/sources/google/service-account";

async function main() {
  const account = readServiceAccount();
  const token = await googleAccessToken(account, [GOOGLE_SCOPE.drive]);
  const exported = await exportGoogleDocPlainText(token, arkBrainDocumentId());
  const header = `<!-- Auto-generated from ${arkBrainDocumentUrl()} on ${new Date().toISOString().slice(0, 10)}. Do not edit by hand; run scripts/sync-ark-brain-doc.ts -->\n\n`;
  const path = join(process.cwd(), "docs/ark-brain.md");
  writeFileSync(path, header + exported.body, "utf8");
  console.log(`Wrote ${exported.body.length.toLocaleString()} characters to ${path}`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});