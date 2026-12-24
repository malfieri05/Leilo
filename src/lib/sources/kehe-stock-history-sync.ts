import { ensureSchema, getSql, leiloOrganizationId, publicError, type Sql } from "@/lib/db";
import { keheStockDriveConfigured, readInventoryTab } from "@/lib/sources/connectors/kehe-stock-drive";
import { isSpinsDataFile, listDriveChildren, type DriveFile } from "@/lib/sources/google/drive-list";
import { GOOGLE_SCOPE, googleAccessToken, readServiceAccount } from "@/lib/sources/google/service-account";
import {
  expectedReportThrough,
  missingReportDays,
  parseStockHistoryReport,
  stockFilesToRead,
} from "@/lib/sources/kehe/stock-history";
import {
  recordSkippedStockFile,
  saveStockReport,
  savedStockFileIds,
  savedStockReportDates,
  skippedStockFileKeys,
} from "@/lib/sources/kehe/stock-history-store";
import { keheStockArchiveFolderId, keheStockDriveFolderId } from "@/lib/sources/kehe/stock-drive-connection";
import { fileSortDate } from "@/lib/sources/connectors/kehe-stock-drive";
import type { SyncResult } from "@/lib/sources/types";

/**
 * Adds every KEHE Stock Status report in the stock folder and its Archive that is not saved yet, oldest first, to
 * kehe_stock_history. Run by the daily stock job and the Sync button. Reading every unsaved file (not only the newest)
 * means a day the job failed is picked up the next day. Never changes saved rows.
 */
export async function syncKeheStockHistory(now = new Date()): Promise<SyncResult | null> {
  if (!keheStockDriveConfigured()) return null;
  const sql = getSql();
  if (!sql) return { ok: false, message: "DATABASE_URL is not set." };
  try {
    await ensureSchema();
    const organizationId = await leiloOrganizationId(sql);
    const runId = await startRun(sql, organizationId);
    try {
      const result = await importReports(sql, organizationId, now);
      await finishRun(sql, runId, result.ok ? "ok" : "error", result.rows, result.message);
      return { ok: result.ok, message: result.message };
    } catch (error) {
      const message = publicError(error);
      await finishRun(sql, runId, "error", 0, message);
      return { ok: false, message: `KEHE stock history: ${message}` };
    }
  } catch (error) {
    return { ok: false, message: `KEHE stock history: ${publicError(error)}` };
  }
}

async function importReports(sql: Sql, organizationId: string, now: Date) {
  const account = readServiceAccount();
  const token = await googleAccessToken(account, [GOOGLE_SCOPE.drive, GOOGLE_SCOPE.sheets]);
  const files = await listStockReports(token);
  const [saved, skipped] = await Promise.all([
    savedStockFileIds(sql, organizationId),
    skippedStockFileKeys(sql, organizationId),
  ]);
  const added: string[] = [];
  const duplicates: string[] = [];
  const failed: string[] = [];
  let rows = 0;
  // A duplicate or unreadable file is remembered, so it is reported once and not read again until it changes in Drive.
  for (const file of stockFilesToRead(files, saved, skipped)) {
    try {
      const report = parseStockHistoryReport(await readInventoryTab(token, file, account.client_email));
      const outcome = await saveStockReport(sql, organizationId, report, file);
      if (outcome === "saved") {
        added.push(report.reportDate);
        rows += report.rows.length;
      } else {
        duplicates.push(file.name);
        await recordSkippedStockFile(sql, organizationId, file, "duplicate", null);
      }
    } catch (error) {
      const detail = publicError(error);
      failed.push(`${file.name} (${detail})`);
      await recordSkippedStockFile(sql, organizationId, file, "unreadable", detail).catch(() => undefined);
    }
  }
  const dates = await savedStockReportDates(sql, organizationId);
  const missing = missingReportDays(dates, expectedReportThrough(now));
  const parts = [
    added.length ? `KEHE stock history: saved ${added.length} report(s) (${added.join(", ")}).` : "KEHE stock history: no new report.",
    `${dates.length} report(s) saved, ${dates[0] ?? "none"} to ${dates.at(-1) ?? "none"}.`,
  ];
  if (duplicates.length) parts.push(`Already saved under another file name: ${duplicates.join(", ")}.`);
  if (missing.length) parts.push(`No report for ${missing.join(", ")}; skipped.`);
  if (failed.length) parts.push(`Could not read ${failed.join("; ")}. Skipped from now on until the file changes in Drive.`);
  return { ok: failed.length === 0, rows, message: parts.join(" ") };
}

/** Excel and Google Sheets reports in the stock folder and its Archive, oldest first, each file once. */
async function listStockReports(token: string): Promise<DriveFile[]> {
  const folders = [...new Set([keheStockDriveFolderId(), keheStockArchiveFolderId()])];
  const listed = await Promise.all(folders.map((folder) => listDriveChildren(token, folder)));
  const byId = new Map<string, DriveFile>();
  for (const file of listed.flat()) {
    if (isSpinsDataFile(file) && /stock status/i.test(file.name)) byId.set(file.id, file);
  }
  return [...byId.values()].sort(
    (a, b) => fileSortDate(a).localeCompare(fileSortDate(b)) || a.modifiedTime.localeCompare(b.modifiedTime),
  );
}

async function startRun(sql: Sql, organizationId: string) {
  const connection = (await sql.query(
    `INSERT INTO source_connections (organization_id, source, partner, method)
     VALUES ($1, 'kehe', 'stock-history', 'Drive Stock Status history')
     ON CONFLICT (organization_id, source, partner) DO UPDATE SET method = EXCLUDED.method
     RETURNING id`,
    [organizationId],
  )) as { id: string }[];
  const run = (await sql.query(`INSERT INTO sync_runs (connection_id, status) VALUES ($1, 'running') RETURNING id`, [
    connection[0]?.id,
  ])) as { id: string }[];
  const id = run[0]?.id;
  if (!id) throw new Error("The sync run could not be opened.");
  return id;
}

async function finishRun(sql: Sql, runId: string, status: string, rowCount: number, message: string) {
  await sql.query(
    `UPDATE sync_runs SET status = $2, row_count = $3, message = $4, finished_at = now() WHERE id = $1`,
    [runId, status, rowCount, message],
  );
}
