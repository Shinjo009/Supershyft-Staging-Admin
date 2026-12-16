import { describe, expect, it } from 'vitest'
import { mediaAlign, mediaHeight, mediaWidth, type StoryBlock } from './storyBlocks'
import { docToStory, storyToDoc } from './tiptapStory'

const IMG: StoryBlock = {
  tag: 'img',
  attributes: {
    src: 'https://cdn.example.com/a.png',
    alt: 'A',
    width: 50,
    height: 75,
    align: 'center',
  },
}

describe('standalone img width, height and align', () => {
  it('round-trips width, height and align through the editor document', () => {
    const [again] = docToStory(storyToDoc([IMG]))
    expect(again.attributes).toEqual({
      src: 'https://cdn.example.com/a.png',
      alt: 'A',
      width: 50,
      height: 75,
      align: 'center',
    })
    expect(mediaWidth(again)).toBe(50)
    expect(mediaHeight(again)).toBe(75)
    expect(mediaAlign(again)).toBe('center')
  })

  it('defaults legacy src/alt-only images to 100% width/height left', () => {
    const legacy: StoryBlock = {
      tag: 'img',
      attributes: { src: 'https://cdn.example.com/a.png', alt: 'A' },
    }
    const [again] = docToStory(storyToDoc([legacy]))
    expect(again.attributes?.width).toBe(100)
    expect(again.attributes?.height).toBe(100)
    expect(again.attributes?.align).toBe('left')
    expect(mediaWidth(legacy)).toBe(100)
    expect(mediaHeight(legacy)).toBe(100)
    expect(mediaAlign(legacy)).toBe('left')
  })

  it('maps TipTap image attrs into story blocks', () => {
    const story = docToStory({
      type: 'doc',
      content: [
        {
          type: 'image',
          attrs: { src: '/media/blog/x.png', alt: 'X', width: 75, height: 50, align: 'right' },
        },
      ],
    })
    expect(story).toEqual([
      {
        tag: 'img',
        attributes: { src: '/media/blog/x.png', alt: 'X', width: 75, height: 50, align: 'right' },
      },
    ])
  })
})
