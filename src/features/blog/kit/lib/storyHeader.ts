/**
 * Title section of a post: a full-width coloured area behind the title (any colour or gradient),
 * with an optional image beside the title. Stored in posts.header_section as
 * { style: { backgroundColor }, image?: { src, alt }, imagePosition?, imageWidth?, cta? }.
 * `cta` is a story CTA block ({ tag: 'a', type: 'button', text, attributes: { href, target, style }, alignment? })
 * shown inside the title section, under the description.
 * Limits match the backend (modules/blog/content.py normalize_header_section).
 */
import type { CSSProperties } from 'react'
import {
  ctaAlignment,
  ctaHref,
  ctaStyle,
  isCtaButton,
  isGradientPaint,
  normalizeCtaUrl,
  normalizeHex,
  normalizePaint,
  packCtaStyle,
  parseLinearGradient,
  safeHref,
  type CtaAlignment,
  type ResolvedCtaStyle,
  type StoryBlock,
} from './storyBlocks'

export const HEADER_IMAGE_WIDTHS = [30, 40, 50] as const
export const HEADER_DEFAULT_IMAGE_WIDTH = 50
/** Starting colour only; the writer can pick any other colour or a gradient. */
export const HEADER_DEFAULT_BG = '#F3F4F6'

export type HeaderSection = {
  backgroundColor: string
  image: { src: string; alt: string } | null
  imagePosition: 'left' | 'right'
  imageWidth: number
  cta: HeaderCta | null
}

/** Button inside the title section (editable form of the stored CTA block). */
export type HeaderCta = {
  text: string
  href: string
  alignment: CtaAlignment
} & ResolvedCtaStyle

export type HeaderSectionPayload = {
  style: { backgroundColor: string }
  image?: { src: string; alt: string }
  imagePosition?: 'left' | 'right'
  imageWidth?: number
  cta?: StoryBlock
}

export function emptyHeaderSection(): HeaderSection {
  return { backgroundColor: HEADER_DEFAULT_BG, image: null, imagePosition: 'right', imageWidth: HEADER_DEFAULT_IMAGE_WIDTH, cta: null }
}

/** Read the API value; null when the post has no title section. */
export function toHeaderSection(value: unknown): HeaderSection | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Record<string, unknown>
  const style = raw.style && typeof raw.style === 'object' ? (raw.style as Record<string, unknown>) : {}
  const backgroundColor = normalizePaint(String(style.backgroundColor || ''))
  if (!backgroundColor) return null
  const image = raw.image && typeof raw.image === 'object' ? (raw.image as Record<string, unknown>) : null
  const src = String(image?.src || '').trim()
  const width = Number(raw.imageWidth)
  return {
    backgroundColor,
    image: src ? { src, alt: String(image?.alt || '') } : null,
    imagePosition: raw.imagePosition === 'left' ? 'left' : 'right',
    imageWidth: (HEADER_IMAGE_WIDTHS as readonly number[]).includes(width) ? width : HEADER_DEFAULT_IMAGE_WIDTH,
    cta: toHeaderCta(raw.cta),
  }
}

/** Stored CTA block → form value (null when missing or incomplete). */
export function toHeaderCta(value: unknown): HeaderCta | null {
  if (!value || typeof value !== 'object') return null
  const block = value as StoryBlock
  if (!isCtaButton(block)) return null
  const text = String(block.text ?? '').trim()
  const href = ctaHref(block)
  if (!text || !href) return null
  return { text, href, alignment: ctaAlignment(block), ...ctaStyle(block) }
}

/** Form value → CTA block for the API (null when the button has no label or no valid link). */
export function headerCtaBlock(cta: HeaderCta | null | undefined): StoryBlock | null {
  if (!cta) return null
  const text = cta.text.trim()
  const href = normalizeCtaUrl(cta.href)
  if (!text || !safeHref(href)) return null
  const block: StoryBlock = {
    tag: 'a',
    type: 'button',
    text,
    attributes: { href, target: '_blank', style: packCtaStyle(cta) },
  }
  if (cta.alignment !== 'left') block.alignment = cta.alignment
  return block
}

/** Value sent to the API (null turns the title section off). */
export function headerSectionPayload(header: HeaderSection | null): HeaderSectionPayload | null {
  if (!header) return null
  const backgroundColor = normalizePaint(header.backgroundColor)
  if (!backgroundColor) return null
  const payload: HeaderSectionPayload = { style: { backgroundColor } }
  if (header.image?.src.trim()) {
    payload.image = { src: header.image.src.trim(), alt: header.image.alt.trim() }
    payload.imagePosition = header.imagePosition
    payload.imageWidth = header.imageWidth
  }
  const cta = headerCtaBlock(header.cta)
  if (cta) payload.cta = cta
  return payload
}

/** True when white text reads better than dark text on this colour (first stop for gradients). */
export function paintIsDark(paint: string | null | undefined): boolean {
  const value = normalizePaint(paint)
  if (!value) return false
  const hex = normalizeHex(value) || parseLinearGradient(value)?.stops[0] || null
  const solid = normalizeHex(hex)
  if (!solid) return false
  const channel = (offset: number) => {
    const c = parseInt(solid.slice(offset, offset + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  const luminance = 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5)
  return luminance < 0.4
}

/** Classes for a title area (editor and preview share the modifiers). */
export function titleSectionClass(header: HeaderSection | null, base = 'writer-title-section'): string {
  if (!header) return base
  const parts = [base, `${base}--on`]
  if (header.image) parts.push(`${base}--with-image`, `${base}--image-${header.imagePosition}`)
  if (paintIsDark(header.backgroundColor)) parts.push(`${base}--dark`)
  return parts.join(' ')
}

/** Background paint and image width for a title area. */
export function titleSectionStyle(header: HeaderSection | null): CSSProperties | undefined {
  if (!header) return undefined
  const paint = normalizePaint(header.backgroundColor) || HEADER_DEFAULT_BG
  return {
    ...(isGradientPaint(paint) ? { backgroundImage: paint } : { backgroundColor: paint }),
    ['--title-section-image-width' as string]: `${header.imageWidth}%`,
  }
}
