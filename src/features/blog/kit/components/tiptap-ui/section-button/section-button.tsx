import { forwardRef, useCallback, useEffect, useRef, useState } from "react"
import type { Editor } from "@tiptap/react"

import { useTiptapEditor } from "../../../hooks/use-tiptap-editor"
import { isGradientPaint, mediaUrl, normalizePaint } from "../../../lib/storyBlocks"
import {
  SECTION_BG_PRESETS,
  SECTION_DEFAULT_BG,
  SECTION_IMAGE_WIDTHS,
  normalizeSectionHex,
  sectionImagePosition,
  sectionImageWidth,
  type SectionImage,
  type StorySectionOptions,
} from "../../tiptap-extension/section-node-extension"
import { PaintPicker } from "../paint-picker/paint-picker"
import type { ButtonProps } from "../../tiptap-ui-primitive/button"
import { Button } from "../../tiptap-ui-primitive/button"
import { Card, CardBody } from "../../tiptap-ui-primitive/card"
import {
  Popover,
  PopoverTrigger,
  PopoverContent,
} from "../../tiptap-ui-primitive/popover"

function sectionBackground(editor: Editor | null): string | null {
  if (!editor) return null
  if (!editor.isActive("section")) return null
  const color = normalizeSectionHex(editor.getAttributes("section").backgroundColor)
  return color || SECTION_DEFAULT_BG
}

function sectionSideImage(editor: Editor | null): SectionImage | null {
  if (!editor || !editor.isActive("section")) return null
  const attrs = editor.getAttributes("section")
  const src = String(attrs.imageSrc || "").trim()
  if (!src) return null
  return {
    src,
    alt: String(attrs.imageAlt || ""),
    position: sectionImagePosition(attrs.imagePosition),
    width: sectionImageWidth(attrs.imageWidth),
  }
}

function sectionUpload(editor: Editor | null): StorySectionOptions["upload"] {
  const extension = editor?.extensionManager.extensions.find((item) => item.name === "section")
  return (extension?.options as StorySectionOptions | undefined)?.upload
}

const choiceClass = (active: boolean) =>
  `h-7 flex-1 rounded-md border px-2 text-xs ${
    active ? "border-zinc-900 bg-zinc-900 text-white" : "border-zinc-300 text-zinc-700 hover:bg-zinc-50"
  }`

export interface SectionButtonProps extends Omit<ButtonProps, "type"> {
  editor?: Editor | null
}

export const SectionButton = forwardRef<HTMLButtonElement, SectionButtonProps>(
  ({ editor: providedEditor, ...buttonProps }, ref) => {
    const { editor } = useTiptapEditor(providedEditor)
    const [open, setOpen] = useState(false)
    const [inSection, setInSection] = useState(false)
    const [activeBg, setActiveBg] = useState<string | null>(null)
    const [sideImage, setSideImage] = useState<SectionImage | null>(null)
    const [fullWidth, setFullWidth] = useState(false)
    const [uploading, setUploading] = useState(false)
    const [imageError, setImageError] = useState("")
    const fileInput = useRef<HTMLInputElement | null>(null)

    const syncSelection = useCallback(() => {
      if (!editor) {
        setInSection(false)
        setActiveBg(null)
        setSideImage(null)
        setFullWidth(false)
        return
      }
      const bg = sectionBackground(editor)
      setInSection(Boolean(bg))
      setActiveBg(bg)
      setSideImage(sectionSideImage(editor))
      setFullWidth(editor.isActive("section") && editor.getAttributes("section").fullWidth === true)
    }, [editor])

    useEffect(() => {
      if (!editor) return
      syncSelection()
      editor.on("selectionUpdate", syncSelection)
      editor.on("transaction", syncSelection)
      return () => {
        editor.off("selectionUpdate", syncSelection)
        editor.off("transaction", syncSelection)
      }
    }, [editor, syncSelection])

    const insert = useCallback(() => {
      if (!editor) return
      editor.chain().focus().insertSection(SECTION_DEFAULT_BG).run()
      setOpen(true)
    }, [editor])

    const applyColor = useCallback(
      (raw: string) => {
        if (!editor) return
        const color = normalizePaint(raw)
        if (!color) return
        if (editor.isActive("section")) {
          editor.chain().setSectionBackgroundColor(color).run()
        } else {
          editor.chain().insertSection(color).run()
        }
      },
      [editor],
    )

    const upload = sectionUpload(editor)

    const pickImage = useCallback(
      async (file: File | undefined) => {
        if (!editor || !file || !upload) return
        setUploading(true)
        setImageError("")
        try {
          const src = await upload(file)
          editor.chain().setSectionImage({ src }).run()
        } catch (err) {
          setImageError(err instanceof Error ? err.message : "Upload failed")
        } finally {
          setUploading(false)
          if (fileInput.current) fileInput.current.value = ""
        }
      },
      [editor, upload],
    )

    const updateImage = useCallback(
      (patch: Partial<SectionImage>) => {
        if (!editor) return
        editor.chain().setSectionImage(patch).run()
      },
      [editor],
    )

    const removeImage = useCallback(() => {
      if (!editor) return
      editor.chain().removeSectionImage().run()
    }, [editor])

    const removeSection = useCallback(() => {
      if (!editor) return
      editor.chain().focus().removeSection().run()
      setOpen(false)
    }, [editor])

    const deleteSection = useCallback(() => {
      if (!editor) return
      editor.chain().focus().deleteSection().run()
      setOpen(false)
    }, [editor])

    if (!editor || !editor.isEditable) return null

    return (
      <Popover
        open={open}
        onOpenChange={(next) => {
          setOpen(next)
          if (next) syncSelection()
        }}
      >
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            role="button"
            tabIndex={-1}
            aria-label={inSection ? "Section controls" : "Insert section"}
            tooltip={inSection ? "Section controls" : "Insert section"}
            data-active-state={inSection ? "on" : "off"}
            onClick={(event) => {
              if (!inSection) {
                event.preventDefault()
                insert()
              }
            }}
            {...buttonProps}
            ref={ref}
          >
            <span className="tiptap-button-text">Section</span>
            {inSection ? (
              <span
                aria-hidden
                style={{
                  width: 12,
                  height: 12,
                  borderRadius: 2,
                  border: "1px solid #d4d4d8",
                  backgroundColor: activeBg && !isGradientPaint(activeBg) ? activeBg : undefined,
                  backgroundImage: activeBg && isGradientPaint(activeBg) ? activeBg : undefined,
                  marginLeft: 4,
                }}
              />
            ) : null}
          </Button>
        </PopoverTrigger>
        <PopoverContent
          align="start"
          sideOffset={8}
          style={{ zIndex: 80 }}
          onOpenAutoFocus={(event) => event.preventDefault()}
          onFocusOutside={(event) => event.preventDefault()}
        >
          <Card style={{ minWidth: 260, maxWidth: 300, alignItems: "stretch" }}>
            <CardBody>
              {inSection ? (
                <div className="flex flex-col gap-2">
                  <p className="text-sm font-semibold text-zinc-900">Section background</p>
                  <PaintPicker
                    value={activeBg || SECTION_DEFAULT_BG}
                    onChange={applyColor}
                    presets={SECTION_BG_PRESETS}
                  />
                  <div className="flex flex-col gap-1 border-t border-zinc-200 pt-2">
                    <p className="text-sm font-semibold text-zinc-900">Width</p>
                    <div className="flex gap-1">
                      <button
                        type="button"
                        className={choiceClass(fullWidth)}
                        data-testid="section-full-width"
                        onClick={() => editor.chain().setSectionFullWidth(true).run()}
                      >
                        Full page width
                      </button>
                      <button
                        type="button"
                        className={choiceClass(!fullWidth)}
                        data-testid="section-boxed"
                        onClick={() => editor.chain().setSectionFullWidth(false).run()}
                      >
                        Box in text column
                      </button>
                    </div>
                  </div>
                  <div className="flex flex-col gap-2 border-t border-zinc-200 pt-2" data-testid="section-side-image">
                    <p className="text-sm font-semibold text-zinc-900">Side image</p>
                    <input
                      ref={fileInput}
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/gif"
                      className="hidden"
                      data-testid="section-side-image-input"
                      onChange={(event) => void pickImage(event.target.files?.[0])}
                    />
                    {sideImage ? (
                      <>
                        <div className="flex items-center gap-2">
                          <img
                            src={mediaUrl(sideImage.src) || ""}
                            alt=""
                            className="h-12 w-12 rounded border border-zinc-200 object-cover"
                          />
                          <button
                            type="button"
                            disabled={!upload || uploading}
                            onClick={() => fileInput.current?.click()}
                            className="rounded-md px-2 py-1 text-xs text-zinc-800 hover:bg-zinc-100 disabled:opacity-50"
                          >
                            {uploading ? "Uploading…" : "Replace"}
                          </button>
                          <button
                            type="button"
                            onClick={removeImage}
                            className="rounded-md px-2 py-1 text-xs text-red-700 hover:bg-red-50"
                          >
                            Remove image
                          </button>
                        </div>
                        <div>
                          <p className="mb-1 text-xs text-zinc-600">Image side</p>
                          <div className="flex gap-1">
                            {(["left", "right"] as const).map((side) => (
                              <button
                                key={side}
                                type="button"
                                className={choiceClass(sideImage.position === side)}
                                data-testid={`section-image-${side}`}
                                onClick={() => updateImage({ position: side })}
                              >
                                {side === "left" ? "Left" : "Right"}
                              </button>
                            ))}
                          </div>
                        </div>
                        <div>
                          <p className="mb-1 text-xs text-zinc-600">Image width</p>
                          <div className="flex gap-1">
                            {SECTION_IMAGE_WIDTHS.map((width) => (
                              <button
                                key={width}
                                type="button"
                                className={choiceClass(sideImage.width === width)}
                                onClick={() => updateImage({ width })}
                              >
                                {width}%
                              </button>
                            ))}
                          </div>
                        </div>
                        <input
                          className="w-full rounded-md border border-zinc-300 px-2 py-1 text-xs"
                          value={sideImage.alt}
                          maxLength={300}
                          placeholder="Describe the image (alt text)"
                          onChange={(event) => updateImage({ alt: event.target.value })}
                        />
                      </>
                    ) : (
                      <button
                        type="button"
                        disabled={!upload || uploading}
                        data-testid="section-add-side-image"
                        onClick={() => fileInput.current?.click()}
                        className="flex w-full items-center rounded-md border border-dashed border-zinc-300 px-2.5 py-1.5 text-left text-sm text-zinc-800 hover:bg-zinc-50 disabled:opacity-50"
                      >
                        {uploading ? "Uploading…" : "Add image beside the text"}
                      </button>
                    )}
                    {imageError ? (
                      <p className="text-xs text-red-600" role="alert">
                        {imageError}
                      </p>
                    ) : null}
                  </div>
                  <div className="border-t border-zinc-200 pt-2">
                    <button
                      type="button"
                      onClick={removeSection}
                      className="flex w-full items-center rounded-md px-2.5 py-1.5 text-left text-sm text-zinc-800 hover:bg-zinc-100"
                    >
                      Remove section, keep the text
                    </button>
                    <button
                      type="button"
                      onClick={deleteSection}
                      className="flex w-full items-center rounded-md px-2.5 py-1.5 text-left text-sm text-red-700 hover:bg-red-50"
                    >
                      Delete the whole section
                    </button>
                  </div>
                </div>
              ) : (
                <p className="text-sm text-zinc-600">Click inside a section to change its color or delete it.</p>
              )}
            </CardBody>
          </Card>
        </PopoverContent>
      </Popover>
    )
  },
)

SectionButton.displayName = "SectionButton"
