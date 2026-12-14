import { Node, mergeAttributes } from "@tiptap/core"
import { ReactNodeViewRenderer } from "@tiptap/react"
import { TOC_DEFAULT_TITLE } from "../../lib/storyToc"
import { TocNodeView } from "../tiptap-node/toc-node/toc-node"

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    storyToc: {
      insertToc: () => ReturnType
    }
  }
}

/** Table of contents placeholder. Its position is where the mobile "Contents" box appears. */
export const StoryToc = Node.create({
  name: "storyToc",
  group: "block",
  atom: true,
  draggable: true,
  selectable: true,

  addAttributes() {
    return {
      title: {
        default: TOC_DEFAULT_TITLE,
        parseHTML: (element) => element.getAttribute("data-title") || TOC_DEFAULT_TITLE,
      },
      depth: {
        default: 1,
        parseHTML: (element) => (element.getAttribute("data-depth") === "2" ? 2 : 1),
      },
    }
  },

  parseHTML() {
    return [{ tag: 'nav[data-type="toc"]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return [
      "nav",
      mergeAttributes({
        "data-type": "toc",
        "data-title": HTMLAttributes.title || TOC_DEFAULT_TITLE,
        "data-depth": String(HTMLAttributes.depth || 1),
        class: "story-toc",
      }),
    ]
  },

  addNodeView() {
    return ReactNodeViewRenderer(TocNodeView)
  },

  addCommands() {
    return {
      insertToc:
        () =>
        ({ commands }) =>
          commands.insertContent({ type: this.name, attrs: { title: TOC_DEFAULT_TITLE, depth: 1 } }),
    }
  },
})
