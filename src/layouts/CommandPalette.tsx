import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { CornerDownLeft, Search } from "lucide-react";
import type { LucideIcon } from "lucide-react";

export type PaletteEntry = {
  id: string;
  label: string;
  hint: string;
  to: string;
  icon: LucideIcon;
  group: string;
  keywords?: string;
};

function score(entry: PaletteEntry, q: string): number {
  if (!q) return 1;
  const label = entry.label.toLowerCase();
  const hay = `${label} ${entry.hint} ${entry.keywords ?? ""} ${entry.group}`.toLowerCase();
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.every((w) => hay.includes(w))) return 0;
  let s = 1;
  if (label.startsWith(words[0])) s += 3;
  if (label.includes(q.toLowerCase())) s += 2;
  return s;
}

type PaletteProps = {
  open: boolean;
  onClose: () => void;
  entries: PaletteEntry[];
};

/** Ctrl/⌘+K: jump to any page or start a common task by typing. */
export function CommandPalette(props: PaletteProps) {
  // Mounting the body only while open gives it fresh state each time.
  return props.open ? <PaletteBody onClose={props.onClose} entries={props.entries} /> : null;
}

function PaletteBody({ onClose, entries }: Omit<PaletteProps, "open">) {
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const results = useMemo(
    () =>
      entries
        .map((e) => ({ e, s: score(e, q.trim()) }))
        .filter((r) => r.s > 0)
        .sort((a, b) => b.s - a.s)
        .map((r) => r.e),
    [entries, q],
  );

  useEffect(() => {
    requestAnimationFrame(() => inputRef.current?.focus());
  }, []);

  useEffect(() => {
    listRef.current?.querySelector(`[data-idx="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const go = (e: PaletteEntry | undefined) => {
    if (!e) return;
    onClose();
    navigate(e.to);
  };

  let lastGroup = "";
  return createPortal(
    <div className="fixed inset-0 z-[105] flex items-start justify-center p-4 pt-[12vh]">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} aria-hidden />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Search pages and actions"
        className="relative w-full max-w-xl overflow-hidden rounded-xl bg-white shadow-2xl"
        onKeyDown={(ev) => {
          if (ev.key === "Escape") {
            ev.preventDefault();
            onClose();
          } else if (ev.key === "ArrowDown") {
            ev.preventDefault();
            setActive((a) => Math.min(results.length - 1, a + 1));
          } else if (ev.key === "ArrowUp") {
            ev.preventDefault();
            setActive((a) => Math.max(0, a - 1));
          } else if (ev.key === "Enter") {
            ev.preventDefault();
            go(results[active]);
          }
        }}
      >
        <div className="flex items-center gap-2 border-b border-zinc-200 px-4">
          <Search className="h-4 w-4 text-zinc-400" aria-hidden />
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setActive(0);
            }}
            placeholder="Where do you want to go? e.g. “new camp”, “whatsapp”, “lab packages”"
            className="h-12 flex-1 bg-transparent text-sm outline-none placeholder:text-zinc-400"
            aria-label="Search"
          />
          <kbd className="rounded border border-zinc-200 px-1.5 text-[10px] text-zinc-500">Esc</kbd>
        </div>
        <ul ref={listRef} className="max-h-[50vh] overflow-y-auto p-2" role="listbox">
          {results.length === 0 ? (
            <li className="px-3 py-8 text-center text-sm text-zinc-500">Nothing matches “{q}”.</li>
          ) : (
            results.map((e, i) => {
              const header = e.group !== lastGroup && !q ? e.group : null;
              lastGroup = e.group;
              const Icon = e.icon;
              return (
                <li key={e.id} role="presentation">
                  {header ? (
                    <p className="px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wide text-zinc-400">
                      {header}
                    </p>
                  ) : null}
                  <button
                    type="button"
                    role="option"
                    aria-selected={i === active}
                    data-idx={i}
                    onMouseMove={() => setActive(i)}
                    onClick={() => go(e)}
                    className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left ${
                      i === active ? "bg-zinc-100" : ""
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0 text-zinc-500" aria-hidden />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium text-zinc-900">{e.label}</span>
                      <span className="block truncate text-xs text-zinc-500">{e.hint}</span>
                    </span>
                    {i === active ? <CornerDownLeft className="h-3.5 w-3.5 text-zinc-400" aria-hidden /> : null}
                  </button>
                </li>
              );
            })
          )}
        </ul>
        <div className="flex gap-4 border-t border-zinc-100 px-4 py-2 text-[11px] text-zinc-400">
          <span>↑↓ to move</span>
          <span>Enter to open</span>
          <span>Ctrl/⌘ K to open this anytime</span>
        </div>
      </div>
    </div>,
    document.body,
  );
}
