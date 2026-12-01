"use client";

import Link from "next/link";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { authClient } from "@/lib/auth/client";
import { ProfileAvatar } from "@/components/profile-avatar";
import type { SessionUser } from "@/lib/auth/types";

type MenuRow = {
  id: string;
  label: string;
  hint?: string;
  href?: string;
  onSelect?: () => void;
  soon?: boolean;
};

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
          className="absolute right-0 top-[calc(100%+0.5rem)] z-50 w-[min(100vw-2rem,18.5rem)] overflow-hidden rounded-[12px] border border-white/15 bg-slate-deep text-paper shadow-[0_24px_48px_rgba(0,0,0,0.35)]"
        >
          <div className="border-b border-white/10 px-4 py-4">
            <UserIdentity name={display.name} email={display.email} imageUrl={display.imageUrl} />
          </div>

          <div className="border-b border-white/10 px-4 pt-3 pb-2">
            <p className="text-center text-sm font-medium tracking-tight text-paper/55">Internal dashboard HQ</p>
          </div>

          <ul className="py-1">
            <li>
              <ProfileMenuItem
                row={{ id: "help", label: "Help", hint: "Business structure notes", href: "/reference/business-structure" }}
                onNavigate={close}
              />
            </li>
          </ul>

          <div className="border-t border-white/10 p-3">
            <button
              type="button"
              role="menuitem"
              className="w-full rounded-lg border border-white/20 bg-white/[0.06] px-3 py-2.5 text-center text-sm font-medium text-paper transition hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime"
              onClick={() => {
                close();
                void fetch("/api/auth/guest", { method: "DELETE" })
                  .catch(() => undefined)
                  .then(() => authClient.signOut())
                  .finally(() => {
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
        <p className="truncate font-display text-lg leading-tight text-paper">{name}</p>
        <p className="truncate text-sm text-paper/65">{email}</p>
      </div>
    </div>
  );
}

function ProfileMenuItem({ row, onNavigate }: { row: MenuRow; onNavigate: () => void }) {
  const content = (
    <>
      <span className="block font-medium">{row.label}</span>
      {row.hint ? <span className="mt-0.5 block text-xs text-paper/55">{row.hint}</span> : null}
    </>
  );

  const shellClass = `flex w-full items-start justify-between gap-2 px-4 py-2.5 text-left text-sm transition-colors ${
    row.soon
      ? "cursor-default text-paper/50"
      : "text-paper/90 hover:bg-white/5 focus-visible:bg-white/5 focus-visible:outline-none"
  }`;

  const soonBadge = row.soon ? (
    <span className="shrink-0 rounded-full bg-white/10 px-2 py-0.5 text-[0.65rem] font-semibold uppercase tracking-wide text-paper/55">
      Soon
    </span>
  ) : null;

  if (row.href && !row.soon) {
    return (
      <Link href={row.href} role="menuitem" className={shellClass} onClick={onNavigate}>
        <span className="min-w-0">{content}</span>
      </Link>
    );
  }

  return (
    <button type="button" role="menuitem" disabled={row.soon} className={shellClass} onClick={row.onSelect}>
      <span className="min-w-0 flex-1">{content}</span>
      {soonBadge}
    </button>
  );
}