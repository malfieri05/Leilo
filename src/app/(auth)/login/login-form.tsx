"use client";

import { useState } from "react";
import { authClient } from "@/lib/auth/client";

const LOGIN_LOGO_SRC = "/LeiloW2.png";

export function LoginForm({ next, initialError }: { next: string; initialError: string | null }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(initialError);

  function continueAsGuest() {
    setPending(true);
    setError(null);
    const url = `/api/auth/guest?next=${encodeURIComponent(next)}`;
    window.location.assign(url);
  }

  async function continueWithGoogle() {
    setPending(true);
    setError(null);
    const result = await authClient.signIn.social({
      provider: "google",
      callbackURL: next,
      errorCallbackURL: `/login?error=denied&next=${encodeURIComponent(next)}`,
    });
    if (result.error) {
      setError(loginErrorMessage(result.error.message));
      setPending(false);
    }
  }

  return (
    <div className="relative z-10 flex w-full max-w-[24rem] flex-col items-center">
      <img
        src={LOGIN_LOGO_SRC}
        alt="Leilo"
        className="mb-10 h-auto w-full max-w-[17.5rem] object-contain"
        width={280}
        height={72}
      />

      <div className="w-full rounded-2xl border border-white/[0.12] bg-white/[0.04] px-8 py-9 text-center shadow-[0_32px_64px_rgba(0,0,0,0.35)] backdrop-blur-sm">
        <div className="mb-5">
          <h1 className="font-display text-[1.65rem] font-semibold tracking-tight text-sky sm:text-2xl">
            Internal dashboard HQ
          </h1>
          <div
            className="mx-auto mt-4 h-px w-[min(100%,13.5rem)] bg-gradient-to-r from-transparent via-sky/55 to-transparent"
            aria-hidden
          />
        </div>
        <p className="font-display text-lg font-bold text-on-chrome">Sign in</p>
        <p className="mt-2 text-sm leading-relaxed text-on-chrome/60">
          Invite only. Use the Google account your admin added.
        </p>

        {error ? (
          <p
            className="mt-5 rounded-xl border border-sale/35 bg-sale/10 px-3.5 py-2.5 text-left text-sm leading-snug text-on-chrome"
            role="alert"
          >
            {error}
          </p>
        ) : null}

        <button
          type="button"
          onClick={continueAsGuest}
          disabled={pending}
          className="mt-7 inline-flex w-full items-center justify-center rounded-full border border-white/20 bg-white/[0.06] px-4 py-3.5 text-sm font-semibold text-on-chrome transition hover:bg-white/10 disabled:cursor-wait disabled:opacity-70"
        >
          Continue as guest
        </button>

        <button
          type="button"
          onClick={continueWithGoogle}
          disabled={pending}
          className="mt-3 inline-flex w-full items-center justify-center gap-3 rounded-full border border-white/10 bg-paper px-4 py-3.5 text-sm font-semibold text-heading shadow-[0_2px_12px_rgba(0,0,0,0.12)] transition hover:bg-sand hover:shadow-[0_4px_20px_rgba(0,0,0,0.18)] disabled:cursor-wait disabled:opacity-70"
        >
          <GoogleMark />
          {pending ? "Opening Google…" : "Continue with Google"}
        </button>

        <p className="mt-6 text-xs leading-relaxed text-on-chrome/45">
          No access? Ask an admin to invite your work email, then sign in again.
        </p>
      </div>
    </div>
  );
}

function loginErrorMessage(message: string | undefined) {
  const text = (message ?? "").toLowerCase();
  if (text.includes("sign") && text.includes("disabled")) {
    return "This Google account is not on the invite list. Ask an admin to add your work email.";
  }
  if (text.includes("cancel")) return "Google sign-in was cancelled.";
  return "Sign in did not complete. Try again.";
}

function GoogleMark() {
  return (
    <svg viewBox="0 0 18 18" aria-hidden className="h-4 w-4 shrink-0">
      <path fill="#4285F4" d="M17.6 9.2c0-.6-.1-1.2-.2-1.8H9v3.4h4.8a4.1 4.1 0 0 1-1.8 2.7v2.2h2.9c1.7-1.6 2.7-3.9 2.7-6.5z" />
      <path fill="#34A853" d="M9 18c2.4 0 4.5-.8 6-2.2l-2.9-2.2c-.8.6-1.9.9-3.1.9-2.4 0-4.4-1.6-5.1-3.8H.9v2.3A9 9 0 0 0 9 18z" />
      <path fill="#FBBC05" d="M3.9 10.7A5.4 5.4 0 0 1 3.6 9c0-.6.1-1.2.3-1.7V5H.9A9 9 0 0 0 0 9c0 1.5.3 2.8.9 4l3-2.3z" />
      <path fill="#EA4335" d="M9 3.6c1.3 0 2.5.5 3.4 1.3L15 2.3A9 9 0 0 0 .9 5l3 2.3C4.6 5.2 6.6 3.6 9 3.6z" />
    </svg>
  );
}