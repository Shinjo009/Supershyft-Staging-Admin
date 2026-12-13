import type { ReactNode } from "react";

export type ConfirmOptions = {
  title: string;
  /** Plain-language consequence: what will happen if they say yes. */
  message?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  /** "danger" for deletes and anything that cannot be undone. */
  tone?: "default" | "danger";
};

type Pending = ConfirmOptions & { resolve: (ok: boolean) => void };

let current: Pending | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

/**
 * Ask the user to confirm. Resolves true when they confirm.
 *   if (!(await confirmDialog({ title: "Delete package?", tone: "danger" }))) return;
 */
export function confirmDialog(opts: ConfirmOptions | string): Promise<boolean> {
  const o: ConfirmOptions = typeof opts === "string" ? { title: opts } : opts;
  if (current) current.resolve(false);
  return new Promise((resolve) => {
    current = { ...o, resolve };
    emit();
  });
}

export function settleConfirm(ok: boolean) {
  const c = current;
  current = null;
  emit();
  c?.resolve(ok);
}

export const subscribeConfirm = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
export const confirmSnapshot = () => current;

