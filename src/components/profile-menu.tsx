"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { ProfileAvatar } from "@/components/profile-avatar";
import { ThemeSwitch } from "@/components/theme-toggle";
import type { SessionUser } from "@/lib/auth/types";

export function ProfileMenu({ user }: { user: SessionUser | null }) {
  const display = user ?? { name: "Signed out", email: "No active session", imageUrl: null };
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const panelId = useId();

  const close = useCallback(() => setOpen(false), []);

  useEffect(() => {
    if (!open) return;
    loadAuthClient().catch(() => undefined);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    const onPointer = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Node) || !rootRef.current?.contains(target)) close();
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onPointer);
    };
  }, [open, close]);

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-label="Open profile menu"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((current) => !current)}
        className={`rounded-full p-0 transition-colors ${
          open ? "ring-2 ring-sky ring-offset-2 ring-offset-canvas" : "hover:opacity-90"
        }`}
      >
        <ProfileAvatar
          name={display.name}
          imageUrl={display.imageUrl}
          size="sm"
          className={open ? "border-sky/60" : ""}
        />
      </button>

      {open ? (
        <div
          id={panelId}
          role="menu"
          aria-label="Profile"
          className="menu-surface absolute right-0 top-[calc(100%+0.5rem)] z-50 w-[min(100vw-2rem,18.5rem)] overflow-hidden"
        >
          <div className="border-b border-line px-4 py-4">
            <UserIdentity name={display.name} email={display.email} imageUrl={display.imageUrl} />
          </div>

          <div className="border-b border-line px-4 pt-3 pb-2">
            <p className="text-center text-sm font-medium tracking-tight text-muted">Internal dashboard HQ</p>
          </div>

          <div className="border-b border-line px-4 py-3">
            <ThemeSwitch />
          </div>

          <div className="p-3">
            <button
              type="button"
              role="menuitem"
              className="btn btn-secondary w-full"
              onClick={() => {
                close();
                void loadAuthClient().then(
                  ({ authClient }) =>
                    authClient.signOut().finally(() => {
                      window.location.assign("/login");
                    }),
                  // The library did not load (an old page after a deploy): reload, still signed in, so the next try works.
                  () => window.location.reload(),
                );
              }}
            >
              Sign out
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** The sign-in library is only needed to sign out, so pages load it when the menu opens, not with every page. */
function loadAuthClient() {
  return import("@/lib/auth/client");
}

function UserIdentity({ name, email, imageUrl }: { name: string; email: string; imageUrl: string | null }) {
  return (
    <div className="flex items-center gap-3">
      <ProfileAvatar name={name} imageUrl={imageUrl} size="md" />
      <div className="min-w-0">
        <p className="truncate font-display text-lg leading-tight text-heading">{name}</p>
        <p className="truncate text-sm text-muted">{email}</p>
      </div>
    </div>
  );
}
