"use client"

import { useCallback } from "react"
import { useTiptapEditor } from "../../../hooks/use-tiptap-editor"

function tocPosition(editor: NonNullable<ReturnType<typeof useTiptapEditor>["editor"]>): number | null {
  let found: number | null = null
  editor.state.doc.forEach((node, offset) => {
    if (found == null && node.type.name === "storyToc") found = offset
  })
  return found
}

/** Toolbar button: add the table of contents (one per post); if it exists, jump to it. */
export function TocButton() {
  const { editor } = useTiptapEditor()

  const insert = useCallback(() => {
    if (!editor || !editor.isEditable) return
    const existing = tocPosition(editor)
    if (existing != null) {
      editor.chain().focus().setNodeSelection(existing).scrollIntoView().run()
      return
    }
    // Contents must sit at the top level, not inside a section.
    if (editor.isActive("section")) {
      const { $from } = editor.state.selection
      for (let depth = $from.depth; depth > 0; depth -= 1) {
        if ($from.node(depth).type.name === "section") {
          const after = $from.after(depth)
          editor.chain().focus().insertContentAt(after, { type: "storyToc" }).run()
          return
        }
      }
    }
    editor.chain().focus().insertToc().run()
  }, [editor])

  return (
    <button
      type="button"
      className="tiptap-button"
      data-style="ghost"
      data-testid="blog-toc-insert"
      aria-label="Table of contents"
      title="Table of contents"
      disabled={!editor || !editor.isEditable}
      onClick={insert}
    >
      <span className="tiptap-button-text" style={{ fontSize: "0.75rem", fontWeight: 700 }}>
        Contents
      </span>
    </button>
  )
}
