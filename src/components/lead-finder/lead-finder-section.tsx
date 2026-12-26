import { connection } from "next/server";
import { LeadFinder } from "@/components/lead-finder/lead-finder";
import { getSessionViewer } from "@/lib/auth/server";
import { ensureSchema, getSql } from "@/lib/db";
import { listLeadReports, readPartnerAreas, readSources } from "@/lib/lead-finder/run";

/** Find New Leads. Opening the page reads only the form's choices and the list of saved reports; it runs nothing. */
export async function LeadFinderSection() {
  await connection();
  const sql = getSql();
  const { user, admin } = await getSessionViewer();
  if (!sql || !user) return null;
  const loaded = await load(sql).catch(() => null);
  return (
    <LeadFinder
      partners={loaded?.partners ?? []}
      saved={loaded?.saved ?? []}
      sources={loaded?.sources ?? []}
      email={user.email}
      admin={admin}
      unavailable={loaded == null}
    />
  );
}

async function load(sql: NonNullable<ReturnType<typeof getSql>>) {
  await ensureSchema();
  const [partners, saved, sources] = await Promise.all([readPartnerAreas().catch(() => []), listLeadReports(sql), readSources(sql)]);
  return { partners: partners.map(({ id, name }) => ({ id, name })), saved, sources };
}
