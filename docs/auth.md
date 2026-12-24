# Sign-in

Leilo Sales HQ uses Neon Managed Auth on the `ark-weston-db` Neon project (`quiet-wildflower-64243221`), branch `main` (`br-holy-dew-bmoussid`). See `docs/database.md`. Users sign in with Google, and only if their email is on the invite list. Email and password sign-in is off.

## App routes

- `/login` is the only sign-in page. It is public.
- Every other page requires a session. The proxy sends unsigned visitors to `/login?next=...`.
- `/api/auth/*` is the Neon Auth proxy. Leave it public.
- `/api/webhooks/*` stays public. HeyReach and Symbo still check their own secrets.

## Environment

Set these in `.env.local`. On Vercel, the Neon connection sets `NEON_AUTH_BASE_URL`, and `NEON_AUTH_COOKIE_SECRET` is added by hand:

```env
NEON_AUTH_BASE_URL=https://ep-morning-pine-bmvu1cub.neonauth.c-18.us-east-1.aws.neon.tech/neondb/auth
NEON_AUTH_COOKIE_SECRET=
```

Generate the cookie secret with `openssl rand -base64 32`. Do not commit it. Neon does not inject this value.

`https://ark-platform-weston-version.vercel.app` is a trusted domain in Neon Auth. Localhost redirects are also allowed, for development.

Google currently uses Neon’s shared OAuth app, which is for development. For production, create a Google Cloud OAuth client and replace the provider credentials in Neon Auth. Authorized redirect URI comes from the Neon Auth Google setup page for this branch’s auth URL.

## Invite a person

Admins manage this on **Admin ▾ → Users** (`/admin/users`): invite, remove, admin on or off, and HubSpot owner. The rules are in `src/lib/users/rules.ts` and checked again inside each write (`src/lib/users/store.ts`): only admins, never yourself, always at least one admin. Every change is logged in `access_log` and shown on the page.

The invite list is the `access_emails` table. Google sign-in creates a Neon Auth user for any Google account, and Neon's "disable sign-up" setting only covers email and password. So the app checks this list itself, in `src/proxy.ts` on every request and again in `getSessionUser`. There is no guest access.

`scripts/access.mjs` does the same from a terminal. Use it only when no admin can open the page:

```powershell
node --env-file=.env.local scripts/access.mjs add person@leilo.com
```

They open `/login` and choose Continue with Google, using that same email. Anyone else is signed out and sent back to the login page, which says why (see "Sign-in errors").

Inviting someone also gives them a verified Neon Auth user, so Google sign-in works the first time. If you create a Neon Auth user another way (through the Neon API or Console), mark its email as verified (`"emailVerified" = true` in `neon_auth."user"`). Otherwise Neon Auth refuses to attach the person's Google login to it, and the login page shows the `account_not_linked` message below. The 8 users created for the database move on Dec 20, 2026 were fixed this way.

My Accounts opens the book of the HubSpot owner with the same email. When the two emails differ, pick the HubSpot owner on the Users page. An admin can open every rep's book and the Users page (`my_accounts_admin`; there is one kind of admin). Both are stored in `access_emails`, not in code, because the repositories are public.

**Emailing invites:** "Send invite" emails the site link through Resend once `RESEND_API_KEY` and `EMAIL_FROM` are set in Vercel. Until then the button says "Copy invite" and copies the message. The Monday digest will use the same service (`src/lib/users/email.ts`).

Removing someone takes effect within a minute. Their Neon Auth user stays, but the app turns them away.

## Sign-in errors

The login page reads `?error=` and shows plain words. The codes and messages are in `src/lib/auth/login-error.ts`.

| Code | Meaning | Fix |
| --- | --- | --- |
| `not_invited` | Google worked, but the email is not in `access_emails` (set by `src/proxy.ts`) | Invite that exact email |
| `account_not_linked` | A Neon Auth user has this email, but it is not verified | On the Users page, remove the person, then invite them again. Inviting someone already on the list is refused |
| `access_denied` | The person cancelled on Google's page | Try again |
| `session_not_created` | Google worked, but the app could not start a session (set by `src/proxy.ts`) | Try again; check that cookies are allowed and Neon Auth is up |
| Anything else | Shown with its code | Search the code in the Better Auth docs |

Do not put `error=` in the `errorCallbackURL`: Neon Auth adds the real code to that address. If the sign-in state itself is lost or expired, Neon Auth can show its own error page instead of ours.

## Rotate Google OAuth

In Neon Console, open the `ark-weston-db` project, branch `main`, Auth, and replace the Google client id and secret. Update the Google Cloud redirect URI if the auth host changes. Existing sessions stay valid until they expire or the user signs out.
