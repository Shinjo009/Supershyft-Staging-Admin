import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, Search } from "lucide-react";
import type { BlogAuthor } from "./blogApi";

function roleLabel(author: BlogAuthor): string {
  if (author.role_label === "admin") return "Admin";
  if (author.role_label === "employee") return "Employee";
  if (author.source === "employee") return "Employee";
  return "Author";
}

function matchesQuery(author: BlogAuthor, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const role = roleLabel(author).toLowerCase();
  const haystack = [
    author.name || "",
    author.email || "",
    author.phone || "",
    role,
    author.role_label || "",
    author.source || "",
  ]
    .join(" ")
    .toLowerCase();
  return haystack.includes(q);
}

type AuthorSearchPickerProps = {
  authors: BlogAuthor[];
  value: string;
  onChange: (authorId: string, author: BlogAuthor | null) => void;
  className?: string;
};

export function AuthorSearchPicker({
  authors,
  value,
  onChange,
  className = "",
}: AuthorSearchPickerProps) {
  const listboxId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [coords, setCoords] = useState<{ top: number; left: number; width: number } | null>(null);

  const selected = useMemo(
    () => authors.find((item) => String(item.author_id) === value) || null,
    [authors, value]
  );

  const filtered = useMemo(
    () => authors.filter((item) => matchesQuery(item, query)),
    [authors, query]
  );

  useLayoutEffect(() => {
    if (!open) {
      setCoords(null);
      return;
    }

    const update = () => {
      const trigger = triggerRef.current;
      if (!trigger) return;
      const rect = trigger.getBoundingClientRect();
      const gap = 4;
      const pad = 8;
      const width = Math.max(rect.width, 240);
      // Always open below; shrink height via CSS max-height instead of flipping up.
      const top = Math.min(rect.bottom + gap, window.innerHeight - pad);
      const left = Math.min(Math.max(pad, rect.left), window.innerWidth - width - pad);
      setCoords({ top, left, width });
    };

    update();
    const raf = requestAnimationFrame(update);
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [open, filtered.length]);

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => searchRef.current?.focus(), 0);
    return () => window.clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (rootRef.current?.contains(target) || panelRef.current?.contains(target)) return;
      setOpen(false);
      setQuery("");
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        setQuery("");
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const triggerText = selected
    ? `${selected.name || `Author #${selected.author_id}`} (${roleLabel(selected)})`
    : "Select author";

  const panelMaxHeight = coords
    ? Math.max(160, Math.min(280, window.innerHeight - coords.top - 12))
    : 280;

  return (
    <div ref={rootRef} className={className}>
      <button
        ref={triggerRef}
        type="button"
        className="mt-1 flex w-full items-center justify-between rounded-lg border border-zinc-300 bg-white px-3 py-2 text-left text-sm text-zinc-900 outline-none focus:border-zinc-900"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        onClick={() => {
          setOpen((current) => !current);
          setQuery("");
        }}
      >
        <span className={selected ? "text-zinc-900" : "text-zinc-500"}>{triggerText}</span>
        <ChevronDown className={`h-4 w-4 shrink-0 text-zinc-400 ${open ? "rotate-180" : ""}`} />
      </button>

      {open && coords
        ? createPortal(
            <div
              ref={panelRef}
              id={listboxId}
              role="listbox"
              className="fixed z-[80] overflow-hidden rounded-lg border border-zinc-200 bg-white shadow-lg"
              style={{
                top: coords.top,
                left: coords.left,
                width: coords.width,
                maxHeight: panelMaxHeight,
              }}
            >
              <div className="border-b border-zinc-100 p-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
                  <input
                    ref={searchRef}
                    type="search"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="Search author, admin, employee…"
                    className="w-full rounded-md border border-zinc-300 py-2 pl-8 pr-3 text-sm outline-none focus:border-zinc-900"
                  />
                </div>
              </div>
              <ul className="overflow-y-auto" style={{ maxHeight: panelMaxHeight - 52 }}>
                {authors.length === 0 ? (
                  <li className="px-3 py-3 text-sm text-zinc-500">No authors available</li>
                ) : filtered.length === 0 ? (
                  <li className="px-3 py-3 text-sm text-zinc-500">No matches</li>
                ) : (
                  filtered.map((author) => {
                    const isSelected = value === String(author.author_id);
                    return (
                      <li key={author.author_id} role="option" aria-selected={isSelected}>
                        <button
                          type="button"
                          className={`w-full px-3 py-2 text-left hover:bg-zinc-50 ${
                            isSelected ? "bg-zinc-50" : ""
                          }`}
                          onClick={() => {
                            onChange(String(author.author_id), author);
                            setOpen(false);
                            setQuery("");
                          }}
                        >
                          <div className="text-sm text-zinc-900">
                            {author.name || `Author #${author.author_id}`}
                          </div>
                          <div className="truncate text-xs text-zinc-500">
                            {[roleLabel(author), author.email, author.phone]
                              .filter(Boolean)
                              .join(" · ")}
                          </div>
                        </button>
                      </li>
                    );
                  })
                )}
              </ul>
            </div>,
            document.body
          )
        : null}
    </div>
  );
}
