import { describe, expect, it } from 'vitest'
import { docToStory, storyToDoc } from './tiptapStory'
import { assignHeadingAnchors, buildToc, slugify } from './storyToc'
import { bannerProblem, bannerToBlock, emptyBanner, toBannerData } from './storyBanner'
import type { StoryBlock } from './storyBlocks'

const banner: StoryBlock = {
  tag: 'banner',
  attributes: {
    placement: 'top',
    layout: 'card',
    heading: 'Know your body in 69 parameters',
    label: 'FREE HEALTH CHECK',
    text: 'Home sample collection.',
    points: ['Report in 48 hours'],
    image: { src: 'https://cdn.example.com/a.png', alt: 'Report' },
    button: { text: 'Book now', href: 'https://www.supershyft.com/gifting' },
    style: { backgroundColor: '#0b2c2a', color: '#ffffff', buttonColor: '#cc203b', buttonTextColor: '#ffffff' },
  },
}

describe('table of contents', () => {
  it('slugs like the backend', () => {
    expect(slugify('Why Sleep Matters?')).toBe('why-sleep-matters')
    expect(slugify('  A -- B  ')).toBe('a-b')
    expect(slugify('नमस्ते')).toBe('')
  })

  it('assigns unique anchors across sections and keeps stored ones', () => {
    const blocks = assignHeadingAnchors([
      { tag: 'h1', text: 'Why sleep matters', marks: [] },
      { tag: 'section', content: [{ tag: 'h2', text: 'Why sleep matters', marks: [] }] },
      { tag: 'h2', text: 'Kept', marks: [], attributes: { anchor: 'custom' } },
      { tag: 'h3', text: 'नमस्ते', marks: [] },
    ])
    expect(blocks[0].attributes?.anchor).toBe('why-sleep-matters')
    expect((blocks[1].content as StoryBlock[])[0].attributes?.anchor).toBe('why-sleep-matters-2')
    expect(blocks[2].attributes?.anchor).toBe('custom')
    expect(blocks[3].attributes?.anchor).toBe('section')
  })

  it('lists main headings, honours label, hide and depth', () => {
    const story: StoryBlock[] = [
      { tag: 'toc', text: 'Contents', attributes: { depth: 1 } },
      { tag: 'h1', text: 'One', marks: [] },
      { tag: 'h3', text: 'Sub', marks: [] },
      { tag: 'h2', text: 'Two long', marks: [], attributes: { tocLabel: 'Two' } },
      { tag: 'h2', text: 'Hidden', marks: [], attributes: { tocHidden: true } },
    ]
    expect(buildToc(assignHeadingAnchors(story))).toEqual([
      { id: 'one', label: 'One', level: 1 },
      { id: 'two-long', label: 'Two', level: 1 },
    ])
    story[0] = { tag: 'toc', attributes: { depth: 2 } }
    expect(buildToc(assignHeadingAnchors(story)).map((entry) => entry.id)).toEqual(['one', 'sub', 'two-long'])
    expect(buildToc(assignHeadingAnchors(story.slice(1)))).toEqual([])
  })
})

describe('editor round trip', () => {
  it('keeps toc, banner and heading settings', () => {
    const story: StoryBlock[] = [
      banner,
      { tag: 'toc', text: 'In this article', attributes: { depth: 2 } },
      {
        tag: 'h2',
        text: 'Hello',
        marks: [],
        attributes: { style: { textAlign: 'center' }, anchor: 'hi', tocLabel: 'Hi', tocHidden: true },
      },
      { tag: 'p', text: 'Body', marks: [] },
    ]
    const back = docToStory(storyToDoc(story))
    expect(back[0]).toEqual(banner)
    expect(back[1]).toEqual({ tag: 'toc', text: 'In this article', attributes: { depth: 2 } })
    expect(back[2].attributes).toEqual({
      style: { textAlign: 'center' },
      anchor: 'hi',
      tocLabel: 'Hi',
      tocHidden: true,
    })
  })

  it('leaves plain headings without toc attributes', () => {
    const back = docToStory(storyToDoc([{ tag: 'h2', text: 'Plain', marks: [] }]))
    expect(back[0].attributes).toBeUndefined()
  })
})

describe('banner', () => {
  it('fills defaults and drops empty fields', () => {
    const data = toBannerData({ heading: 'Hi' })
    expect(data.placement).toBe('inline')
    expect(data.layout).toBe('strip')
    expect(bannerToBlock(data)).toEqual({
      tag: 'banner',
      attributes: {
        placement: 'inline',
        layout: 'strip',
        heading: 'Hi',
        style: { backgroundColor: '#0b2c2a', color: '#ffffff', buttonColor: '#cc203b', buttonTextColor: '#ffffff' },
      },
    })
  })

  it('reports the same problems the API rejects', () => {
    expect(bannerProblem(emptyBanner())).toMatch(/heading/)
    const data = { ...emptyBanner(), heading: 'Hi', button: { text: 'Go', href: '/gifting' } }
    expect(bannerProblem(data)).toMatch(/https/)
    expect(bannerProblem({ ...data, button: { text: 'Go', href: 'https://x.com' } })).toBeNull()
    expect(bannerProblem({ ...data, button: { text: '', href: 'https://x.com' } })).toMatch(/text/)
  })
})
