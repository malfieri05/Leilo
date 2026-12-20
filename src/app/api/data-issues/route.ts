import { timingSafeEqual } from "node:crypto";
import { GUEST_SESSION_USER } from "@/lib/auth/guest";
import { getSessionUser } from "@/lib/auth/server";
import { ISSUE_TYPE_KEYS } from "@/lib/data-issues/config";
import { isIssueType, issueCsv, loadIssueReport } from "@/lib/data-issues/detect";

/**
 * Read-only data issues for scheduled tasks. Nothing here writes to HubSpot or to the database.
 *
 * Auth: `Authorization: Bearer <DATA_ISSUES_API_TOKEN>`, or a signed-in (non-guest) browser session.
 *   GET /api/data-issues                 counts for every issue type
 *   GET /api/data-issues?type=<key>      every row of one issue type (JSON)
 *   GET /api/data-issues?type=<key>&format=csv
 */
export async function GET(request: Request) {
  const allowed = await isAllowed(request);
  if (allowed === "no-token") {
    return Response.json({ ok: false, message: "DATA_ISSUES_API_TOKEN is not set and there is no signed-in session." }, { status: 401 });
  }
  if (allowed === "denied") return Response.json({ ok: false, message: "Not authorized." }, { status: 401 });

  const url = new URL(request.url);
  const type = url.searchParams.get("type");
  if (type && !isIssueType(type)) {
    return Response.json({ ok: false, message: `Unknown type. Use one of: ${ISSUE_TYPE_KEYS.join(", ")}.` }, { status: 400 });
  }
  const report = await loadIssueReport(type && isIssueType(type) ? type : undefined);
  if (!report.ok) return Response.json({ ok: false, message: report.message }, { status: 500 });

  if (!type) {
    return Response.json(
      {
        ok: true,
        generatedAt: report.generatedAt,
        types: report.lists.map((list) => ({
          type: list.type,
          title: list.title,
          count: list.count,
          explanation: list.explanation,
          hubspotProperty: list.property,
          expectedOwner: list.ownerLabel,
        })),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  const list = report.lists[0];
  if (url.searchParams.get("format") === "csv") {
    return new Response(issueCsv(list), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="data-issues-${list.type}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  }
  return Response.json(
    {
      ok: true,
      generatedAt: report.generatedAt,
      type: list.type,
      title: list.title,
      explanation: list.explanation,
      hubspotProperty: list.property,
      expectedOwner: list.ownerLabel,
      count: list.count,
      rows: list.rows.map((row) => ({
        id: row.id,
        name: row.name,
        hubspotId: row.hubspotId,
        hubspotUrl: row.hubspotUrl,
        detail: row.detail,
        ...row.fields,
        ...(row.actions?.length ? { shortcuts: row.actions } : {}),
      })),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

async function isAllowed(request: Request): Promise<"ok" | "denied" | "no-token"> {
  const token = process.env.DATA_ISSUES_API_TOKEN?.trim() ?? "";
  const header = request.headers.get("authorization") ?? "";
  if (header.startsWith("Bearer ")) {
    const given = Buffer.from(header.slice("Bearer ".length).trim());
    const expected = Buffer.from(token);
    if (token && given.length === expected.length && timingSafeEqual(given, expected)) return "ok";
    return "denied";
  }
  const user = await getSessionUser();
  if (user && user.email !== GUEST_SESSION_USER.email) return "ok";
  return token ? "denied" : "no-token";
}
