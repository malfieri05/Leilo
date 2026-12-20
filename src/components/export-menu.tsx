"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { exportCurrentViewAction } from "@/app/(dashboard)/export-actions";
import { downloadBlob, localDateStamp, sheetsToCsv } from "@/lib/export/format";
import { saveViewPdf } from "@/lib/export/pdf";
import { slugPart, viewExportParts } from "@/lib/export/view-context";
import { workbookBlob } from "@/lib/export/workbook";

type ExportKind = "xlsx" | "csv" | "pdf" | "link";

const ITEMS: { id: ExportKind; label: string; description: string }[] = [
  { id: "xlsx", label: "Download data (Excel)", description: "Rows behind this view, with the active filters." },
  { id: "csv", label: "Download data (CSV)", description: "Same rows and filters as the Excel download." },
  { id: "pdf", label: "Save view as PDF", description: "Landscape snapshot of this page, including charts." },
  { id: "link", label: "Copy link to this view", description: "Reopens this page with the same filters." },
];

export function ExportMenu({
  onToast,
}: {
  onToast: (toast: { message: string; actionLabel?: string; onAction?: () => void }) => void;
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<ExportKind | null>(null);
  const [active, setActive] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const menuId = useId();

  const close = useCallback(() => {
    if (busy) return;
    setOpen(false);
  }, [busy]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        if (!busy) setOpen(false);
      }
    };
    const onPointer = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Node) || !rootRef.current?.contains(target)) {
        if (!busy) setOpen(false);
      }
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onPointer);
    };
  }, [open, busy]);

  useEffect(() => {
    if (!open) return;
    itemRefs.current[active]?.focus();
  }, [open, active]);

  async function run(kind: ExportKind) {
    if (busy) return;
    setBusy(kind);
    try {
      const search = window.location.search;
      if (kind === "link") {
        await copyViewLink(window.location.href);
        onToast({ message: "Link copied" });
      } else if (kind === "pdf") {
        await saveViewPdf(pathname, search);
      } else {
        const payload = await exportCurrentViewAction(pathname, search);
        if (!payload.ok) throw new Error(payload.message);
        const parts = viewExportParts(pathname, search);
        const filename = `${slugPart(parts.page)}_${slugPart(parts.region)}_${slugPart(parts.period)}_${localDateStamp()}`;
        if (kind === "csv") {
          downloadBlob(`${filename}.csv`, new Blob([sheetsToCsv(payload.sheets)], { type: "text/csv;charset=utf-8" }));
        } else {
          downloadBlob(`${filename}.xlsx`, await workbookBlob(payload.sheets));
        }
      }
      setOpen(false);
    } catch (error) {
      onToast({ message: error instanceof Error ? error.message : "Export failed." });
      setOpen(false);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-label="Export"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => {
          setOpen((current) => !current);
          setActive(0);
        }}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            setOpen(true);
            setActive(0);
          }
        }}
        className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-sky px-3 py-1.5 text-sm font-medium text-slate transition-colors hover:bg-sky/90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime"
      >
        Export
        <svg viewBox="0 0 16 16" aria-hidden="true" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.6">
          <path d="M4 6.2 8 10l4-3.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {open ? (
        <div
          id={menuId}
          role="menu"
          aria-label="Export"
          className="absolute right-0 top-[calc(100%+0.5rem)] z-50 w-[min(100vw-2rem,20rem)] overflow-hidden rounded-[12px] border border-white/15 bg-slate-deep text-on-chrome shadow-[0_24px_48px_rgba(0,0,0,0.35)]"
          onKeyDown={(event) => {
            if (event.key === "ArrowDown") {
              event.preventDefault();
              setActive((current) => (current + 1) % ITEMS.length);
            } else if (event.key === "ArrowUp") {
              event.preventDefault();
              setActive((current) => (current - 1 + ITEMS.length) % ITEMS.length);
            } else if (event.key === "Home") {
              event.preventDefault();
              setActive(0);
            } else if (event.key === "End") {
              event.preventDefault();
              setActive(ITEMS.length - 1);
            }
          }}
        >
          {ITEMS.map((item, index) => (
            <button
              key={item.id}
              ref={(node) => {
                itemRefs.current[index] = node;
              }}
              type="button"
              role="menuitem"
              tabIndex={active === index ? 0 : -1}
              disabled={busy != null && busy !== item.id}
              onClick={() => {
                void run(item.id);
              }}
              className="flex w-full items-start gap-3 px-3 py-2.5 text-left transition-colors hover:bg-white/10 focus-visible:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-lime disabled:opacity-60"
            >
              <span className="mt-0.5 text-on-chrome/80">
                {busy === item.id ? <Spinner /> : <ItemIcon kind={item.id} />}
              </span>
              <span className="min-w-0">
                <span className="block text-sm text-on-chrome">{item.label}</span>
                <span className="mt-0.5 block text-xs text-on-chrome/60">{item.description}</span>
              </span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

async function copyViewLink(value: string) {
  try {
    await navigator.clipboard.writeText(value);
    return;
  } catch {
    const field = document.createElement("textarea");
    field.value = value;
    field.setAttribute("readonly", "");
    field.style.position = "fixed";
    field.style.left = "-9999px";
    document.body.appendChild(field);
    field.select();
    const copied = document.execCommand("copy");
    field.remove();
    if (!copied) throw new Error("Could not copy the link.");
  }
}

function Spinner() {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true" className="h-4 w-4 animate-spin" fill="none" stroke="currentColor" strokeWidth="1.6">
      <path d="M16 10a6 6 0 1 1-2-4.5" strokeLinecap="round" />
    </svg>
  );
}

function ItemIcon({ kind }: { kind: ExportKind }) {
  if (kind === "xlsx" || kind === "csv") {
    return (
      <svg viewBox="0 0 20 20" aria-hidden="true" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.5">
        <path d="M6 3.5h5.5L15 7v9.5H6z" />
        <path d="M11.5 3.5V7H15" />
      </svg>
    );
  }
  if (kind === "pdf") {
    return (
      <svg viewBox="0 0 20 20" aria-hidden="true" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.5">
        <rect x="4" y="3.5" width="12" height="13" rx="1.5" />
        <path d="M7 8h6M7 11h6M7 14h3.5" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.5">
      <path d="M8 11.5 6.2 13.3a2.4 2.4 0 0 1-3.4-3.4L5.5 7.2" strokeLinecap="round" />
      <path d="M12 8.5 13.8 6.7a2.4 2.4 0 0 1 3.4 3.4L14.5 12.8" strokeLinecap="round" />
      <path d="M8 12 12 8" strokeLinecap="round" />
    </svg>
  );
}
