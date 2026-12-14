import { createContext, useContext, useEffect, useState, type RefObject } from "react";
import type { TocEntry } from "./kit/lib/storyToc";

export type ArticleToc = {
  title: string;
  entries: TocEntry[];
  activeId: string | null;
};

/** Lets BlockView render the mobile "Contents" box where the toc block sits. */
export const ArticleTocContext = createContext<ArticleToc | null>(null);

export function useArticleToc(): ArticleToc | null {
  return useContext(ArticleTocContext);
}

const TOC_JUMP_EVENT = "blog-toc-jump";

/** Scroll to a heading of the article that contains `from` (the clicked contents link). */
export function jumpToHeading(from: HTMLElement, id: string) {
  const article = from.closest(".blog-article-shell");
  const target = article?.querySelector<HTMLElement>(`[id="${CSS.escape(id)}"]`);
  if (!article || !target) return;
  // Tell useActiveHeading which entry was picked: near the end the page cannot scroll far
  // enough for that heading to reach the top, so position alone would pick a later one.
  article.dispatchEvent(new CustomEvent(TOC_JUMP_EVENT, { detail: id }));
  target.scrollIntoView({ behavior: "smooth", block: "start" });
}

/** Nearest scrolling box (the preview frame), or null for the page itself. */
function scrollParent(element: HTMLElement): HTMLElement | null {
  let current = element.parentElement;
  while (current) {
    const overflow = getComputedStyle(current).overflowY;
    if (overflow === "auto" || overflow === "scroll") return current;
    current = current.parentElement;
  }
  return null;
}

/**
 * Id of the heading the reader is currently in: the last heading whose top has passed the
 * upper third of the view. Before the first heading, the first entry; at the very bottom, the last.
 */
export function useActiveHeading(ids: string[], rootRef: RefObject<HTMLElement | null>): string | null {
  const [active, setActive] = useState<string | null>(ids[0] || null);
  const key = ids.join("|");

  useEffect(() => {
    const root = rootRef.current;
    const list = key ? key.split("|") : [];
    if (!root || !list.length) return;
    const scroller = scrollParent(root);
    const target: HTMLElement | Window = scroller || window;
    let frame = 0;
    // After a contents click, keep that entry until the jump's scrolling stops and the reader scrolls again.
    let picked: string | null = null;
    let settled = false;
    let settleTimer = 0;

    const update = () => {
      frame = 0;
      if (picked) return;
      const headings = list
        .map((id) => root.querySelector<HTMLElement>(`[id="${CSS.escape(id)}"]`))
        .filter((el): el is HTMLElement => Boolean(el));
      if (!headings.length) return;
      const viewTop = scroller ? scroller.getBoundingClientRect().top : 0;
      const viewHeight = scroller ? scroller.clientHeight : window.innerHeight;
      const atBottom = scroller
        ? scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 4
        : window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 4;
      if (atBottom) {
        setActive(headings[headings.length - 1].id);
        return;
      }
      const line = viewTop + viewHeight * 0.3;
      let current = headings[0];
      for (const heading of headings) {
        if (heading.getBoundingClientRect().top <= line) current = heading;
        else break;
      }
      setActive(current.id);
    };
    const onScroll = () => {
      if (picked) {
        if (settled) {
          picked = null;
        } else {
          window.clearTimeout(settleTimer);
          settleTimer = window.setTimeout(() => {
            settled = true;
          }, 200);
          return;
        }
      }
      if (!frame) frame = requestAnimationFrame(update);
    };
    const onJump = (event: Event) => {
      const id = (event as CustomEvent<string>).detail;
      if (!list.includes(id)) return;
      picked = id;
      settled = false;
      window.clearTimeout(settleTimer);
      settleTimer = window.setTimeout(() => {
        settled = true;
      }, 600);
      setActive(id);
    };

    frame = requestAnimationFrame(update);
    root.addEventListener(TOC_JUMP_EVENT, onJump);
    target.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      window.clearTimeout(settleTimer);
      root.removeEventListener(TOC_JUMP_EVENT, onJump);
      target.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [key, rootRef]);

  return ids.includes(active || "") ? active : ids[0] || null;
}
