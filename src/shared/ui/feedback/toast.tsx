import { useEffect, useSyncExternalStore } from "react";
import { dismissToast, subscribeToasts, toastSnapshot, type ToastItem, type ToastTone } from "./toastStore";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from "lucide-react";

const toneStyles: Record<ToastTone, { icon: typeof Info; ring: string; iconClass: string }> = {
  success: { icon: CheckCircle2, ring: "border-emerald-200", iconClass: "text-emerald-600" },
  error: { icon: XCircle, ring: "border-red-200", iconClass: "text-red-600" },
  info: { icon: Info, ring: "border-sky-200", iconClass: "text-sky-600" },
  warning: { icon: AlertTriangle, ring: "border-amber-200", iconClass: "text-amber-600" },
};

function ToastCard({ item }: { item: ToastItem }) {
  const navigate = useNavigate();
  const { icon: Icon, ring, iconClass } = toneStyles[item.tone];

  useEffect(() => {
    if (!item.duration) return;
    const t = window.setTimeout(() => dismissToast(item.id), item.duration);
    return () => window.clearTimeout(t);
  }, [item.id, item.duration]);

  return (
    <div
      role={item.tone === "error" ? "alert" : "status"}
      className={`pointer-events-auto w-full rounded-xl border ${ring} bg-white p-3 shadow-lg animate-[toast-in_160ms_ease-out]`}
    >
      <div className="flex items-start gap-2.5">
        <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${iconClass}`} aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-zinc-900">{item.title}</p>
          {item.description ? <p className="mt-0.5 text-sm text-zinc-600">{item.description}</p> : null}
          {item.actions?.length ? (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {item.actions.map((a, i) => (
                <button
                  key={a.label}
                  type="button"
                  onClick={() => {
                    dismissToast(item.id);
                    a.onClick?.();
                    if (a.to) navigate(a.to);
                  }}
                  className={
                    i === 0
                      ? "rounded-lg bg-zinc-900 px-2.5 py-1 text-xs font-medium text-white hover:bg-zinc-800"
                      : "rounded-lg border border-zinc-200 px-2.5 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
                  }
                >
                  {a.label}
                </button>
              ))}
            </div>
          ) : null}
        </div>
        <button
          type="button"
          onClick={() => dismissToast(item.id)}
          className="rounded p-0.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700"
          aria-label="Dismiss"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

/** Render once inside the router. */
export function Toaster() {
  const list = useSyncExternalStore(subscribeToasts, toastSnapshot, toastSnapshot);
  if (!list.length) return null;
  return createPortal(
    <div
      className="pointer-events-none fixed bottom-4 right-4 z-[120] flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-2"
      aria-live="polite"
    >
      {list.map((t) => (
        <ToastCard key={t.id} item={t} />
      ))}
    </div>,
    document.body,
  );
}
