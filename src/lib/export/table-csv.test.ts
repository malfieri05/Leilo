import assert from "node:assert/strict";
import { test } from "node:test";
import { alignCells, csvCell, csvFileName, matrixCsv, pickColumns } from "./table-csv";

const cell = (text: string, colSpan = 1, rowSpan = 1) => ({ text, colSpan, rowSpan });
const day = new Date(2026, 11, 21);

test("cells line up under their columns when some span", () => {
  assert.deepEqual(
    alignCells([
      [cell("State", 1, 2), cell("Sales", 2)],
      [cell("2025"), cell("2026")],
      [cell("CA"), cell("$1"), cell("$2")],
      [cell("Total", 3)],
    ]),
    [
      ["State", "Sales", ""],
      ["State", "2025", "2026"],
      ["CA", "$1", "$2"],
      ["Total", "", ""],
    ],
  );
});

test("cells keep the text on screen and stay safe in a spreadsheet", () => {
  assert.equal(csvCell("  $1,234 \n +3%"), '"$1,234 +3%"');
  assert.equal(csvCell("−2.5%"), "-2.5%");
  assert.equal(csvCell("+159%"), "+159%");
  assert.equal(csvCell("—"), "—");
  assert.equal(csvCell("--"), "--");
  assert.equal(csvCell("+12 / −3"), "+12 / -3");
  assert.equal(csvCell('Joe "J" Smith'), '"Joe ""J"" Smith"');
  assert.equal(csvCell("=HYPERLINK(1)"), "'=HYPERLINK(1)");
  assert.equal(csvCell("+cmd"), "'+cmd");
});

test("tables are written one after another", () => {
  assert.equal(matrixCsv([[["A", "B"], ["1", "2"]], [["C"]]]), "A,B\n1,2\n\nC\n");
});

test("a list keeps only the columns that are showing", () => {
  const sheet = {
    name: "List",
    columns: ["name", "owner", "revenue"].map((key) => ({ key, header: key, kind: "text" as const })),
    rows: [{ name: "A", owner: "B", revenue: "C" }],
  };
  assert.deepEqual(pickColumns(sheet, ["revenue", "name", "missing"]).columns.map((column) => column.key), ["revenue", "name"]);
});

test("file names carry the page, table, filters and date", () => {
  assert.equal(csvFileName("/sales", "", "Sales by state", null, day), "sales-overview_sales-by-state_nationwide_ytd_2026-12-21.csv");
  assert.equal(csvFileName("/sales/dsd", "?region=california&range=mtd&partner=lad", "PODs", null, day), "dsd_pods_california_mtd_partner-lad_2026-12-21.csv");
  assert.equal(csvFileName("/reorder-radar", "?owner=Zak+Burke", "Overdue to reorder", null, day), "reorder-radar_overdue-to-reorder_nationwide_today_owner-zak-burke_2026-12-21.csv");
  assert.equal(csvFileName("/accounts", "?level=locations&state=ca", "Locations", null, day), "locations_nationwide_ytd_state-ca_2026-12-21.csv");
  assert.equal(csvFileName("/accounts/abc", "?range=all", "Orders", "Bula Nation", day), "bula-nation_orders_nationwide_all_2026-12-21.csv");
  assert.equal(csvFileName("/skus", "", "SKU list", null, day), "sku-info_sku-list_current_2026-12-21.csv");
});
