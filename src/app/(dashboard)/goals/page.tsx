import { Suspense } from "react";
import type { Metadata } from "next";
import { after, connection } from "next/server";
import { DirectoryLoading } from "@/components/directory/directory-ui";
import { GoalsBoard } from "@/components/goals/goals-board";
import { Panel } from "@/components/panel";
import { GOAL_YEAR } from "@/config/goals";
import { normalizedEmail } from "@/lib/auth/invited";
import { getSessionUser } from "@/lib/auth/server";
import { ensureSchema, getSql, leiloOrganizationId, publicError } from "@/lib/db";
import { mayEditGoals } from "@/lib/goals/access";
import { saveCustomerSnapshot } from "@/lib/goals/adapters/active-customer-count";
import { evaluateGoals } from "@/lib/goals/evaluate";
import { countsToSave, loadGoalFacts } from "@/lib/goals/facts";
import { metricOptions } from "@/lib/goals/metrics";
import { isGoalView } from "@/lib/goals/model";
import { readGoalPlan, readGoalPrefs } from "@/lib/goals/store";
import { todayIso } from "@/lib/sources/sales-overview-model";

export const metadata: Metadata = { title: "Goals" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default function GoalsPage({ searchParams }: Props) {
  return (
    <Suspense fallback={<DirectoryLoading title="Goals" />}>
      <Goals searchParams={searchParams} />
    </Suspense>
  );
}

async function Goals({ searchParams }: Props) {
  await connection();
  const params = await searchParams;
  const data = await loadGoals(typeof params.preview === "string" ? params.preview : "");
  if ("message" in data) {
    return (
      <Panel title="Goals" csv={false}>
        <p className="text-sm text-hibiscus">{data.message}</p>
      </Panel>
    );
  }
  return <GoalsBoard {...data} view={isGoalView(params.view) ? params.view : data.view} />;
}

/** Goals and each person's settings are read live; ARK's numbers come from the shared cache. */
async function loadGoals(previewDay: string) {
  const sql = getSql();
  if (!sql) return { message: "The database is not connected." };
  // On a dev server, ?preview=2026-05-15 shows the page as of that day, with 2026 standing in for the goal year.
  const preview = process.env.NODE_ENV !== "production" && /^20\d\d-\d\d-\d\d$/.test(previewDay);
  const today = preview ? previewDay : todayIso();
  const year = preview ? Number(previewDay.slice(0, 4)) : GOAL_YEAR;
  try {
    await ensureSchema();
    const organizationId = await leiloOrganizationId(sql);
    const [user, editor] = await Promise.all([getSessionUser(), mayEditGoals()]);
    const [plan, prefs, facts] = await Promise.all([
      readGoalPlan(sql, organizationId),
      user ? readGoalPrefs(sql, normalizedEmail(user.email)) : null,
      loadGoalFacts(year, today),
    ]);
    const counts = preview ? null : countsToSave(facts);
    if (counts) after(() => saveCustomerSnapshot(sql, organizationId, today, counts).catch((error) => console.error("Goals: customer count not saved", error)));
    return {
      view: prefs?.view ?? ("overall" as const),
      closed: prefs?.closed ?? [],
      year,
      today,
      started: facts.started,
      plan,
      results: evaluateGoals(plan, facts),
      retention: facts.retention,
      choices:
        "error" in editor
          ? null
          : { metrics: metricOptions(facts).map(({ id, label, group }) => ({ id, label, group })), distributors: facts.distributors },
    };
  } catch (error) {
    return { message: publicError(error) };
  }
}
