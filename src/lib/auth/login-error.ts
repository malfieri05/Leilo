/**
 * Why a sign-in failed, in plain words for the sign-in page. The code arrives as `?error=` on /login: Neon Auth adds
 * it to the errorCallbackURL after Google, and the proxy sets its own two codes below.
 */

/** Set by the proxy: Google worked, but the email is not in access_emails. */
export const NOT_INVITED = "not_invited";
/** Set by the proxy: Google worked, but the app could not turn the result into a session. */
export const SESSION_NOT_CREATED = "session_not_created";
/** Google's own code for closing or declining its sign-in page. */
export const CANCELLED = "access_denied";

const SESSION_VERIFIER = "neon_auth_session_verifier";

const NOT_INVITED_MESSAGE =
  "This email isn't invited to ARK. Ask an admin to add you, and sign in with the exact email you were invited with.";
const NOT_LINKED_MESSAGE =
  "Your account exists but isn't verified yet. Ask an admin to re-invite you from Admin → Users: remove your email, then invite it again.";

const MESSAGES = new Map([
  [NOT_INVITED, NOT_INVITED_MESSAGE],
  ["denied", NOT_INVITED_MESSAGE], // the proxy's code before Dec 2026, in case an old link is reopened
  ["signup_disabled", NOT_INVITED_MESSAGE],
  ["account_not_linked", NOT_LINKED_MESSAGE],
  [CANCELLED, "Sign-in was cancelled. Try again."],
]);

/** Null when there is no error. A repeated `error` uses the last one: Neon Auth adds its code at the end. */
export function loginErrorMessage(value: string | string[] | undefined): string | null {
  const raw = Array.isArray(value) ? value.at(-1) : value;
  if (!raw) return null;
  const code = safeCode(raw);
  return MESSAGES.get(code) ?? `Sign-in didn't finish. Try again, or send this code to an admin: ${code}`;
}

/** The code for a failure before the browser leaves for Google. */
export function clientErrorCode(error: unknown): string {
  const { code, message, status } = (error ?? {}) as { code?: unknown; message?: unknown; status?: unknown };
  if (typeof message === "string" && /cancel|popup was closed/i.test(message)) return CANCELLED;
  if (typeof code === "string" && code) return code;
  if (typeof status === "number" && status > 0) return `http_${status}`;
  return "could_not_reach_sign_in";
}

/** Must not carry an `error` of its own, which would hide the real one. */
export function loginErrorCallback(next: string) {
  return `/login?next=${encodeURIComponent(next)}`;
}

/**
 * Someone back from Google whose session could not be created: adds the error to the login URL and drops the used
 * one-time verifier, so the next try does not send it again. Returns the page to open after signing in.
 */
export function markFailedReturn(login: URL, requested: URL) {
  if (!requested.searchParams.has(SESSION_VERIFIER)) return `${requested.pathname}${requested.search}`;
  login.searchParams.delete(SESSION_VERIFIER);
  login.searchParams.set("error", SESSION_NOT_CREATED);
  const page = new URL(requested);
  page.searchParams.delete(SESSION_VERIFIER);
  return `${page.pathname}${page.search}`;
}

/** The code comes from the address bar, so only code-like text is shown. */
function safeCode(raw: string) {
  const code = raw.trim().toLowerCase();
  return /^[a-z0-9_-]{1,64}$/.test(code) ? code : "unknown";
}
