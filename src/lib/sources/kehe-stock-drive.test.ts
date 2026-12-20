import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { fileSortDate, parseDateFromName, pickNewestStockFile } from "@/lib/sources/connectors/kehe-stock-drive";
import type { DriveFile } from "@/lib/sources/google/drive-list";
import { resolveWorkbookSheetName } from "@/lib/sources/google/xlsx-records";

describe("KEHE stock Drive selection", () => {
  it("parses ISO and US dates from filenames", () => {
    assert.equal(parseDateFromName("Stock Status 2026-03-15.xlsx"), "2026-03-15");
    assert.equal(parseDateFromName("KEHE_03.15.2026.xlsx"), "2026-03-15");
    assert.equal(parseDateFromName("12-19-26 Inventory Stock Status.xlsx"), "2026-12-19");
    assert.equal(parseDateFromName("no date here.xlsx"), null);
  });

  it("picks the newest dated file over modifiedTime alone", () => {
    const files: DriveFile[] = [
      {
        id: "old",
        name: "Stock 2026-03-01.xlsx",
        mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        modifiedTime: "2026-03-20T12:00:00.000Z",
      },
      {
        id: "new",
        name: "Stock 2026-03-15.xlsx",
        mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        modifiedTime: "2026-03-10T12:00:00.000Z",
      },
    ];
    assert.equal(pickNewestStockFile(files)?.id, "new");
    assert.equal(fileSortDate(files[0]), "2026-03-01");
  });

  it("resolves Inventory Stock Status workbook tabs", () => {
    assert.equal(
      resolveWorkbookSheetName(["Summary", "Inventory Stock Status", "Other"], "Inventory Stock Status"),
      "Inventory Stock Status",
    );
    assert.equal(resolveWorkbookSheetName(["Inventory Stock Status Report"], "Inventory Stock Status"), "Inventory Stock Status Report");
  });
});
