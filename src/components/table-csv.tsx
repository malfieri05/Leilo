"use client";

import { useState } from "react";
import { exportCurrentViewAction } from "@/app/(dashboard)/export-actions";
import { downloadBlob, sheetsToCsv } from "@/lib/export/format";
import { alignCells, csvFileName, matrixCsv, pickColumns, type RawCell } from "@/lib/export/table-csv";
import type { ExportSheet } from "@/lib/export/types";

/**
 * Downloads the tables in the nearest [data-csv] box, exactly as shown: same rows, columns, order and text.
 * Every Panel has one, which only appears while the panel shows a table (see .table-csv--auto).
 */
export function TableCsv({ title }: { title: string }) {
  return (
    <CsvButton
      auto
      label={title}
      onClick={(button) => {
        const box = button.closest<HTMLElement>("[data-csv]");
        if (!box) return;
        const own = [...box.querySelectorAll("table")].filter((table) => table.closest("[data-csv]") === box);
        const seen = own.filter((table) => table.checkVisibility());
        const tables = (seen.length ? seen : own).map(readTable).filter((rows) => rows.length);
        if (tables.length) saveCsv(title, matrixCsv(tables));
      }}
    />
  );
}

/** For lists split into pages: every row that matches the filters, with the columns that are showing. */
export function ListCsv({ title, sheet, columns }: { title: string; sheet?: string; columns?: string[] }) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  return (
    <CsvButton
      label={title}
      busy={busy}
      text={failed ? "Try again" : "CSV"}
      onClick={async () => {
        setBusy(true);
        setFailed(false);
        try {
          const result = await exportCurrentViewAction(window.location.pathname, window.location.search);
          const found = result.ok ? (result.sheets.find((item) => item.name === sheet) ?? result.sheets[0]) : null;
          if (!found) throw new Error("No rows");
          saveCsv(title, sheetsToCsv([columns ? pickColumns(found, columns) : found]));
        } catch {
          setFailed(true);
        } finally {
          setBusy(false);
        }
      }}
    />
  );
}

/** For rows that are drawn as a list instead of a table. */
export function SheetCsv({ title, sheet }: { title: string; sheet: ExportSheet }) {
  return <CsvButton label={title} onClick={() => saveCsv(title, sheetsToCsv([sheet]))} />;
}

function CsvButton({
  label,
  text = "CSV",
  busy = false,
  auto = false,
  onClick,
}: {
  label: string;
  text?: string;
  busy?: boolean;
  /** Hide while the box has no table. */
  auto?: boolean;
  onClick: (button: HTMLButtonElement) => void;
}) {
  return (
    <button
      type="button"
      className={`${auto ? "table-csv--auto " : ""}inline-flex min-h-7 shrink-0 items-center gap-1 rounded-full px-2 text-[11px] font-semibold uppercase tracking-[0.1em] text-muted transition-colors hover:text-heading disabled:opacity-60`}
      aria-label={`Download ${label} as CSV`}
      title="Download CSV"
      disabled={busy}
      aria-busy={busy}
      onClick={(event) => onClick(event.currentTarget)}
    >
      <svg viewBox="0 0 16 16" aria-hidden="true" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M8 2.5v7.2M5 7l3 3 3-3M3 13h10" />
      </svg>
      {text}
    </button>
  );
}

export function saveCsv(title: string, csv: string) {
  const record = document.querySelector(".page-head[data-own-head] h1")?.textContent;
  // The byte order mark tells Excel the file is UTF-8, so accents and dashes survive.
  const blob = new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8" });
  downloadBlob(csvFileName(window.location.pathname, window.location.search, title, record), blob);
}

function readTable(table: HTMLTableElement): string[][] {
  const rows: RawCell[][] = [];
  for (const row of table.rows) {
    const cells = [...row.cells].filter((cell) => getComputedStyle(cell).display !== "none" && !cell.hasAttribute("data-csv-skip"));
    if (cells.length && getComputedStyle(row).display !== "none") {
      rows.push(
        cells.map((cell) => ({
          text: cellText(cell).replace(cell.tagName === "TH" ? /\s*[↑↓]\s*$/ : /$^/, ""),
          colSpan: cell.colSpan,
          rowSpan: cell.rowSpan,
        })),
      );
    }
  }
  return alignCells(rows);
}

/** Text a person can see in the cell, without tooltips, icons, or text kept for screen readers. */
function cellText(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? "";
  if (!(node instanceof HTMLElement)) return "";
  // A scrolling list inside a cell (names missing a type) is a list of its own, not the cell's value.
  if (node.matches("[role=tooltip], .sr-only, .ark-scroll-panel, script, style")) return "";
  const style = getComputedStyle(node);
  if (style.display === "none" || style.visibility === "hidden") return "";
  // A toggle reads as its selected choice.
  if (node.matches(".ark-tabs")) return node.querySelector("[aria-selected=true]")?.textContent ?? "";
  if (node instanceof HTMLSelectElement) return node.selectedOptions[0]?.text ?? "";
  if (node instanceof HTMLInputElement) return node.type === "checkbox" ? (node.checked ? "Yes" : "No") : node.value;
  const text = [...node.childNodes].map(cellText).join("");
  return style.display === "inline" ? text : ` ${text} `;
}
