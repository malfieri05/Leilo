import { isIssueType, issueCsv, loadIssueReport } from "@/lib/data-issues/detect";

/** CSV download for the Data issues page. Same session rules as the rest of the dashboard. Read-only. */
export async function GET(request: Request) {
  const type = new URL(request.url).searchParams.get("type");
  if (!isIssueType(type)) return new Response("Unknown issue type.", { status: 400 });
  const report = await loadIssueReport(type);
  if (!report.ok) return new Response(report.message, { status: 500 });
  return new Response(issueCsv(report.lists[0]), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="data-issues-${type}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
