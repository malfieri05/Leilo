"use client";

import { useActionState } from "react";
import { Panel } from "@/components/panel";
import { inviteUserAction, revokeUserAction, type UsersActionState } from "@/app/(dashboard)/users/actions";

export type ListedUser = {
  id: string;
  name: string;
  email: string;
  role: "admin" | "user";
  banned: boolean;
};

const initial: UsersActionState = {};

export function UsersPanel({ users, selfId }: { users: ListedUser[]; selfId: string }) {
  const [invite, inviteAction, invitePending] = useActionState(inviteUserAction, initial);

  return (
    <div className="grid gap-4">
      <Panel title="Invite">
        <form action={inviteAction} className="flex flex-wrap items-end gap-3">
          <label className="flex min-w-48 flex-1 flex-col gap-1 text-xs uppercase tracking-[0.14em] text-muted">
            Name
            <input
              name="name"
              required
              autoComplete="name"
              className="rounded-[10px] border border-line bg-paper px-3 py-2 text-sm normal-case tracking-normal text-heading"
            />
          </label>
          <label className="flex min-w-56 flex-[1.4] flex-col gap-1 text-xs uppercase tracking-[0.14em] text-muted">
            Work email
            <input
              name="email"
              type="email"
              required
              autoComplete="email"
              className="rounded-[10px] border border-line bg-paper px-3 py-2 text-sm normal-case tracking-normal text-heading"
            />
          </label>
          <button
            type="submit"
            disabled={invitePending}
            className="rounded-full bg-heading px-4 py-2 text-sm font-semibold text-paper disabled:opacity-60"
          >
            {invitePending ? "Sending…" : "Send link"}
          </button>
          {invite.message ? (
            <p className={`w-full text-sm ${invite.ok ? "text-muted" : "text-heading"}`}>{invite.message}</p>
          ) : null}
        </form>
      </Panel>

      <Panel title="People">
        {users.length === 0 ? (
          <p className="text-sm text-muted">No accounts yet.</p>
        ) : (
          <ul className="divide-y divide-line">
            {users.map((person) => (
              <li key={person.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                <div className="min-w-0">
                  <p className="truncate font-medium text-heading">{person.name}</p>
                  <p className="truncate text-sm text-muted">{person.email}</p>
                </div>
                <div className="flex items-center gap-3">
                  <p className="text-xs uppercase tracking-[0.14em] text-muted">
                    {person.banned ? "Revoked" : person.role === "admin" ? "Admin" : "User"}
                  </p>
                  {person.id !== selfId && !person.banned ? <RevokeButton userId={person.id} email={person.email} /> : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}

function RevokeButton({ userId, email }: { userId: string; email: string }) {
  const [state, action, pending] = useActionState(revokeUserAction, initial);
  return (
    <form action={action}>
      <input type="hidden" name="userId" value={userId} />
      <input type="hidden" name="email" value={email} />
      <button
        type="submit"
        disabled={pending}
        className="rounded-full border border-line px-3 py-1.5 text-sm text-heading disabled:opacity-60"
      >
        {pending ? "Revoking…" : "Revoke"}
      </button>
      {state.message && !state.ok ? <p className="mt-1 text-xs text-heading">{state.message}</p> : null}
    </form>
  );
}
