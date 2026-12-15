# Sign-in

Leilo Sales HQ uses Neon Managed Auth on the `leilo` Neon project (`plain-grass-49295853`), branch `main` (`br-fancy-river-bc7i3ijo`). Returning users sign in with Google, and only if that email was invited first. Google will still offer every account on the computer. An email that was never invited gets a session from Google and is signed straight back out. There is no password and no guest login.

## Who is admin

Two accounts are admins: Weston Porter (`weston.porter@drinkleilo.com`) and Michael Alfieri (`malfieri05@gmail.com`). Both have the Neon Auth `admin` role. The app only treats those emails as admin, and it does not promote anyone else.

Everyone else is a salesperson (`user`). They do not see the sidebar Admin group (Users, Sources, store list, SKUs). Typing those URLs sends them to `/sales`.

## App routes

- `/login` is the only sign-in page. It is public. Google only.
- Every other page requires a session. The proxy sends unsigned visitors to `/login?next=...`.
- `/users`, `/sources`, `/locator`, and `/skus` are admin-only. A standard user is sent to `/sales`.
- `/reference/ark-brain` stays in the repo. The sidebar never shows it, and that URL always goes to `/sales`.
- Competition, Tracking, Customer service, New Business, Marketing, Finance, and the Ask ARK chatbot stay in the repo. Production hides them and sends those URLs to `/sales`. Local `next dev` keeps the tabs in a **Not in V.1** folder and still shows the chatbot. Set `NEXT_PUBLIC_WIP_NAV=1` to show them on a Vercel preview.
- `/api/auth/*` is the Neon Auth proxy. Leave it public.
- `/api/webhooks/*` stays public. HeyReach and Symbo still check their own secrets.

## Environment

Set these in `.env.local` and in the Vercel project:

```env
NEON_AUTH_BASE_URL=https://ep-floral-band-bc6ejax5.neonauth.c-16.us-east-1.aws.neon.tech/neondb/auth
NEON_AUTH_COOKIE_SECRET=
```

Generate the cookie secret with `openssl rand -base64 32`. Do not commit it. Neon does not inject this value.

Localhost redirects are allowed on this branch for development. Before a public launch, add the production origin as a trusted domain in Neon Auth and turn localhost off if you do not need it.

Google currently uses Neon’s shared OAuth app, which is for development. For production, create a Google Cloud OAuth client and replace the provider credentials in Neon Auth. Authorized redirect URI comes from the Neon Auth Google setup page for this branch’s auth URL. Production also needs a custom SMTP provider; shared SMTP (`auth@mail.myneon.app`) is for testing invites.

## Invite a person

The admin opens **Users**, enters a name and work email, and sends a link. The app creates that email as a `user` with no password, then Neon emails a magic link (one-time, up to 24 hours). Magic link sign-up for unknown emails stays off, so a stranger cannot request their own link.

They click the link and land on `/sales`. No password. The link is one-time and expires in 24 hours, and a stranger cannot request one. Later visits use **Continue with Google** on `/login` with that same email. Any other Google account is turned away.

Sending the link again to an existing email resends it. If that person was revoked, the resend restores access.

Revoke bans the user. Their next request loses the session. It does not delete the account, and it cannot be used on the admin’s own row.

## Rotate Google OAuth

In Neon Console, open the `leilo` project, branch `main`, Auth, and replace the Google client id and secret. Update the Google Cloud redirect URI if the auth host changes. Existing sessions stay valid until they expire or the user signs out.
