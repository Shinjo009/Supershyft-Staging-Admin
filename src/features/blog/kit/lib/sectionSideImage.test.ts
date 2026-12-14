import { Editor, type JSONContent } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import { afterEach, describe, expect, it } from 'vitest'
import { StorySection } from '../components/tiptap-extension/section-node-extension'
import { blockToHtml, sectionImage, type StoryBlock } from './storyBlocks'
import { docToStory, storyToDoc } from './tiptapStory'

const SECTION: StoryBlock = {
  tag: 'section',
  attributes: {
    style: { backgroundColor: '#F8F5EE' },
    image: { src: 'https://cdn.example.com/cover.png', alt: 'Report cover' },
    imagePosition: 'right',
    imageWidth: 30,
  },
  content: [
    { tag: 'h2', text: 'The State of Marketing', marks: [] },
    { tag: 'p', text: 'Annual trends report', marks: [] },
  ],
}

let editor: Editor | null = null
afterEach(() => {
  editor?.destroy()
  editor = null
})

function makeEditor(content: JSONContent) {
  editor = new Editor({ extensions: [StarterKit, StorySection], content })
  return editor
}

describe('section side image', () => {
  it('keeps image, side and width through the editor document', () => {
    const [again] = docToStory(storyToDoc([SECTION]))
    expect(again.attributes?.style?.backgroundColor?.toLowerCase()).toBe('#f8f5ee')
    expect(again.attributes?.image).toEqual({ src: 'https://cdn.example.com/cover.png', alt: 'Report cover' })
    expect(again.attributes?.imagePosition).toBe('right')
    expect(again.attributes?.imageWidth).toBe(30)
    expect((again.content as StoryBlock[]).map((child) => child.tag)).toEqual(['h2', 'p'])
  })

  it('leaves plain sections without image fields', () => {
    const plain: StoryBlock = { ...SECTION, attributes: { style: { backgroundColor: '#123456' } } }
    const [again] = docToStory(storyToDoc([plain]))
    expect(again.attributes).toEqual({ style: { backgroundColor: '#123456' } })
    expect(sectionImage(again)).toBeNull()
  })

  it('renders the image beside the text and parses the HTML back without turning the image into content', () => {
    const first = makeEditor(storyToDoc([SECTION]))
    const html = first.getHTML()
    expect(html).toContain('data-image-position="right"')
    expect(html).toContain('class="story-section-media"')
    expect(html).toContain('class="story-section-body"')

    for (const source of [html, blockToHtml(SECTION)]) {
      const second = new Editor({ extensions: [StarterKit, StorySection], content: source })
      const section = second.getJSON().content?.[0]
      second.destroy()
      expect(section?.type).toBe('section')
      expect(section?.attrs).toEqual(
        expect.objectContaining({
          imageSrc: 'https://cdn.example.com/cover.png',
          imageAlt: 'Report cover',
          imagePosition: 'right',
          imageWidth: 30,
        }),
      )
      expect(section?.content?.map((child) => child.type)).toEqual(['heading', 'paragraph'])
    }
  })

  it('adds, updates and removes the side image with commands', () => {
    const ed = makeEditor(storyToDoc([{ ...SECTION, attributes: { style: { backgroundColor: '#ffffff' } } }]))
    ed.commands.setTextSelection(3)
    expect(ed.commands.setSectionImage({ src: '/blog/uploads/a.png' })).toBe(true)
    expect(ed.getAttributes('section')).toEqual(
      expect.objectContaining({ imageSrc: '/blog/uploads/a.png', imagePosition: 'left', imageWidth: 40 }),
    )
    ed.commands.setSectionImage({ position: 'right', width: 50, alt: 'A' })
    expect(ed.getAttributes('section')).toEqual(
      expect.objectContaining({ imagePosition: 'right', imageWidth: 50, imageAlt: 'A' }),
    )
    ed.commands.removeSectionImage()
    expect(ed.getAttributes('section').imageSrc).toBeNull()
    expect(String(ed.getAttributes('section').backgroundColor).toLowerCase()).toBe('#ffffff')
  })
})

describe('full-width sections', () => {
  it('keeps fullWidth through the editor document and HTML', () => {
    const full: StoryBlock = { ...SECTION, attributes: { ...SECTION.attributes, fullWidth: true } }
    const [again] = docToStory(storyToDoc([full]))
    expect(again.attributes?.fullWidth).toBe(true)
    const ed = makeEditor(storyToDoc([full]))
    expect(ed.getHTML()).toContain('data-full-width="true"')
    const parsed = new Editor({ extensions: [StarterKit, StorySection], content: ed.getHTML() })
    expect(parsed.getJSON().content?.[0]?.attrs?.fullWidth).toBe(true)
    parsed.destroy()
  })

  it('new sections are full width and can be boxed', () => {
    const ed = makeEditor({ type: 'doc', content: [{ type: 'paragraph' }] })
    ed.commands.insertSection('#123456')
    expect(ed.getAttributes('section').fullWidth).toBe(true)
    ed.commands.setSectionFullWidth(false)
    expect(ed.getAttributes('section').fullWidth).toBe(false)
    const [block] = docToStory(ed.getJSON()).filter((item) => item.tag === 'section')
    expect(block?.attributes?.fullWidth).toBeUndefined()
  })
})
