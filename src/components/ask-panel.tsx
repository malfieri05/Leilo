"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { splitAskText } from "@/lib/ask/catalog";

const STARTERS = [
  { label: "Sales to vs through", text: "What is the difference between sales to and sales through?" },
  { label: "What is a POD?", text: "What is a POD?" },
  { label: "Where is KEHE stock?", text: "Where do I find KEHE stock status?" },
] as const;

export function AskPanel({ id, open }: { id: string; open: boolean }) {
  const pathname = usePathname();
  const { messages, sendMessage, status, error } = useChat({
    transport: new DefaultChatTransport({ api: "/api/chat" }),
  });
  const [input, setInput] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const busy = status === "submitted" || status === "streaming";

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  useEffect(() => {
    const log = logRef.current;
    if (!log || !open) return;
    log.scrollTop = log.scrollHeight;
  }, [messages, status, open]);

  function ask(text: string) {
    const trimmed = text.trim();
    if (!trimmed || busy) return;
    sendMessage({ text: trimmed }, { body: { pathname } });
    setInput("");
  }

  return (
    <section
      id={id}
      role="dialog"
      aria-label="Ask ARK"
      aria-hidden={open ? undefined : true}
      className={`ark-surface fixed right-4 bottom-28 z-40 flex w-[min(calc(100vw-2rem),24rem)] flex-col overflow-hidden rounded-[12px] shadow-[0_24px_48px_rgba(15,23,42,0.18)] ${
        open ? "" : "hidden"
      }`}
    >
      <header className="border-b border-line px-4 py-3">
        <h2 className="font-display text-lg text-heading">Ask ARK</h2>
        <p className="text-xs text-muted">Searches ARK Brain and tabs. Gemini paraphrases if a key is set. Live numbers are not available yet.</p>
      </header>

      <div ref={logRef} role="log" aria-live="polite" className="flex max-h-[min(24rem,calc(100dvh-14rem))] min-h-48 flex-col gap-3 overflow-y-auto px-4 py-3">
        {messages.length === 0 ? (
          <div className="flex flex-wrap gap-2">
            {STARTERS.map((starter) => (
              <button
                key={starter.label}
                type="button"
                disabled={busy}
                onClick={() => ask(starter.text)}
                className="rounded-full border border-line bg-sand px-3 py-1.5 text-left text-xs text-heading transition hover:border-heading/30 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime disabled:opacity-50"
              >
                {starter.label}
              </button>
            ))}
          </div>
        ) : (
          messages.map((message) => (
            <div key={message.id} className={message.role === "user" ? "self-end max-w-[90%]" : "self-start max-w-[95%]"}>
              <p className="sr-only">{message.role === "user" ? "You" : "Ask ARK"}</p>
              <div
                className={
                  message.role === "user"
                    ? "rounded-[12px] bg-sand px-3 py-2 text-sm text-ink"
                    : "text-sm text-ink"
                }
              >
                {message.parts.map((part, index) =>
                  part.type === "text" ? <AskText key={index} text={part.text} /> : null,
                )}
              </div>
            </div>
          ))
        )}
        {busy ? <p className="text-xs text-muted">Thinking…</p> : null}
        {error ? <p className="text-sm text-heading">{error.message}</p> : null}
      </div>

      <form
        className="flex gap-2 border-t border-line p-3"
        onSubmit={(event) => {
          event.preventDefault();
          ask(input);
        }}
      >
        <input
          ref={inputRef}
          value={input}
          onChange={(event) => setInput(event.target.value)}
          disabled={busy}
          placeholder="Ask about ARK"
          aria-label="Message"
          className="min-w-0 flex-1 rounded-[12px] border border-line bg-paper px-3 py-2 text-sm text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime disabled:opacity-60"
        />
        <button
          type="submit"
          disabled={busy || input.trim().length === 0}
          className="rounded-[12px] bg-slate-deep px-3 py-2 text-sm font-medium text-on-chrome focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime disabled:opacity-50"
        >
          Send
        </button>
      </form>
    </section>
  );
}

function AskText({ text }: { text: string }) {
  const parts = splitAskText(text);
  return (
    <p className="whitespace-pre-wrap">
      {parts.map((part, index) =>
        part.kind === "link" ? (
          <Link key={index} href={part.href} className="underline decoration-line underline-offset-2">
            {part.href}
          </Link>
        ) : (
          <span key={index}>{part.text}</span>
        ),
      )}
    </p>
  );
}
