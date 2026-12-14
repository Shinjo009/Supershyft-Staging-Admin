"use client"

import { useMemo, useState } from "react"
import type { NodeViewProps } from "@tiptap/react"
import { NodeViewWrapper } from "@tiptap/react"
import { BannerDialog } from "../../../../BannerDialog"
import { BlogBanner } from "../../../../BlogBanner"
import { parseBanner, serializeBanner } from "../../../lib/storyBanner"
import { topBannerTaken, type StoryBannerOptions } from "../../tiptap-extension/story-banner-extension"

/** Banner preview inside the editor, with Edit and Remove. */
export function BannerNodeView({ node, updateAttributes, deleteNode, editor, selected, extension, getPos }: NodeViewProps) {
  const [open, setOpen] = useState(false)
  const banner = useMemo(() => parseBanner(node.attrs.bannerJson), [node.attrs.bannerJson])
  const upload = (extension.options as StoryBannerOptions).upload
  const position = typeof getPos === "function" ? getPos() : undefined

  return (
    <NodeViewWrapper
      className={`story-banner-node${selected ? " is-selected" : ""}`}
      data-testid="blog-banner-node"
      contentEditable={false}
      onDoubleClick={() => editor.isEditable && setOpen(true)}
    >
      <div className="story-banner-node-bar">
        <span className="story-banner-node-badge">
          Banner · {banner.placement === "top" ? "shown under the title" : "inside the article"}
        </span>
        {editor.isEditable ? (
          <span className="story-banner-node-actions">
            <button type="button" data-testid="blog-banner-edit" onClick={() => setOpen(true)}>
              Edit
            </button>
            <button type="button" onClick={() => deleteNode()}>
              Remove
            </button>
          </span>
        ) : null}
      </div>
      <BlogBanner banner={banner} linkable={false} />
      {open ? (
        <BannerDialog
          open={open}
          title="Edit banner"
          initial={banner}
          topTaken={topBannerTaken(editor, position)}
          uploadImage={upload}
          onClose={() => setOpen(false)}
          onSave={(next) => {
            updateAttributes({ bannerJson: serializeBanner(next) })
            setOpen(false)
          }}
        />
      ) : null}
    </NodeViewWrapper>
  )
}
