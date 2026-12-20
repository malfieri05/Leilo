import { pageMetaFor } from "@/lib/page-meta";
import { viewFilterSummary } from "@/lib/export/view-context";

export async function saveViewPdf(pathname: string, search: string) {
  const main = document.getElementById("main");
  if (!main) throw new Error("The page is not ready to save.");
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import("html2canvas-pro"), import("jspdf")]);
  const generated = new Date();
  const banner = document.createElement("div");
  banner.setAttribute("data-pdf-banner", "true");
  banner.style.cssText =
    "margin:0 0 16px;padding:0 0 12px;border-bottom:1px solid #e5e7eb;font-family:Inter,system-ui,sans-serif;color:#0f172a;";
  banner.innerHTML = `<p style="margin:0;font-size:16px;font-weight:700;">${escapeHtml(pageMetaFor(pathname).title)}</p>
    <p style="margin:4px 0 0;font-size:12px;color:#64748b;">${escapeHtml(viewFilterSummary(pathname, search))}</p>
    <p style="margin:2px 0 0;font-size:12px;color:#64748b;">Generated ${escapeHtml(generated.toLocaleString())}</p>`;
  const root = document.documentElement;
  root.classList.add("pdf-capturing");
  main.prepend(banner);
  try {
    const background = getComputedStyle(document.body).backgroundColor || "#fbfaf7";
    const canvas = await html2canvas(main, {
      backgroundColor: background,
      scale: 2,
      useCORS: true,
      logging: false,
      windowWidth: main.scrollWidth,
    });
    const pdf = new jsPDF({ orientation: "landscape", unit: "pt", format: "letter" });
    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();
    const margin = 24;
    const usableWidth = pageWidth - margin * 2;
    const usableHeight = pageHeight - margin * 2;
    const imgWidth = usableWidth;
    const imgHeight = (canvas.height * imgWidth) / canvas.width;
    const pageCanvasHeight = (usableHeight * canvas.width) / usableWidth;
    let offset = 0;
    let page = 0;
    while (offset < canvas.height) {
      const sliceHeight = Math.min(pageCanvasHeight, canvas.height - offset);
      const slice = document.createElement("canvas");
      slice.width = canvas.width;
      slice.height = sliceHeight;
      const context = slice.getContext("2d");
      if (!context) throw new Error("The PDF could not be drawn.");
      context.fillStyle = background;
      context.fillRect(0, 0, slice.width, slice.height);
      context.drawImage(canvas, 0, offset, canvas.width, sliceHeight, 0, 0, canvas.width, sliceHeight);
      if (page > 0) pdf.addPage();
      pdf.addImage(slice.toDataURL("image/jpeg", 0.86), "JPEG", margin, margin, imgWidth, (sliceHeight * imgWidth) / canvas.width);
      offset += sliceHeight;
      page += 1;
    }
    const stamp = `${generated.getFullYear()}-${String(generated.getMonth() + 1).padStart(2, "0")}-${String(generated.getDate()).padStart(2, "0")}`;
    pdf.save(`${slug(pageMetaFor(pathname).title)}_${stamp}.pdf`);
  } finally {
    banner.remove();
    root.classList.remove("pdf-capturing");
  }
}

function slug(value: string) {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "view";
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
