import { describe, expect, it } from 'vitest'
import { headerSectionPayload, paintIsDark, titleSectionClass, toHeaderSection } from './storyHeader'

describe('title section', () => {
  it('reads and writes the API shape with any colour', () => {
    const header = toHeaderSection({
      style: { backgroundColor: '#1E3A8A' },
      image: { src: '/blog/uploads/hero.png', alt: 'Hero' },
      imagePosition: 'left',
      imageWidth: 40,
    })
    expect(header).toEqual({
      backgroundColor: '#1e3a8a',
      image: { src: '/blog/uploads/hero.png', alt: 'Hero' },
      imagePosition: 'left',
      imageWidth: 40,
      cta: null,
    })
    expect(headerSectionPayload(header)).toEqual({
      style: { backgroundColor: '#1e3a8a' },
      image: { src: '/blog/uploads/hero.png', alt: 'Hero' },
      imagePosition: 'left',
      imageWidth: 40,
    })
  })

  it('keeps a CTA button inside the title section, and drops an incomplete one', () => {
    const header = toHeaderSection({
      style: { backgroundColor: '#fff' },
      cta: {
        tag: 'a',
        type: 'button',
        text: 'Book a call',
        attributes: { href: 'https://supershyft.com/contact', target: '_blank', style: { backgroundColor: '#CC203B' } },
        alignment: 'center',
      },
    })
    expect(header?.cta).toEqual(expect.objectContaining({ text: 'Book a call', alignment: 'center', backgroundColor: '#CC203B' }))
    const payload = headerSectionPayload(header)
    expect(payload?.cta).toEqual(
      expect.objectContaining({
        tag: 'a',
        type: 'button',
        text: 'Book a call',
        alignment: 'center',
        attributes: expect.objectContaining({ href: 'https://supershyft.com/contact', target: '_blank' }),
      }),
    )
    expect(headerSectionPayload(header && { ...header, cta: { ...header.cta!, href: '' } })).not.toHaveProperty('cta')
  })

  it('turned off is null, and no image leaves image fields out', () => {
    expect(toHeaderSection(null)).toBeNull()
    expect(headerSectionPayload(null)).toBeNull()
    const plain = toHeaderSection({ style: { backgroundColor: '#fff' } })
    expect(headerSectionPayload(plain)).toEqual({ style: { backgroundColor: '#ffffff' } })
  })

  it('uses light text on dark colours', () => {
    expect(paintIsDark('#111827')).toBe(true)
    expect(paintIsDark('#F8F5EE')).toBe(false)
    expect(paintIsDark('linear-gradient(90deg, #0b2c2a, #ffffff)')).toBe(true)
    const header = toHeaderSection({ style: { backgroundColor: '#111827' }, image: { src: '/a.png' } })
    expect(titleSectionClass(header)).toContain('writer-title-section--dark')
    expect(titleSectionClass(header)).toContain('writer-title-section--image-right')
  })
})
