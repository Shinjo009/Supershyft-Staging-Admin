"use client"

import { useState } from "react"
import { useEditorState } from "@tiptap/react"
import { Modal } from "../../../../../../shared/ui/Modal"
import { useTiptapEditor } from "../../../hooks/use-tiptap-editor"
import { anchorFromText, cleanAnchor, HEADING_ANCHOR_MAX, HEADING_TOC_LABEL_MAX, slugify } from "../../../lib/storyToc"

const field =
  "mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-zinc-900"

type Draft = { anchor: string; tocLabel: string; tocHidden: boolean }

/** Contents settings of the heading at the cursor: label, hide, and link name. */
export function HeadingTocButton() {
  const { editor } = useTiptapEditor()
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState<Draft>({ anchor: "", tocLabel: "", tocHidden: false })
  const [error, setError] = useState("")
  const state = useEditorState({
    editor,
    selector: ({ editor: current }) => {
      if (!current || !current.isActive("heading")) return null
      const { $from } = current.state.selection
      return { text: $from.parent.textContent, level: Number(current.getAttributes("heading").level) || 2 }
    },
  })

  const inHeading = Boolean(state)
  const suggested = anchorFromText(state?.text || "")

  const start = () => {
    if (!editor || !inHeading) return
    const attrs = editor.getAttributes("heading")
    setDraft({
      anchor: String(attrs.anchor || ""),
      tocLabel: String(attrs.tocLabel || ""),
      tocHidden: attrs.tocHidden === true,
    })
    setError("")
    setOpen(true)
  }

  const save = () => {
    if (!editor) return
    const typed = draft.anchor.trim()
    const anchor = typed ? cleanAnchor(slugify(typed)) : null
    if (typed && !anchor) {
      setError("Use letters, numbers and dashes for the link name.")
      return
    }
    editor
      .chain()
      .focus()
      .setHeadingToc({ anchor, tocLabel: draft.tocLabel.trim(), tocHidden: draft.tocHidden })
      .run()
    setOpen(false)
  }

  const subHeading = (state?.level || 2) >= 4

  return (
    <>
      <button
        type="button"
        className="tiptap-button"
        data-style="ghost"
        data-testid="blog-heading-toc"
        aria-label="Heading contents settings"
        title={inHeading ? "Contents label, hide, and link name for this heading" : "Put the cursor in a heading"}
        disabled={!editor || !editor.isEditable || !inHeading}
        onClick={start}
      >
        <span className="tiptap-button-text" style={{ fontSize: "0.8rem", fontWeight: 700 }}>
          #
        </span>
      </button>
      {open ? (
        <Modal open={open} onClose={() => setOpen(false)} title="Heading in contents" maxWidthClassName="max-w-lg">
          <div className="space-y-4" data-testid="blog-heading-toc-dialog">
            <p className="rounded-lg bg-zinc-50 px-3 py-2 text-sm text-zinc-700">
              “{state?.text || "Heading"}”
              {subHeading ? (
                <span className="mt-1 block text-xs text-amber-700">
                  H4 headings are not listed in the contents. Use H1, H2 or H3.
                </span>
              ) : null}
            </p>
            <label className="block text-sm font-medium text-zinc-700">
              Contents label
              <input
                className={field}
                value={draft.tocLabel}
                maxLength={HEADING_TOC_LABEL_MAX}
                placeholder={state?.text || "Same as the heading"}
                data-testid="blog-heading-toc-label"
                onChange={(event) => setDraft({ ...draft, tocLabel: event.target.value })}
              />
              <span className="mt-1 block text-xs font-normal text-zinc-500">
                Optional shorter text for the contents. Leave empty to use the heading.
              </span>
            </label>
            <label className="flex items-center gap-2 text-sm text-zinc-700">
              <input
                type="checkbox"
                checked={draft.tocHidden}
                data-testid="blog-heading-toc-hidden"
                onChange={(event) => setDraft({ ...draft, tocHidden: event.target.checked })}
              />
              Hide this heading from the contents
            </label>
            <label className="block text-sm font-medium text-zinc-700">
              Link name
              <div className="mt-1 flex items-center rounded-lg border border-zinc-300 bg-white focus-within:border-zinc-900">
                <span className="pl-3 text-sm text-zinc-400">#</span>
                <input
                  className="w-full bg-transparent px-1 py-2 text-sm text-zinc-900 outline-none"
                  value={draft.anchor}
                  maxLength={HEADING_ANCHOR_MAX}
                  placeholder={suggested}
                  data-testid="blog-heading-toc-anchor"
                  onChange={(event) => {
                    setDraft({ ...draft, anchor: event.target.value })
                    setError("")
                  }}
                />
              </div>
              <span className="mt-1 block text-xs font-normal text-zinc-500">
                Optional. Made from the heading when empty. Set it to keep shared links working if you
                later reword the heading.
              </span>
            </label>
            {error ? (
              <p className="text-sm text-red-600" role="alert">
                {error}
              </p>
            ) : null}
            <div className="flex justify-end gap-3 border-t border-zinc-200 pt-4">
              <button
                type="button"
                className="rounded-lg border border-zinc-300 px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50"
                onClick={() => setOpen(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                data-testid="blog-heading-toc-save"
                className="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-semibold text-white hover:bg-zinc-800"
                onClick={save}
              >
                Save
              </button>
            </div>
          </div>
        </Modal>
      ) : null}
    </>
  )
}
