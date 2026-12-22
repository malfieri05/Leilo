import { SITE_URL } from "@/config/users";

/** Who may change the invite list, and how. No database access, so it can be tested alone. */

export type Member = { email: string; admin: boolean };

export type AccessChange =
  | { kind: "invite" }
  | { kind: "remove" }
  | { kind: "admin"; on: boolean }
  | { kind: "owner" }
  | { kind: "send" };

export const NOT_ADMIN = "Only admins can manage users.";

/** Why this change is not allowed, or null when it is. store.ts checks the same rules again inside each write. */
export function refusal(actor: string, target: string, change: AccessChange, members: readonly Member[]): string | null {
  const admins = members.filter((member) => member.admin).map((member) => member.email);
  if (!admins.includes(actor)) return NOT_ADMIN;
  const member = members.find((entry) => entry.email === target);
  if (change.kind === "invite") return member ? `${target} is already invited.` : null;
  if (!member) return `${target} is not on the list any more.`;
  const losesAdmin = change.kind === "remove" || (change.kind === "admin" && !change.on);
  if (!losesAdmin) return null;
  if (target === actor) {
    return change.kind === "remove" ? "You can't remove yourself. Ask another admin." : "You can't turn off your own admin. Ask another admin.";
  }
  if (member.admin && admins.length <= 1) return "There must be at least one admin.";
  return null;
}

/** The address in lower case, or null when it is not an email address. */
export function inviteEmail(raw: string): string | null {
  const email = raw.trim().toLowerCase();
  return email.length <= 254 && /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;".]{2,}$/.test(email) ? email : null;
}

export function inviteMessage(email: string) {
  return {
    subject: "Your access to Leilo Sales HQ",
    text: [
      "You now have access to Leilo Sales HQ.",
      "",
      `1. Open ${SITE_URL}`,
      `2. Choose Continue with Google and sign in with Google using this email: ${email}`,
      "",
      "Another Google account will not work.",
    ].join("\n"),
  };
}
