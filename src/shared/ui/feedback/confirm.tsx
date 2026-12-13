import { useEffect, useRef, useSyncExternalStore } from "react";
import { confirmSnapshot, settleConfirm, subscribeConfirm } from "./confirmStore";
import { createPortal } from "react-dom";
import { AlertTriangle, HelpCircle } from "lucide-react";

/** Render once at the app root. */
export function ConfirmHost() {
  const pending = useSyncExternalStore(subscribeConfirm, confirmSnapshot, confirmSnapshot);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!pending) return;
    // Danger: focus Cancel so Enter does not destroy anything by accident.
    (pending.tone === "danger" ? cancelRef : confirmRef).current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        settleConfirm(false);
      }
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [pending]);

  if (!pending) return null;
  const danger = pending.tone === "danger";
  const Icon = danger ? AlertTriangle : HelpCircle;

  return createPortal(
    <div className="fixed inset-0 z-[110] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40" onClick={() => settleConfirm(false)} aria-hidden />
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
        className="relative w-full max-w-md rounded-xl bg-white p-5 shadow-xl"
      >
        <div className="flex gap-3">
          <div
            className={`grid h-10 w-10 shrink-0 place-items-center rounded-full ${
              danger ? "bg-red-50 text-red-600" : "bg-zinc-100 text-zinc-700"
            }`}
          >
            <Icon className="h-5 w-5" aria-hidden />
          </div>
          <div className="min-w-0">
            <h2 id="confirm-title" className="text-base font-semibold text-zinc-900">
              {pending.title}
            </h2>
            {pending.message ? (
              <div className="mt-1 text-sm text-zinc-600 whitespace-pre-line">{pending.message}</div>
            ) : null}
          </div>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <button
            ref={cancelRef}
            type="button"
            onClick={() => settleConfirm(false)}
            className="rounded-lg border border-zinc-200 px-3.5 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400"
          >
            {pending.cancelLabel ?? "Cancel"}
          </button>
          <button
            ref={confirmRef}
            type="button"
            onClick={() => settleConfirm(true)}
            className={`rounded-lg px-3.5 py-2 text-sm font-medium text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 ${
              danger
                ? "bg-red-600 hover:bg-red-700 focus-visible:ring-red-400"
                : "bg-zinc-900 hover:bg-zinc-800 focus-visible:ring-zinc-400"
            }`}
          >
            {pending.confirmLabel ?? (danger ? "Delete" : "Confirm")}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
