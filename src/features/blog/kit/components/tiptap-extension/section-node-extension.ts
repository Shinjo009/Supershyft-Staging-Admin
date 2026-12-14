import { mergeAttributes, Node } from "@tiptap/core"
import { Plugin, PluginKey } from "@tiptap/pm/state"

import { isGradientPaint, mediaUrl, normalizePaint } from "../../lib/storyBlocks"

export const SECTION_DEFAULT_BG = "#EFF6FF"

export const SECTION_BG_PRESETS = [
  "#EFF6FF",
  "#FEF3C7",
  "#DCFCE7",
  "#F3E8FF",
  "#FCE7F3",
  "#E0F2FE",
  "#FFF7ED",
  "#F3F4F6",
] as const

export type SectionImagePosition = "left" | "right"
export const SECTION_IMAGE_WIDTHS = [30, 40, 50] as const
export const SECTION_IMAGE_DEFAULT_WIDTH = 40

export type SectionImage = {
  src: string
  alt: string
  position: SectionImagePosition
  width: number
}

export interface StorySectionOptions {
  /** Uploads a side image and returns its stored URL. */
  upload?: (file: File) => Promise<string>
}

export function sectionImagePosition(value: unknown): SectionImagePosition {
  return value === "right" ? "right" : "left"
}

export function sectionImageWidth(value: unknown): number {
  const width = Number(value)
  return (SECTION_IMAGE_WIDTHS as readonly number[]).includes(width) ? width : SECTION_IMAGE_DEFAULT_WIDTH
}

export function normalizeSectionHex(value: string | null | undefined): string | null {
  return normalizePaint(value)
}

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    storySection: {
      insertSection: (backgroundColor?: string) => ReturnType
      setSectionBackgroundColor: (backgroundColor: string) => ReturnType
      unsetSectionBackgroundColor: () => ReturnType
      /** Unwrap the section around the cursor; keep the inner blocks. */
      removeSection: () => ReturnType
      /** Delete the section around the cursor, including its content. */
      deleteSection: () => ReturnType
      /** Put an image beside the text of the section around the cursor (or update it). */
      setSectionImage: (image: Partial<SectionImage>) => ReturnType
      /** Take the side image out of the section around the cursor. */
      removeSectionImage: () => ReturnType
      /** Full page width (band across the page) or a box in the text column. */
      setSectionFullWidth: (fullWidth: boolean) => ReturnType
    }
  }
}

function sectionDepth($from: { depth: number; node: (depth: number) => { type: { name: string } } }): number {
  for (let depth = $from.depth; depth > 0; depth -= 1) {
    if ($from.node(depth).type.name === "section") return depth
  }
  return -1
}

/**
 * Colored content section that wraps leaf story blocks (no nested sections).
 */
export const StorySection = Node.create<StorySectionOptions>({
  name: "section",
  group: "block",
  content: "block+",
  defining: true,
  isolating: true,

  addOptions() {
    return { upload: undefined }
  },

  addAttributes() {
    return {
      fullWidth: {
        default: false,
        parseHTML: (element) => element.getAttribute("data-full-width") === "true",
        renderHTML: (attributes) => (attributes.fullWidth ? { "data-full-width": "true" } : {}),
      },
      imageSrc: {
        default: null,
        parseHTML: (element) => element.getAttribute("data-image-src") || null,
        renderHTML: (attributes) => (attributes.imageSrc ? { "data-image-src": attributes.imageSrc } : {}),
      },
      imageAlt: {
        default: "",
        parseHTML: (element) => element.getAttribute("data-image-alt") || "",
        renderHTML: (attributes) =>
          attributes.imageSrc && attributes.imageAlt ? { "data-image-alt": attributes.imageAlt } : {},
      },
      imagePosition: {
        default: "left",
        parseHTML: (element) => sectionImagePosition(element.getAttribute("data-image-position")),
        renderHTML: (attributes) =>
          attributes.imageSrc ? { "data-image-position": sectionImagePosition(attributes.imagePosition) } : {},
      },
      imageWidth: {
        default: SECTION_IMAGE_DEFAULT_WIDTH,
        parseHTML: (element) => sectionImageWidth(element.getAttribute("data-image-width")),
        renderHTML: (attributes) =>
          attributes.imageSrc ? { "data-image-width": String(sectionImageWidth(attributes.imageWidth)) } : {},
      },
      backgroundColor: {
        default: SECTION_DEFAULT_BG,
        parseHTML: (element) =>
          normalizeSectionHex(
            element.getAttribute("data-background-color") ||
              element.style.backgroundImage ||
              element.style.backgroundColor,
          ) || SECTION_DEFAULT_BG,
        renderHTML: (attributes) => {
          const color = normalizeSectionHex(attributes.backgroundColor) || SECTION_DEFAULT_BG
          return {
            "data-background-color": color,
            style: isGradientPaint(color) ? `background-image: ${color}` : `background-color: ${color}`,
          }
        },
      },
    }
  },

  parseHTML() {
    return [
      {
        tag: 'div[data-type="section"]',
        // With a side image, the text lives in .story-section-body (the image is not content).
        contentElement: (element: HTMLElement) =>
          (element.querySelector(":scope > .story-section-body") as HTMLElement | null) || element,
      },
    ]
  },

  renderHTML({ node, HTMLAttributes }) {
    const attrs = mergeAttributes(HTMLAttributes, {
      "data-type": "section",
      class: node.attrs.imageSrc ? "story-section story-section--with-image" : "story-section",
    })
    if (!node.attrs.imageSrc) return ["div", attrs, 0]
    return [
      "div",
      attrs,
      [
        "figure",
        { class: "story-section-media", contenteditable: "false" },
        ["img", { src: mediaUrl(String(node.attrs.imageSrc)) || "", alt: String(node.attrs.imageAlt || ""), draggable: "false" }],
      ],
      ["div", { class: "story-section-body" }, 0],
    ]
  },

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey("storySectionNoNest"),
        filterTransaction(transaction) {
          if (!transaction.docChanged) return true
          let ok = true
          transaction.doc.descendants((node) => {
            if (!ok || node.type.name !== "section") return
            node.forEach((child) => {
              if (child.type.name === "section") ok = false
            })
          })
          return ok
        },
      }),
    ]
  },

  addCommands() {
    return {
      insertSection:
        (backgroundColor = SECTION_DEFAULT_BG) =>
        ({ chain, state }) => {
          const color = normalizeSectionHex(backgroundColor) || SECTION_DEFAULT_BG
          if (sectionDepth(state.selection.$from) >= 0) {
            return chain().focus().setSectionBackgroundColor(color).run()
          }
          const { from, to, empty } = state.selection
          // New sections span the whole page width; "Box in the text column" is one click away.
          if (!empty && from !== to) {
            return chain().focus().wrapIn(this.name, { backgroundColor: color, fullWidth: true }).run()
          }
          return chain()
            .focus()
            .insertContent({
              type: this.name,
              attrs: { backgroundColor: color, fullWidth: true },
              content: [{ type: "paragraph" }],
            })
            .run()
        },

      setSectionBackgroundColor:
        (backgroundColor) =>
        ({ state, dispatch }) => {
          const color = normalizeSectionHex(backgroundColor)
          if (!color) return false
          const depth = sectionDepth(state.selection.$from)
          if (depth < 0) return false
          const pos = state.selection.$from.before(depth)
          const node = state.selection.$from.node(depth)
          if (dispatch) {
            dispatch(state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, backgroundColor: color }))
          }
          return true
        },

      unsetSectionBackgroundColor:
        () =>
        ({ state, dispatch }) => {
          const depth = sectionDepth(state.selection.$from)
          if (depth < 0) return false
          const pos = state.selection.$from.before(depth)
          const node = state.selection.$from.node(depth)
          if (dispatch) {
            dispatch(
              state.tr.setNodeMarkup(pos, undefined, {
                ...node.attrs,
                backgroundColor: SECTION_DEFAULT_BG,
              }),
            )
          }
          return true
        },

      removeSection:
        () =>
        ({ state, dispatch }) => {
          const depth = sectionDepth(state.selection.$from)
          if (depth < 0) return false
          const pos = state.selection.$from.before(depth)
          const node = state.selection.$from.node(depth)
          if (dispatch) {
            dispatch(state.tr.replaceWith(pos, pos + node.nodeSize, node.content))
          }
          return true
        },

      setSectionImage:
        (image) =>
        ({ state, dispatch }) => {
          const depth = sectionDepth(state.selection.$from)
          if (depth < 0) return false
          const pos = state.selection.$from.before(depth)
          const node = state.selection.$from.node(depth)
          const src = image.src !== undefined ? image.src.trim() : String(node.attrs.imageSrc || "")
          if (!src) return false
          if (dispatch) {
            dispatch(
              state.tr.setNodeMarkup(pos, undefined, {
                ...node.attrs,
                imageSrc: src,
                imageAlt: image.alt !== undefined ? image.alt : node.attrs.imageAlt || "",
                imagePosition: sectionImagePosition(image.position ?? node.attrs.imagePosition),
                imageWidth: sectionImageWidth(image.width ?? node.attrs.imageWidth),
              }),
            )
          }
          return true
        },

      setSectionFullWidth:
        (fullWidth) =>
        ({ state, dispatch }) => {
          const depth = sectionDepth(state.selection.$from)
          if (depth < 0) return false
          const pos = state.selection.$from.before(depth)
          const node = state.selection.$from.node(depth)
          if (dispatch) dispatch(state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, fullWidth }))
          return true
        },

      removeSectionImage:
        () =>
        ({ state, dispatch }) => {
          const depth = sectionDepth(state.selection.$from)
          if (depth < 0) return false
          const pos = state.selection.$from.before(depth)
          const node = state.selection.$from.node(depth)
          if (dispatch) {
            dispatch(
              state.tr.setNodeMarkup(pos, undefined, {
                ...node.attrs,
                imageSrc: null,
                imageAlt: "",
                imagePosition: "left",
                imageWidth: SECTION_IMAGE_DEFAULT_WIDTH,
              }),
            )
          }
          return true
        },

      deleteSection:
        () =>
        ({ state, dispatch }) => {
          const depth = sectionDepth(state.selection.$from)
          if (depth < 0) return false
          const pos = state.selection.$from.before(depth)
          const node = state.selection.$from.node(depth)
          if (dispatch) {
            dispatch(state.tr.delete(pos, pos + node.nodeSize))
          }
          return true
        },
    }
  },

  addKeyboardShortcuts() {
    return {
      Backspace: ({ editor }) => {
        const { state } = editor
        const { $from, empty } = state.selection
        if (!empty) return false
        const depth = sectionDepth($from)
        if (depth < 0) return false
        const section = $from.node(depth)
        const atStart = $from.parentOffset === 0 && $from.index(depth) === 0
        if (!atStart) return false
        // Only auto-delete when the section is an empty paragraph shell.
        const emptyShell =
          section.childCount === 1 &&
          Boolean(section.firstChild?.isTextblock) &&
          section.firstChild!.content.size === 0
        if (!emptyShell) return false
        return editor.commands.deleteSection()
      },
    }
  },
})
