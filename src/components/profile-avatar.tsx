"use client";

import { useState } from "react";
import { initialsFromName } from "@/lib/auth/user-display";

const sizeClass = {
  sm: "h-9 w-9 text-xs",
  md: "h-11 w-11 text-sm",
} as const;

export function ProfileAvatar({
  name,
  imageUrl,
  size = "md",
  className = "",
}: {
  name: string;
  imageUrl?: string | null;
  size?: keyof typeof sizeClass;
  className?: string;
}) {
  const [imageFailed, setImageFailed] = useState(false);
  const showImage = Boolean(imageUrl?.trim()) && !imageFailed;
  const initials = initialsFromName(name);

  return (
    <span
      className={`relative flex shrink-0 items-center justify-center overflow-hidden rounded-full border border-white/20 bg-white/10 font-display font-semibold uppercase tracking-wide text-on-chrome ${sizeClass[size]} ${className}`}
      aria-hidden
    >
      {showImage ? (
        <img
          src={imageUrl!}
          alt=""
          className="h-full w-full object-cover"
          referrerPolicy="no-referrer"
          onError={() => setImageFailed(true)}
        />
      ) : (
        <span className="text-on-chrome/90">{initials}</span>
      )}
    </span>
  );
}