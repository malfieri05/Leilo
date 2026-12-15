"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { authClient } from "@/lib/auth/client";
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
        className={`rounded-full p-0 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime ${
          open ? "ring-2 ring-lime/50 ring-offset-2 ring-offset-slate-deep" : "hover:opacity-90"
        }`}
      >
        <ProfileAvatar
          name={display.name}
          imageUrl={display.imageUrl}
          size="sm"
          className={open ? "border-lime/40" : ""}
        />
      </button>

      {open ? (
        <div
          id={panelId}
          role="menu"
          aria-label="Profile"
          className="absolute right-0 top-[calc(100%+0.5rem)] z-50 w-[min(100vw-2rem,18.5rem)] overflow-hidden rounded-[12px] border border-white/15 bg-slate-deep text-on-chrome shadow-[0_24px_48px_rgba(0,0,0,0.35)]"
        >
          <div className="border-b border-white/10 px-4 py-4">
            <UserIdentity name={display.name} email={display.email} imageUrl={display.imageUrl} />
          </div>

          <div className="border-b border-white/10 px-4 pt-3 pb-2">
            <p className="text-center text-sm font-medium tracking-tight text-on-chrome/55">Internal dashboard HQ</p>
            {user ? (
              <p className="mt-1 text-center text-xs text-on-chrome/45">
                {user.role === "admin" ? "Admin user" : "Standard user"}
              </p>
            ) : null}
          </div>

          <div className="border-b border-white/10 px-4 py-3">
            <ThemeSwitch />
          </div>

          <div className="p-3">
            <button
              type="button"
              role="menuitem"
              className="w-full rounded-lg border border-white/20 bg-white/[0.06] px-3 py-2.5 text-center text-sm font-medium text-on-chrome transition hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime"
              onClick={() => {
                close();
                void authClient.signOut().finally(() => {
                  window.location.assign("/login");
                });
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

function UserIdentity({ name, email, imageUrl }: { name: string; email: string; imageUrl: string | null }) {
  return (
    <div className="flex items-center gap-3">
      <ProfileAvatar name={name} imageUrl={imageUrl} size="md" />
      <div className="min-w-0">
        <p className="truncate font-display text-lg leading-tight text-on-chrome">{name}</p>
        <p className="truncate text-sm text-on-chrome/65">{email}</p>
      </div>
    </div>
  );
}
