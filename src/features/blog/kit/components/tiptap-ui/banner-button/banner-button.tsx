"use client"

import { useMemo, useState } from "react"
import { useTiptapEditor } from "../../../hooks/use-tiptap-editor"
import { BannerDialog } from "../../../../BannerDialog"
import { BANNER_MAX_PER_POST, emptyBanner } from "../../../lib/storyBanner"
import {
  bannersInDoc,
  topBannerTaken,
  type StoryBannerOptions,
} from "../../tiptap-extension/story-banner-extension"

/** Toolbar button: fill in a banner, then insert it at the cursor. */
export function BannerButton({ onError }: { onError?: (message: string) => void }) {
  const { editor } = useTiptapEditor()
  const [open, setOpen] = useState(false)
  const [topTaken, setTopTaken] = useState(false)
  const initial = useMemo(() => emptyBanner(topTaken ? "inline" : "top"), [topTaken])
  const upload = editor?.extensionManager.extensions.find((ext) => ext.name === "storyBanner")?.options as
    | StoryBannerOptions
    | undefined

  const start = () => {
    if (!editor || !editor.isEditable) return
    if (bannersInDoc(editor).length >= BANNER_MAX_PER_POST) {
      onError?.(`A post can have at most ${BANNER_MAX_PER_POST} banners.`)
      return
    }
    setTopTaken(topBannerTaken(editor))
    setOpen(true)
  }

  return (
    <>
      <button
        type="button"
        className="tiptap-button"
        data-style="ghost"
        data-testid="blog-banner-insert"
        aria-label="Banner"
        title="Banner (promo box)"
        disabled={!editor || !editor.isEditable}
        onClick={start}
      >
        <span className="tiptap-button-text" style={{ fontSize: "0.75rem", fontWeight: 700 }}>
          Banner
        </span>
      </button>
      {open ? (
        <BannerDialog
          open={open}
          title="Add banner"
          initial={initial}
          topTaken={topTaken}
          uploadImage={upload?.upload}
          onClose={() => setOpen(false)}
          onSave={(banner) => {
            setOpen(false)
            editor?.chain().focus().insertBanner(banner).run()
          }}
        />
      ) : null}
    </>
  )
}
