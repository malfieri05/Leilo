"use client";

export type HeaderToastState = {
  message: string;
  actionLabel?: string;
  onAction?: () => void;
} | null;

export function HeaderToast({ toast, onDismiss }: { toast: HeaderToastState; onDismiss: () => void }) {
  if (!toast) return null;
  return (
    <div
      role="status"
      className="fixed top-[4.5rem] right-4 z-[60] flex max-w-sm items-start gap-3 rounded-[12px] border border-white/15 bg-slate-deep px-4 py-3 text-sm text-on-chrome shadow-[0_24px_48px_rgba(0,0,0,0.35)]"
    >
      <p className="min-w-0 flex-1">{toast.message}</p>
      {toast.actionLabel && toast.onAction ? (
        <button
          type="button"
          className="shrink-0 rounded-[10px] border border-white/20 px-2.5 py-1 text-sm text-on-chrome transition-colors hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime"
          onClick={toast.onAction}
        >
          {toast.actionLabel}
        </button>
      ) : null}
      <button
        type="button"
        aria-label="Dismiss"
        className="shrink-0 text-on-chrome/70 transition-colors hover:text-on-chrome focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime"
        onClick={onDismiss}
      >
        ×
      </button>
    </div>
  );
}
