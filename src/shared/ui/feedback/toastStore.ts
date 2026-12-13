/** Toast store (no React components here, so fast refresh keeps working). */
export type ToastTone = "success" | "error" | "info" | "warning";

export type ToastAction = {
  label: string;
  /** Route to open. */
  to?: string;
  onClick?: () => void;
};

export type ToastItem = {
  id: number;
  tone: ToastTone;
  title: string;
  description?: string;
  /** Suggested next steps shown as buttons. */
  actions?: ToastAction[];
  /** ms; 0 keeps it until closed. Toasts with actions stay longer by default. */
  duration: number;
};

type ToastInput = Omit<ToastItem, "id" | "tone" | "duration"> & { duration?: number };

let items: ToastItem[] = [];
let nextId = 1;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function push(tone: ToastTone, input: ToastInput | string): number {
  const base: ToastInput = typeof input === "string" ? { title: input } : input;
  const id = nextId++;
  const duration =
    base.duration ?? (base.actions?.length ? 10000 : tone === "error" ? 8000 : 4500);
  items = [...items.slice(-4), { ...base, id, tone, duration }];
  emit();
  return id;
}

export function dismissToast(id: number) {
  items = items.filter((t) => t.id !== id);
  emit();
}

/**
 * Show a short message after something happens. Add `actions` to suggest what to do next,
 * e.g. toast.success({ title: "Engagement created", actions: [{ label: "Add participants", to: "..." }] }).
 */
export const toast = {
  success: (input: ToastInput | string) => push("success", input),
  error: (input: ToastInput | string) => push("error", input),
  info: (input: ToastInput | string) => push("info", input),
  warning: (input: ToastInput | string) => push("warning", input),
};

export const subscribeToasts = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
export const toastSnapshot = () => items;

