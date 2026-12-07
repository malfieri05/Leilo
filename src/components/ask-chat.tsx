"use client";

import dynamic from "next/dynamic";
import { useEffect, useId, useRef, useState } from "react";

const AskPanel = dynamic(() => import("@/components/ask-panel").then((mod) => mod.AskPanel), { ssr: false });

export function AskChat() {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const panelId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <>
      {mounted ? <AskPanel id={panelId} open={open} /> : null}
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => {
          setMounted(true);
          setOpen((current) => !current);
        }}
        aria-label={open ? "Close Ask ARK" : "Ask ARK"}
        className="fixed right-4 bottom-4 z-40 flex size-20 origin-center items-center justify-center rounded-[10px] border border-white bg-slate-deep p-3 shadow-[0_12px_32px_rgba(15,23,42,0.28)] transition-[transform,background-color] duration-200 ease-out hover:scale-[1.06] hover:bg-slate-deep/90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime motion-reduce:transition-none motion-reduce:hover:scale-100"
      >
        <img src="/chatbot%20logo.png" alt="" className="h-full w-full object-contain" />
      </button>
    </>
  );
}
