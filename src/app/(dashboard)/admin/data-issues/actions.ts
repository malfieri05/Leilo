"use server";

import { getSessionUser } from "@/lib/auth/server";
import { isIssueType, loadIssueRows, type IssueRow } from "@/lib/data-issues/detect";

const STEP = 100;

/** The next 100 rows of one issue list, for "Show more". Read-only, signed-in people only, like the page. */
export async function loadMoreIssueRowsAction(
  type: string,
  offset: number,
): Promise<{ ok: true; rows: IssueRow[]; count: number; builtAt: string } | { ok: false; message: string }> {
  if (!(await getSessionUser())) return { ok: false, message: "Sign in to continue." };
  if (!isIssueType(type)) return { ok: false, message: "Unknown issue type." };
  const start = Number.isInteger(offset) && offset >= 0 ? offset : 0;
  return loadIssueRows(type, start, STEP);
}
