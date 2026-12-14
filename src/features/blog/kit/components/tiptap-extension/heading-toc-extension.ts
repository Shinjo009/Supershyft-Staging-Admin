import { Extension } from "@tiptap/core"

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    headingToc: {
      /** Update the table-of-contents settings of the heading at the cursor. */
      setHeadingToc: (options: { anchor?: string | null; tocLabel?: string | null; tocHidden?: boolean }) => ReturnType
    }
  }
}

/**
 * Table-of-contents settings on headings: link name (anchor), contents label and
 * "hide from contents". Stored on the heading block's attributes in posts.content.
 */
export const HeadingToc = Extension.create({
  name: "headingToc",

  addGlobalAttributes() {
    return [
      {
        types: ["heading"],
        attributes: {
          anchor: {
            default: null,
            parseHTML: (element) => element.getAttribute("data-anchor") || null,
            renderHTML: (attributes) => (attributes.anchor ? { "data-anchor": attributes.anchor } : {}),
          },
          tocLabel: {
            default: null,
            parseHTML: (element) => element.getAttribute("data-toc-label") || null,
            renderHTML: (attributes) => (attributes.tocLabel ? { "data-toc-label": attributes.tocLabel } : {}),
          },
          tocHidden: {
            default: false,
            parseHTML: (element) => element.getAttribute("data-toc-hidden") === "true",
            renderHTML: (attributes) => (attributes.tocHidden ? { "data-toc-hidden": "true" } : {}),
          },
        },
      },
    ]
  },

  addCommands() {
    return {
      setHeadingToc:
        (options) =>
        ({ commands }) =>
          commands.updateAttributes("heading", {
            ...(options.anchor !== undefined ? { anchor: options.anchor || null } : {}),
            ...(options.tocLabel !== undefined ? { tocLabel: options.tocLabel || null } : {}),
            ...(options.tocHidden !== undefined ? { tocHidden: Boolean(options.tocHidden) } : {}),
          }),
    }
  },
})
