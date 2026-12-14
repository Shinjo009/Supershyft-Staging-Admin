import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react"
import type { Editor } from "@tiptap/react"
import {
  assignHeadingAnchors,
  buildToc,
  TOC_DEFAULT_TITLE,
  type TocEntry,
} from "../../../lib/storyToc"
import type { StoryBlock } from "../../../lib/storyBlocks"
import "../../../../blogArticle.css"

type SideEntry = TocEntry & { pos: number }
type SideToc = { title: string; entries: SideEntry[] }

/**
 * The post's contents as readers will see them, built live from the headings in the editor.
 * Same rules as View Blog and the API (assignHeadingAnchors + buildToc); null when the post has no contents block.
 */
function readToc(editor: Editor | null): SideToc | null {
  if (!editor) return null
  let tocNode: { title: string; depth: number } | null = null
  const blocks: StoryBlock[] = []
  const positions: number[] = []
  editor.state.doc.descendants((node, pos) => {
    if (node.type.name === "storyToc" && !tocNode) {
      tocNode = { title: String(node.attrs.title ?? ""), depth: Number(node.attrs.depth) === 2 ? 2 : 1 }
      return false
    }
    if (node.type.name === "heading") {
      blocks.push({
        tag: `h${Number(node.attrs.level) || 2}`,
        text: node.textContent,
        attributes: {
          anchor: node.attrs.anchor ?? null,
          tocLabel: node.attrs.tocLabel ?? null,
          tocHidden: node.attrs.tocHidden === true,
        },
      })
      positions.push(pos)
      return false
    }
    return true
  })
  const found = tocNode as { title: string; depth: number } | null
  if (!found) return null

  // Anchors are given in heading order, so the n-th anchored block is the n-th heading.
  const anchored = assignHeadingAnchors(blocks)
  const posById = new Map<string, number>()
  anchored.forEach((block, index) => {
    const id = String(block.attributes?.anchor || "")
    if (id) posById.set(id, positions[index])
  })
  const entries = buildToc([{ tag: "toc", text: found.title, attributes: { depth: found.depth } }, ...anchored])
  return {
    title: found.title.trim() || TOC_DEFAULT_TITLE,
    entries: entries.map((entry) => ({ ...entry, pos: posById.get(entry.id) ?? -1 })),
  }
}


/** Live contents beside the writing area (wide screens), like the article sidebar on View Blog. */
export function EditorTocSidebar({ editor }: { editor: Editor | null }) {
  // Read straight from the editor on every change, including the first load of the post.
  const subscribe = useCallback(
    (notify: () => void) => {
      if (!editor) return () => {}
      editor.on("transaction", notify)
      editor.on("create", notify)
      return () => {
        editor.off("transaction", notify)
        editor.off("create", notify)
      }
    },
    [editor]
  )
  const snapshot = useSyncExternalStore(subscribe, () => JSON.stringify(readToc(editor)))
  const toc = useMemo(() => JSON.parse(snapshot) as SideToc | null, [snapshot])
  const navRef = useRef<HTMLElement>(null)
  const [active, setActive] = useState<string | null>(null)
  // After a contents click, that entry stays highlighted until its scroll stops and the writer scrolls again.
  const picked = useRef<{ settled: boolean; timer: number } | null>(null)

  // Highlight the heading being written in view: the last one above the upper third of the writing area.
  useEffect(() => {
    if (!editor || !toc?.entries.length) return
    const scroller = navRef.current?.closest(".story-scroll") as HTMLElement | null
    if (!scroller) return
    let frame = 0
    const update = () => {
      frame = 0
      const line = scroller.getBoundingClientRect().top + scroller.clientHeight * 0.3
      const atBottom = scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 4
      let current = toc.entries[0].id
      for (const entry of toc.entries) {
        const dom = entry.pos >= 0 ? (editor.view.nodeDOM(entry.pos) as HTMLElement | null) : null
        if (!dom?.getBoundingClientRect) continue
        if (atBottom || dom.getBoundingClientRect().top <= line) current = entry.id
        else break
      }
      setActive(current)
    }
    const onScroll = () => {
      const pick = picked.current
      if (pick) {
        if (!pick.settled) {
          window.clearTimeout(pick.timer)
          pick.timer = window.setTimeout(() => {
            pick.settled = true
          }, 200)
          return
        }
        picked.current = null
      }
      if (!frame) frame = requestAnimationFrame(update)
    }
    frame = requestAnimationFrame(update)
    scroller.addEventListener("scroll", onScroll, { passive: true })
    window.addEventListener("resize", onScroll)
    return () => {
      if (frame) cancelAnimationFrame(frame)
      scroller.removeEventListener("scroll", onScroll)
      window.removeEventListener("resize", onScroll)
    }
  }, [editor, toc])

  if (!editor || !toc) return null

  const jump = (entry: SideEntry) => {
    if (entry.pos < 0) return
    const dom = editor.view.nodeDOM(entry.pos) as HTMLElement | null
    if (picked.current) window.clearTimeout(picked.current.timer)
    const pick = { settled: false, timer: 0 }
    pick.timer = window.setTimeout(() => {
      pick.settled = true
    }, 600)
    picked.current = pick
    setActive(entry.id)
    // Put the cursor at the end of that heading so writing can continue there; focusing first,
    // because focusing scrolls to the cursor and would stop the smooth scroll below.
    const node = editor.state.doc.nodeAt(entry.pos)
    if (node) editor.chain().setTextSelection(entry.pos + node.nodeSize - 1).focus(undefined, { scrollIntoView: false }).run()
    requestAnimationFrame(() => dom?.scrollIntoView?.({ behavior: "smooth", block: "start" }))
  }

  const current = toc.entries.some((entry) => entry.id === active) ? active : toc.entries[0]?.id

  return (
    <nav ref={navRef} className="blog-toc story-side-toc" aria-label={toc.title} data-testid="editor-toc-sidebar">
      <p className="blog-toc-title">{toc.title}</p>
      {toc.entries.length ? (
        <ol className="blog-toc-list">
          {toc.entries.map((entry) => (
            <li key={entry.id} className={entry.level === 2 ? "is-sub" : undefined}>
              <a
                href={`#${entry.id}`}
                className={current === entry.id ? "is-active" : undefined}
                aria-current={current === entry.id ? "location" : undefined}
                onClick={(event) => {
                  event.preventDefault()
                  jump(entry)
                }}
              >
                {entry.label}
              </a>
            </li>
          ))}
        </ol>
      ) : (
        <p className="story-side-toc-empty">Add H1 or H2 headings and they will be listed here.</p>
      )}
    </nav>
  )
}
