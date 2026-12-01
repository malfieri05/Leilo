# Sign-in

Leilo Sales HQ uses Neon Managed Auth on the `leilo` Neon project (`plain-grass-49295853`), branch `main` (`br-fancy-river-bc7i3ijo`). Users sign in with Google. Public sign-up is off. Email and password sign-in is off.

## App routes

- `/login` is the only sign-in page. It is public.
- Every other page requires a session. The proxy sends unsigned visitors to `/login?next=...`.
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

Google currently uses Neon’s shared OAuth app, which is for development. For production, create a Google Cloud OAuth client and replace the provider credentials in Neon Auth. Authorized redirect URI comes from the Neon Auth Google setup page for this branch’s auth URL.

## Invite a person

1. Create the user on the branch before they sign in. With the Neon CLI:

```bash
neon neon-auth user create --project-id plain-grass-49295853 --email weston@leilo.com --name "Weston Porter"
```

2. They open `/login` and choose Continue with Google, using that same email.
3. A Google account that was not created first cannot finish sign-in. The login page tells them to ask an admin.

To remove access, delete that Neon Auth user. Their next request loses the session.

## Rotate Google OAuth

In Neon Console, open the `leilo` project, branch `main`, Auth, and replace the Google client id and secret. Update the Google Cloud redirect URI if the auth host changes. Existing sessions stay valid until they expire or the user signs out.
