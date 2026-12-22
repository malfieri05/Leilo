"use client";

import { useState, useTransition, type FormEvent } from "react";
import {
  inviteUserAction,
  removeUserAction,
  sendInviteAction,
  setAdminAction,
  setOwnerAction,
  type UserActionResult,
} from "@/app/(dashboard)/admin/users/actions";
import { DataTable, EmptyRows, Td, Th } from "@/components/directory/directory-ui";
import { Panel } from "@/components/panel";
import { SlideToggle } from "@/components/slide-toggle";
import { EMAIL_SERVICE } from "@/config/users";
import type { OwnerOption } from "@/lib/users/load";
import { inviteMessage } from "@/lib/users/rules";
import type { LogEntry, Person } from "@/lib/users/store";

const ON_OFF: { id: "off" | "on"; label: string }[] = [
  { id: "off", label: "Off" },
  { id: "on", label: "On" },
];

type Notice = { ok: boolean; message: string; copyFor?: string };

export function UsersPage({
  me,
  people,
  log,
  owners,
  emailReady,
}: {
  me: string;
  people: Person[];
  log: LogEntry[];
  owners: OwnerOption[];
  emailReady: boolean;
}) {
  const [notice, setNotice] = useState<Notice | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [busy, startTransition] = useTransition();

  const run = (action: () => Promise<UserActionResult>, after?: (result: UserActionResult) => void) =>
    startTransition(async () => {
      try {
        const result = await action();
        setNotice(result);
        after?.(result);
      } catch {
        setNotice({ ok: false, message: "That did not go through. Refresh the page and try again." });
      }
    });

  const sendInvite = async (email: string) => {
    if (emailReady) {
      run(() => sendInviteAction(email));
      return;
    }
    try {
      await navigator.clipboard.writeText(inviteMessage(email).text);
      setNotice({
        ok: true,
        message: `Invite for ${email} copied. Paste it into an email or a chat. To have the app email it, set up ${EMAIL_SERVICE.name}: add ${EMAIL_SERVICE.keyVar} and ${EMAIL_SERVICE.fromVar} in Vercel.`,
      });
    } catch {
      setNotice({ ok: false, message: "The browser blocked the clipboard. Copy the invite below.", copyFor: email });
    }
  };
  const inviteLabel = emailReady ? "Send invite" : "Copy invite";

  return (
    <div className="flex flex-col gap-6">
      {notice ? (
        <div className="flex items-start justify-between gap-3 rounded-[14px] border border-line bg-card px-4 py-3 text-sm" role={notice.ok ? "status" : "alert"}>
          <div className="min-w-0">
            <p className={notice.ok ? "text-ink" : "text-hibiscus"}>{notice.message}</p>
            {notice.copyFor ? (
              <textarea readOnly rows={6} className="field mt-2 w-full" aria-label="Invite text" value={inviteMessage(notice.copyFor).text} />
            ) : null}
          </div>
          <button type="button" className="shrink-0 text-muted hover:text-heading" aria-label="Dismiss" onClick={() => setNotice(null)}>
            ×
          </button>
        </div>
      ) : null}

      <InviteForm
        owners={owners}
        busy={busy}
        onInvite={(input, done) =>
          run(
            () => inviteUserAction(input),
            (result) => {
              if (result.ok) done();
            },
          )
        }
      />

      <Panel
        title="Users"
        action={`${people.length} invited, ${people.filter((person) => person.admin).length} admins`}
        infoTip="Everyone who can sign in. Admins can open this page and every rep's book on My Accounts. HubSpot owner decides whose book opens on My Accounts."
      >
        <DataTable>
          <thead>
            <tr>
              <Th>Email</Th>
              <Th>Name</Th>
              <Th>Admin</Th>
              <Th info="Auto is the HubSpot owner with the same email as the sign-in. Pick someone when the two emails differ.">HubSpot owner</Th>
              <Th>Date added</Th>
              <Th info="The last time they went through Google sign-in. People stay signed in for days, so they may have used the site since.">
                Last sign-in
              </Th>
              <th data-csv-skip="" aria-label="Actions" />
            </tr>
          </thead>
          <tbody>
            {people.map((person) => {
              const self = person.email === me;
              return (
                <tr key={person.email}>
                  <Td>
                    <span className="font-semibold text-heading">{person.email}</span>
                    {self ? <span className="badge badge-neutral ml-2">You</span> : null}
                  </Td>
                  <Td muted>{person.name ?? "—"}</Td>
                  <Td>
                    {self ? (
                      <span title="Ask another admin to change this.">On</span>
                    ) : (
                      <fieldset disabled={busy}>
                        <SlideToggle
                          label={`Admin for ${person.email}`}
                          size="compact"
                          value={person.admin ? "on" : "off"}
                          options={ON_OFF}
                          onChange={(next) => {
                            if ((next === "on") !== person.admin) run(() => setAdminAction(person.email, next === "on"));
                          }}
                        />
                      </fieldset>
                    )}
                  </Td>
                  <Td>
                    <OwnerSelect
                      label={`HubSpot owner for ${person.email}`}
                      email={person.email}
                      value={person.ownerId ?? ""}
                      owners={owners}
                      disabled={busy}
                      onChange={(ownerId) => run(() => setOwnerAction(person.email, ownerId))}
                    />
                  </Td>
                  <Td muted>
                    {when(person.addedAt)}
                  </Td>
                  <Td muted>
                    {person.lastSignIn ? (
                      <>
                        {when(person.lastSignIn)}
                        <span className="block text-xs">{clock(person.lastSignIn)}</span>
                      </>
                    ) : (
                      "Never"
                    )}
                  </Td>
                  <td data-csv-skip="">
                    {confirming === person.email ? (
                      <div className="flex items-center justify-end gap-2" role="group" aria-label={`Remove ${person.email}?`}>
                        <span className="whitespace-nowrap text-heading">Remove access?</span>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          disabled={busy}
                          onClick={() => run(() => removeUserAction(person.email), () => setConfirming(null))}
                        >
                          Yes, remove
                        </button>
                        <button type="button" className="btn btn-secondary btn-sm" autoFocus onClick={() => setConfirming(null)}>
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center justify-end gap-2">
                        <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => sendInvite(person.email)}>
                          {inviteLabel}
                        </button>
                        {self ? null : (
                          <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => setConfirming(person.email)}>
                            Remove
                          </button>
                        )}
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </DataTable>
      </Panel>

      <Panel title="Change log" infoTip="The last 50 changes to who can sign in, who is an admin and whose accounts they open.">
        {log.length ? (
          <DataTable>
            <thead>
              <tr>
                <Th>When</Th>
                <Th>Who</Th>
                <Th>Change</Th>
                <Th>User</Th>
                <Th>Detail</Th>
              </tr>
            </thead>
            <tbody>
              {log.map((entry) => (
                <tr key={entry.id}>
                  <Td nowrap muted>
                    {when(entry.at)}, {clock(entry.at)}
                  </Td>
                  <Td>{entry.actor}</Td>
                  <Td>{CHANGE_LABEL[entry.action] ?? entry.action}</Td>
                  <Td>{entry.target}</Td>
                  <Td muted>{entry.detail ?? "—"}</Td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        ) : (
          <EmptyRows>No changes yet. Everyone above was invited before this page existed.</EmptyRows>
        )}
      </Panel>
    </div>
  );
}

const CHANGE_LABEL: Record<string, string> = {
  invited: "Invited",
  removed: "Removed",
  "admin on": "Admin on",
  "admin off": "Admin off",
  owner: "HubSpot owner set",
  "invite emailed": "Invite emailed",
};

function InviteForm({
  owners,
  busy,
  onInvite,
}: {
  owners: OwnerOption[];
  busy: boolean;
  onInvite: (input: { email: string; name: string; admin: boolean; ownerId: string }, done: () => void) => void;
}) {
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [admin, setAdmin] = useState(false);
  const [ownerId, setOwnerId] = useState("");

  const submit = (event: FormEvent) => {
    event.preventDefault();
    onInvite({ email, name, admin, ownerId }, () => {
      setEmail("");
      setName("");
      setAdmin(false);
      setOwnerId("");
    });
  };

  return (
    <Panel title="Invite user" csv={false}>
      <form onSubmit={submit} className="flex flex-wrap items-end gap-x-4 gap-y-3 text-sm">
        <label className="flex w-full flex-col gap-1 sm:w-72">
          <span className="text-xs text-muted">Google account email</span>
          <input type="email" required autoComplete="off" className="field !min-h-8 !py-1" value={email} onChange={(event) => setEmail(event.target.value)} />
        </label>
        <label className="flex w-full flex-col gap-1 sm:w-52">
          <span className="text-xs text-muted">Name (optional)</span>
          <input type="text" autoComplete="off" maxLength={120} className="field !min-h-8 !py-1" value={name} onChange={(event) => setName(event.target.value)} />
        </label>
        <div className="flex flex-col gap-1">
          <span className="text-xs text-muted">HubSpot owner (optional)</span>
          <OwnerSelect label="HubSpot owner" email={email.trim().toLowerCase()} value={ownerId} owners={owners} disabled={busy} onChange={setOwnerId} />
        </div>
        <div className="flex flex-col gap-1">
          <span className="text-xs text-muted">Admin</span>
          <SlideToggle label="Admin" value={admin ? "on" : "off"} options={ON_OFF} onChange={(next) => setAdmin(next === "on")} />
        </div>
        <button type="submit" className="btn btn-primary" disabled={busy}>
          Invite user
        </button>
      </form>
    </Panel>
  );
}

function OwnerSelect({
  label,
  email,
  value,
  owners,
  disabled,
  onChange,
}: {
  label: string;
  email: string;
  value: string;
  owners: OwnerOption[];
  disabled: boolean;
  onChange: (ownerId: string) => void;
}) {
  const match = owners.find((owner) => owner.email === email);
  return (
    <select
      aria-label={label}
      className="field !min-h-8 w-auto max-w-[10.5rem] !py-1 text-sm"
      value={value}
      disabled={disabled || owners.length === 0}
      onChange={(event) => onChange(event.target.value)}
    >
      <option value="">{owners.length === 0 ? "HubSpot owners unavailable" : match ? `${match.name} (auto)` : "None"}</option>
      {value && !owners.some((owner) => owner.id === value) ? <option value={value}>Owner {value}</option> : null}
      {owners.map((owner) => (
        <option key={owner.id} value={owner.id}>
          {owner.name}
        </option>
      ))}
    </select>
  );
}

/** Pacific time, so the server and the browser print the same text. */
function when(iso: string) {
  return new Date(iso).toLocaleDateString("en-US", { timeZone: "America/Los_Angeles", month: "short", day: "numeric", year: "numeric" });
}

function clock(iso: string) {
  return new Date(iso).toLocaleTimeString("en-US", { timeZone: "America/Los_Angeles", hour: "numeric", minute: "2-digit", timeZoneName: "short" });
}
