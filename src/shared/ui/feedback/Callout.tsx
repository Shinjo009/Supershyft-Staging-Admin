import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, ArrowRight, CheckCircle2, Info, Lightbulb, XCircle } from "lucide-react";

export type CalloutTone = "info" | "warning" | "danger" | "success" | "tip";

const tones: Record<CalloutTone, { box: string; icon: typeof Info; iconClass: string }> = {
  info: { box: "bg-sky-50 border-sky-200 text-sky-900", icon: Info, iconClass: "text-sky-600" },
  warning: { box: "bg-amber-50 border-amber-200 text-amber-900", icon: AlertTriangle, iconClass: "text-amber-600" },
  danger: { box: "bg-red-50 border-red-200 text-red-900", icon: XCircle, iconClass: "text-red-600" },
  success: { box: "bg-emerald-50 border-emerald-200 text-emerald-900", icon: CheckCircle2, iconClass: "text-emerald-600" },
  tip: { box: "bg-zinc-50 border-zinc-200 text-zinc-800", icon: Lightbulb, iconClass: "text-zinc-500" },
};

/** Inline message box. Say what is wrong or worth knowing, and what to do about it. */
export function Callout({
  tone = "info",
  title,
  children,
  action,
  className = "",
}: {
  tone?: CalloutTone;
  title?: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  const t = tones[tone];
  const Icon = t.icon;
  return (
    <div
      role={tone === "danger" ? "alert" : undefined}
      className={`flex gap-2.5 rounded-lg border px-3 py-2.5 text-sm ${t.box} ${className}`}
    >
      <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${t.iconClass}`} aria-hidden />
      <div className="min-w-0 flex-1">
        {title ? <p className="font-medium">{title}</p> : null}
        {children ? <div className={title ? "mt-0.5 opacity-90" : ""}>{children}</div> : null}
        {action ? <div className="mt-2">{action}</div> : null}
      </div>
    </div>
  );
}

export type NextStep = {
  label: string;
  description?: string;
  to?: string;
  onClick?: () => void;
  icon?: typeof Info;
  /** Shown as done (ticked) — keeps the list stable so people see progress. */
  done?: boolean;
};

/** "What to do next" list. Use after creating or finishing something. */
export function NextSteps({
  title = "Next steps",
  steps,
  className = "",
  showProgress = false,
  onDismiss,
}: {
  title?: string;
  steps: NextStep[];
  className?: string;
  /** Show "x of y done" with a bar. */
  showProgress?: boolean;
  onDismiss?: () => void;
}) {
  const visible = steps.filter(Boolean);
  if (!visible.length) return null;
  const done = visible.filter((s) => s.done).length;
  const pct = Math.round((done / visible.length) * 100);
  return (
    <section className={`rounded-xl border border-zinc-200 bg-white p-4 ${className}`}>
      <div className="flex items-start justify-between gap-3">
        <h3 className="text-sm font-semibold text-zinc-900">
          {title}
          {showProgress ? (
            <span className="ml-2 text-xs font-normal text-zinc-500">
              {done} of {visible.length} done
            </span>
          ) : null}
        </h3>
        {onDismiss ? (
          <button
            type="button"
            onClick={onDismiss}
            className="-mt-1 rounded px-2 py-0.5 text-xs text-zinc-500 hover:bg-zinc-100"
          >
            Hide
          </button>
        ) : null}
      </div>
      {showProgress ? (
        <div className="mt-2 h-1.5 rounded-full bg-zinc-100" aria-hidden>
          <div className="h-1.5 rounded-full bg-emerald-500 transition-all" style={{ width: `${pct}%` }} />
        </div>
      ) : null}
      <ul className="mt-2 divide-y divide-zinc-100">
        {visible.map((s) => {
          const Icon = s.done ? CheckCircle2 : s.icon ?? ArrowRight;
          const body = (
            <>
              <Icon
                className={`mt-0.5 h-4 w-4 shrink-0 ${s.done ? "text-emerald-600" : "text-zinc-400 group-hover:text-zinc-700"}`}
                aria-hidden
              />
              <span className="min-w-0 flex-1">
                <span className={`block text-sm font-medium ${s.done ? "text-zinc-500 line-through" : "text-zinc-900"}`}>
                  {s.label}
                </span>
                {s.description ? <span className="block text-xs text-zinc-500">{s.description}</span> : null}
              </span>
            </>
          );
          const cls = "group flex w-full items-start gap-2.5 py-2 text-left";
          return (
            <li key={s.label}>
              {s.to && !s.done ? (
                <Link to={s.to} className={`${cls} hover:bg-zinc-50 -mx-2 px-2 rounded-lg`}>
                  {body}
                </Link>
              ) : s.onClick && !s.done ? (
                <button type="button" onClick={s.onClick} className={`${cls} hover:bg-zinc-50 -mx-2 px-2 rounded-lg`}>
                  {body}
                </button>
              ) : (
                <div className={cls}>{body}</div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Friendly empty state: what this list is for, and the first thing to do. */
export function EmptyState({
  icon: Icon = Info,
  title,
  description,
  action,
  className = "",
}: {
  icon?: typeof Info;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={`flex flex-col items-center justify-center px-6 py-12 text-center ${className}`}>
      <div className="grid h-11 w-11 place-items-center rounded-full bg-zinc-100 text-zinc-500">
        <Icon className="h-5 w-5" aria-hidden />
      </div>
      <p className="mt-3 text-sm font-semibold text-zinc-900">{title}</p>
      {description ? <p className="mt-1 max-w-sm text-sm text-zinc-500">{description}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}
