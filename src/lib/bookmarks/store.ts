import {
  BOOKMARK_LIMIT,
  TEAM_BOOKMARK_LIMIT,
  cleanHref,
  cleanName,
  cleanViews,
  reorderIds,
  type Bookmark,
  type BookmarkList,
} from "@/lib/bookmarks/model";

/**
 * Reads and writes `user_bookmarks`. Every query names whose rows it touches: personal rows are matched on the
 * signed-in email the Server Action passes in (never one sent by the browser), team rows on `team` and only after
 * the caller checked the person is an admin. Nothing here is cached: lists differ per person.
 */

export type Run = (text: string, params?: unknown[]) => Promise<Record<string, unknown>[]>;

/** Who is asking. `email` comes from the session; `admin` from the invite list, read live. */
export type Actor = { email: string; admin: boolean };

export type Result = { ok: true; list: BookmarkList } | { ok: false; message: string; list?: BookmarkList };

function toBookmark(row: Record<string, unknown>): Bookmark {
  return {
    id: String(row.id),
    name: String(row.name),
    href: String(row.href),
    team: row.team === true,
    position: Number(row.position) || 0,
    views: row.views && typeof row.views === "object" ? (row.views as Record<string, unknown>) : {},
  };
}

/** This person's bookmarks and the team's, each in saved order. */
export async function readBookmarks(run: Run, email: string): Promise<BookmarkList> {
  const rows = await run(
    `SELECT id, name, href, team, position, views FROM user_bookmarks
      WHERE (owner_email = $1 AND NOT team) OR team
      ORDER BY team, position, created_at`,
    [email],
  );
  const all = rows.map(toBookmark);
  return { mine: all.filter((item) => !item.team), team: all.filter((item) => item.team) };
}

async function done(run: Run, actor: Actor): Promise<Result> {
  return { ok: true, list: await readBookmarks(run, actor.email) };
}

export async function addBookmark(
  run: Run,
  actor: Actor,
  input: { name: unknown; href: unknown; team: unknown; views: unknown },
): Promise<Result> {
  const name = cleanName(input.name);
  const href = cleanHref(input.href);
  if (!name) return { ok: false, message: "Give the bookmark a name." };
  if (!href) return { ok: false, message: "This page cannot be bookmarked." };
  const team = input.team === true;
  if (team && !actor.admin) return { ok: false, message: "Only admins can add team bookmarks." };
  const limit = team ? TEAM_BOOKMARK_LIMIT : BOOKMARK_LIMIT;
  // One statement: the count check and the insert cannot be split by a second click.
  const rows = await run(
    `INSERT INTO user_bookmarks (owner_email, team, name, href, views, position, created_by)
     SELECT CASE WHEN $2::boolean THEN NULL ELSE $1::text END, $2::boolean, $3::text, $4::text, $5::jsonb,
            COALESCE((SELECT MAX(position) + 1 FROM user_bookmarks
                       WHERE CASE WHEN $2::boolean THEN team ELSE owner_email = $1::text AND NOT team END), 0),
            $1::text
      WHERE (SELECT COUNT(*) FROM user_bookmarks
              WHERE CASE WHEN $2::boolean THEN team ELSE owner_email = $1::text AND NOT team END) < $6::int
     RETURNING id`,
    [actor.email, team, name, href, JSON.stringify(cleanViews(input.views)), limit],
  );
  if (rows.length === 0) return { ok: false, message: `You can keep up to ${limit} ${team ? "team " : ""}bookmarks.` };
  return done(run, actor);
}

/** The WHERE clause that limits a change to rows this person may edit: their own, or the team's for an admin. */
function editable(actor: Actor, team: boolean) {
  return team
    ? actor.admin
      ? { clause: "team", params: [] as unknown[] }
      : null
    : { clause: "owner_email = $EMAIL AND NOT team", params: [actor.email] };
}

function bind(clause: string, next: number) {
  return clause.replace("$EMAIL", `$${next}`);
}

export async function renameBookmark(run: Run, actor: Actor, input: { id: unknown; name: unknown; team: unknown }): Promise<Result> {
  const name = cleanName(input.name);
  if (!name) return { ok: false, message: "Give the bookmark a name." };
  if (typeof input.id !== "string") return { ok: false, message: "That bookmark is gone." };
  const scope = editable(actor, input.team === true);
  if (!scope) return { ok: false, message: "Only admins can change team bookmarks." };
  const rows = await run(
    `UPDATE user_bookmarks SET name = $2, updated_at = now() WHERE id::text = $1 AND ${bind(scope.clause, 3)} RETURNING id`,
    [input.id, name, ...scope.params],
  );
  if (rows.length === 0) return { ok: false, message: "That bookmark is gone.", list: await readBookmarks(run, actor.email) };
  return done(run, actor);
}

export async function deleteBookmark(run: Run, actor: Actor, input: { id: unknown; team: unknown }): Promise<Result> {
  if (typeof input.id !== "string") return { ok: false, message: "That bookmark is gone." };
  const scope = editable(actor, input.team === true);
  if (!scope) return { ok: false, message: "Only admins can change team bookmarks." };
  await run(`DELETE FROM user_bookmarks WHERE id::text = $1 AND ${bind(scope.clause, 2)}`, [input.id, ...scope.params]);
  return done(run, actor);
}

/** Saves a new order for one group. Ids that are not in the group are ignored. */
export async function reorderBookmarks(run: Run, actor: Actor, input: { ids: unknown; team: unknown }): Promise<Result> {
  if (!Array.isArray(input.ids)) return { ok: false, message: "Nothing to reorder." };
  const team = input.team === true;
  const scope = editable(actor, team);
  if (!scope) return { ok: false, message: "Only admins can change team bookmarks." };
  const current = await run(`SELECT id::text AS id FROM user_bookmarks WHERE ${bind(scope.clause, 1)} ORDER BY position, created_at`, scope.params);
  const order = reorderIds(
    current.map((row) => String(row.id)),
    input.ids,
  );
  if (order.length) {
    await run(
      `UPDATE user_bookmarks b SET position = o.n - 1, updated_at = now()
         FROM unnest($1::text[]) WITH ORDINALITY AS o(id, n)
        WHERE b.id::text = o.id AND ${bind(scope.clause.replace(/\b(owner_email|team)\b/g, "b.$1"), 2)}`,
      [order, ...scope.params],
    );
  }
  return done(run, actor);
}
