/**
 * Table of contents helpers. Mirrors the backend (modules/blog/content.py):
 * assign_heading_anchors and build_toc, so the editor preview shows the same
 * links and entries the API returns after saving.
 */
import { blockText, type StoryBlock } from './storyBlocks'

export const TOC_DEFAULT_TITLE = 'Table of Contents'
export const TOC_TITLE_MAX = 80
export const HEADING_ANCHOR_MAX = 80
export const HEADING_TOC_LABEL_MAX = 80

const HEADING_TAGS = new Set(['h1', 'h2', 'h3', 'h4', 'h5', 'h6'])
const ANCHOR = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

export type TocDepth = 1 | 2

export type TocEntry = {
  id: string
  label: string
  /** 1 = main heading (H1/H2), 2 = sub-heading (H3). */
  level: 1 | 2
}

/** Same rule as backend make_slug: lowercase, drop symbols, spaces to dashes. */
export function slugify(text: string): string {
  return String(text || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/[\s-]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

export function cleanAnchor(value: unknown): string | null {
  const text = String(value ?? '').trim().toLowerCase()
  if (!text || text.length > HEADING_ANCHOR_MAX || !ANCHOR.test(text)) return null
  return text
}

/** Link name used when a heading has none stored yet. */
export function anchorFromText(text: string): string {
  const slug = slugify(text).slice(0, HEADING_ANCHOR_MAX).replace(/-+$/g, '')
  return slug || 'section'
}

export function tocDepth(value: unknown): TocDepth {
  return Number(value) === 2 ? 2 : 1
}

export function tocLevel(tag: string): 1 | 2 | null {
  if (tag === 'h1' || tag === 'h2') return 1
  if (tag === 'h3') return 2
  return null
}

function tagOf(block: StoryBlock): string {
  return String(block?.tag || '').trim().toLowerCase()
}

function children(block: StoryBlock): StoryBlock[] {
  return Array.isArray(block.content) ? (block.content as StoryBlock[]) : []
}

/** Give every heading a unique anchor, keeping anchors that are already stored. */
export function assignHeadingAnchors(blocks: StoryBlock[]): StoryBlock[] {
  const used = new Set<string>()
  const unique = (base: string): string => {
    let candidate = base
    let index = 2
    while (used.has(candidate)) {
      const suffix = `-${index}`
      candidate = base.slice(0, HEADING_ANCHOR_MAX - suffix.length).replace(/-+$/g, '') + suffix
      index += 1
    }
    used.add(candidate)
    return candidate
  }
  const visit = (items: StoryBlock[]): StoryBlock[] =>
    (items || []).map((block) => {
      if (!block || typeof block !== 'object') return block
      const tag = tagOf(block)
      if (tag === 'section') return { ...block, content: visit(children(block)) }
      if (!HEADING_TAGS.has(tag)) return block
      const stored = cleanAnchor(block.attributes?.anchor)
      return {
        ...block,
        attributes: { ...(block.attributes || {}), anchor: unique(stored || anchorFromText(blockText(block))) },
      }
    })
  return visit(blocks)
}

export function findTocBlock(blocks: StoryBlock[]): StoryBlock | null {
  return (blocks || []).find((block) => block && tagOf(block) === 'toc') || null
}

/** Contents entries; empty when the post has no `toc` block. Expects anchors assigned. */
export function buildToc(blocks: StoryBlock[]): TocEntry[] {
  const tocBlock = findTocBlock(blocks)
  if (!tocBlock) return []
  const depth = tocDepth(tocBlock.attributes?.depth)
  const entries: TocEntry[] = []
  const visit = (items: StoryBlock[]) => {
    for (const block of items || []) {
      if (!block || typeof block !== 'object') continue
      const tag = tagOf(block)
      if (tag === 'section') {
        visit(children(block))
        continue
      }
      const level = tocLevel(tag)
      if (level == null || level > depth) continue
      if (block.attributes?.tocHidden === true) continue
      const id = cleanAnchor(block.attributes?.anchor)
      const label = String(block.attributes?.tocLabel || '').trim() || blockText(block).trim()
      if (id && label) entries.push({ id, label, level })
    }
  }
  visit(blocks)
  return entries
}

export function tocTitle(block: StoryBlock | null | undefined): string {
  return String(block?.text || '').trim() || TOC_DEFAULT_TITLE
}
