import type { Editor } from "@tiptap/core"
import { Node, mergeAttributes } from "@tiptap/core"
import { ReactNodeViewRenderer } from "@tiptap/react"
import { emptyBanner, parseBanner, serializeBanner, type BannerData } from "../../lib/storyBanner"
import { BannerNodeView } from "../tiptap-node/banner-node/banner-node"

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    storyBanner: {
      insertBanner: (banner: BannerData) => ReturnType
    }
  }
}

export interface StoryBannerOptions {
  /** Uploads a banner image and returns its stored URL. */
  upload?: (file: File) => Promise<string>
}

/** Banners in the document, with their position (to tell which one is being edited). */
export function bannersInDoc(editor: Editor | null): Array<{ pos: number; banner: BannerData }> {
  const found: Array<{ pos: number; banner: BannerData }> = []
  editor?.state.doc.descendants((node, pos) => {
    if (node.type.name === "storyBanner") found.push({ pos, banner: parseBanner(node.attrs.bannerJson) })
    return node.type.name !== "storyBanner"
  })
  return found
}

/** True when a banner other than the one at `exceptPos` is placed under the title. */
export function topBannerTaken(editor: Editor | null, exceptPos?: number): boolean {
  return bannersInDoc(editor).some((item) => item.pos !== exceptPos && item.banner.placement === "top")
}

/** Promo banner, stored as one JSON attribute (like the FAQ block). */
export const StoryBanner = Node.create<StoryBannerOptions>({
  name: "storyBanner",
  group: "block",
  atom: true,
  draggable: true,
  selectable: true,

  addOptions() {
    return { upload: undefined }
  },

  addAttributes() {
    return {
      bannerJson: {
        default: serializeBanner(emptyBanner()),
        parseHTML: (element) => element.getAttribute("data-banner") || serializeBanner(emptyBanner()),
        renderHTML: (attributes) => ({ "data-banner": String(attributes.bannerJson || "") }),
      },
    }
  },

  parseHTML() {
    return [{ tag: 'aside[data-type="banner"]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ["aside", mergeAttributes(HTMLAttributes, { "data-type": "banner", class: "story-banner" })]
  },

  addNodeView() {
    return ReactNodeViewRenderer(BannerNodeView)
  },

  addCommands() {
    return {
      insertBanner:
        (banner) =>
        ({ commands }) =>
          commands.insertContent({ type: this.name, attrs: { bannerJson: serializeBanner(banner) } }),
    }
  },
})
