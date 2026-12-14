"use client"

import type { NodeViewProps } from "@tiptap/react"
import { NodeViewWrapper, useEditorState } from "@tiptap/react"
import { docToStory } from "../../../lib/tiptapStory"
import {
  assignHeadingAnchors,
  buildToc,
  TOC_DEFAULT_TITLE,
  TOC_TITLE_MAX,
  tocDepth,
  type TocEntry,
} from "../../../lib/storyToc"

function sameEntries(a: TocEntry[], b: TocEntry[]): boolean {
  return a.length === b.length && a.every((entry, index) => {
    const other = b[index]
    return entry.id === other.id && entry.label === other.label && entry.level === other.level
  })
}

/** Editor view of the table of contents: settings plus a live list of the headings it will show. */
export function TocNodeView({ node, updateAttributes, deleteNode, editor, selected }: NodeViewProps) {
  const depth = tocDepth(node.attrs.depth)
  const entries = useEditorState({
    editor,
    selector: ({ editor: current }) =>
      current ? buildToc(assignHeadingAnchors(docToStory(current.getJSON()))) : [],
    equalityFn: (a, b) => sameEntries(a || [], b || []),
  }) || []

  return (
    <NodeViewWrapper
      as="nav"
      className={`story-toc-node${selected ? " is-selected" : ""}`}
      data-testid="blog-toc-node"
      contentEditable={false}
    >
      <div className="story-toc-node-head">
        <span className="story-toc-node-badge">Table of contents</span>
        <select
          className="story-toc-node-depth"
          value={depth}
          aria-label="Headings to include"
          data-testid="blog-toc-depth"
          disabled={!editor.isEditable}
          onChange={(event) => updateAttributes({ depth: Number(event.target.value) === 2 ? 2 : 1 })}
        >
          <option value={1}>Main headings (H1, H2)</option>
          <option value={2}>Main + sub-headings (H1, H2, H3)</option>
        </select>
        {editor.isEditable ? (
          <button type="button" className="story-toc-node-remove" onClick={() => deleteNode()}>
            Remove
          </button>
        ) : null}
      </div>
      <input
        className="story-toc-node-title"
        value={String(node.attrs.title ?? "")}
        maxLength={TOC_TITLE_MAX}
        placeholder={TOC_DEFAULT_TITLE}
        aria-label="Contents title"
        data-testid="blog-toc-title"
        readOnly={!editor.isEditable}
        onChange={(event) => updateAttributes({ title: event.target.value })}
      />
      {entries.length ? (
        <ol className="story-toc-node-list">
          {entries.map((entry) => (
            <li key={entry.id} className={entry.level === 2 ? "is-sub" : undefined}>
              {entry.label}
            </li>
          ))}
        </ol>
      ) : (
        <p className="story-toc-node-empty">
          Add H1 or H2 headings to the post and they will be listed here.
        </p>
      )}
      <p className="story-toc-node-hint">
        On desktop the contents show beside the article; on mobile they show here.
      </p>
    </NodeViewWrapper>
  )
}
