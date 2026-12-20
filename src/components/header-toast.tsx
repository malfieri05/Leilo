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
      className="menu-surface fixed top-[4.5rem] right-4 z-[60] flex max-w-sm items-start gap-3 px-4 py-3 text-sm text-heading"
    >
      <p className="min-w-0 flex-1">{toast.message}</p>
      {toast.actionLabel && toast.onAction ? (
        <button
          type="button"
          className="btn btn-secondary btn-sm shrink-0"
          onClick={toast.onAction}
        >
          {toast.actionLabel}
        </button>
      ) : null}
      <button
        type="button"
        aria-label="Dismiss"
        className="shrink-0 text-muted transition-colors hover:text-heading"
        onClick={onDismiss}
      >
        ×
      </button>
    </div>
  );
}
