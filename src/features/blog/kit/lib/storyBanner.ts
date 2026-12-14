/**
 * Promo banner block stored in posts.content as
 * { tag: "banner", attributes: { placement, layout, label, heading, text, points, image, button, style } }.
 * Limits match the backend (modules/blog/content.py).
 */
import { normalizeHex, type StoryBlock } from './storyBlocks'

export const BANNER_LABEL_MAX = 60
export const BANNER_HEADING_MAX = 120
export const BANNER_TEXT_MAX = 300
export const BANNER_POINTS_MAX = 4
export const BANNER_POINT_MAX = 80
export const BANNER_BUTTON_TEXT_MAX = 40
export const BANNER_MAX_PER_POST = 5

export type BannerPlacement = 'top' | 'inline'
export type BannerLayout = 'strip' | 'card'

export type BannerStyle = {
  backgroundColor: string
  color: string
  buttonColor: string
  buttonTextColor: string
}

export type BannerData = {
  placement: BannerPlacement
  layout: BannerLayout
  label: string
  heading: string
  text: string
  points: string[]
  image: { src: string; alt: string } | null
  button: { text: string; href: string } | null
  style: BannerStyle
}

export const BANNER_DEFAULT_STYLE: BannerStyle = {
  backgroundColor: '#0b2c2a',
  color: '#ffffff',
  buttonColor: '#cc203b',
  buttonTextColor: '#ffffff',
}

export function emptyBanner(placement: BannerPlacement = 'inline'): BannerData {
  return {
    placement,
    layout: placement === 'top' ? 'strip' : 'card',
    label: '',
    heading: '',
    text: '',
    points: [],
    image: null,
    button: null,
    style: { ...BANNER_DEFAULT_STYLE },
  }
}

function str(value: unknown): string {
  return typeof value === 'string' ? value : value == null ? '' : String(value)
}

function color(value: unknown, fallback: string): string {
  return normalizeHex(str(value)) || fallback
}

/** Read any stored/edited value into a complete BannerData. */
export function toBannerData(value: unknown): BannerData {
  const raw = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>
  const image = raw.image && typeof raw.image === 'object' ? (raw.image as Record<string, unknown>) : null
  const button = raw.button && typeof raw.button === 'object' ? (raw.button as Record<string, unknown>) : null
  const style = raw.style && typeof raw.style === 'object' ? (raw.style as Record<string, unknown>) : {}
  const imageSrc = str(image?.src).trim()
  const buttonText = str(button?.text).trim()
  const buttonHref = str(button?.href).trim()
  return {
    placement: raw.placement === 'top' ? 'top' : 'inline',
    layout: raw.layout === 'card' ? 'card' : 'strip',
    label: str(raw.label),
    heading: str(raw.heading),
    text: str(raw.text),
    points: Array.isArray(raw.points) ? raw.points.map(str) : [],
    image: imageSrc ? { src: imageSrc, alt: str(image?.alt) } : null,
    button: buttonText || buttonHref ? { text: buttonText, href: buttonHref } : null,
    style: {
      backgroundColor: color(style.backgroundColor, BANNER_DEFAULT_STYLE.backgroundColor),
      color: color(style.color, BANNER_DEFAULT_STYLE.color),
      buttonColor: color(style.buttonColor, BANNER_DEFAULT_STYLE.buttonColor),
      buttonTextColor: color(style.buttonTextColor, BANNER_DEFAULT_STYLE.buttonTextColor),
    },
  }
}

export function bannerFromBlock(block: StoryBlock | null | undefined): BannerData {
  return toBannerData(block?.attributes)
}

/** Story block in the exact shape the API stores (empty fields left out). */
export function bannerToBlock(data: BannerData): StoryBlock {
  const attributes: NonNullable<StoryBlock['attributes']> = {
    placement: data.placement,
    layout: data.layout,
    heading: data.heading.trim(),
  }
  if (data.label.trim()) attributes.label = data.label.trim()
  if (data.text.trim()) attributes.text = data.text.trim()
  const points = data.points.map((point) => point.trim()).filter(Boolean)
  if (points.length) attributes.points = points
  if (data.image?.src.trim()) attributes.image = { src: data.image.src.trim(), alt: data.image.alt.trim() }
  if (data.button?.text.trim() && data.button.href.trim()) {
    attributes.button = { text: data.button.text.trim(), href: data.button.href.trim() }
  }
  attributes.style = { ...data.style }
  return { tag: 'banner', attributes }
}

export function serializeBanner(data: BannerData): string {
  return JSON.stringify(bannerToBlock(data).attributes)
}

export function parseBanner(json: unknown): BannerData {
  if (typeof json !== 'string' || !json.trim()) return emptyBanner()
  try {
    return toBannerData(JSON.parse(json))
  } catch {
    return emptyBanner()
  }
}

/** First problem the API would reject, in the same words; null when the banner is valid. */
export function bannerProblem(data: BannerData): string | null {
  if (!data.heading.trim()) return 'Add a heading.'
  if (data.heading.trim().length > BANNER_HEADING_MAX) return `Heading must be at most ${BANNER_HEADING_MAX} characters.`
  if (data.label.trim().length > BANNER_LABEL_MAX) return `Label must be at most ${BANNER_LABEL_MAX} characters.`
  if (data.text.trim().length > BANNER_TEXT_MAX) return `Text must be at most ${BANNER_TEXT_MAX} characters.`
  const points = data.points.map((point) => point.trim()).filter(Boolean)
  if (points.length > BANNER_POINTS_MAX) return `Use at most ${BANNER_POINTS_MAX} points.`
  if (points.some((point) => point.length > BANNER_POINT_MAX)) return `Each point must be at most ${BANNER_POINT_MAX} characters.`
  const buttonText = data.button?.text.trim() || ''
  const buttonHref = data.button?.href.trim() || ''
  if (buttonText && !buttonHref) return 'Add a link for the button.'
  if (buttonHref && !buttonText) return 'Add text for the button.'
  if (buttonText.length > BANNER_BUTTON_TEXT_MAX) return `Button text must be at most ${BANNER_BUTTON_TEXT_MAX} characters.`
  if (buttonHref && !/^https?:\/\/\S+$/i.test(buttonHref)) {
    return 'Button link must be a full address starting with https:// (for example https://www.supershyft.com/gifting).'
  }
  return null
}
