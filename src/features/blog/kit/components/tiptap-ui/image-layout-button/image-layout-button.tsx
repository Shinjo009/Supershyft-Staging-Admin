import { forwardRef, useCallback, useEffect, useRef, useState } from "react"
import type { Editor } from "@tiptap/react"
import { NodeSelection } from "@tiptap/pm/state"

import { useTiptapEditor } from "../../../hooks/use-tiptap-editor"
import {
  IMG_ALIGNS,
  IMG_DEFAULT_HEIGHT,
  IMG_DEFAULT_WIDTH,
  IMG_HEIGHTS,
  IMG_WIDTHS,
  normalizeImgAlign,
  normalizeImgHeight,
  normalizeImgWidth,
  type ImgAlign,
  type ImgHeight,
  type ImgWidth,
} from "../../../storyMediaNodes"
import type { ButtonProps } from "../../tiptap-ui-primitive/button"
import { Button } from "../../tiptap-ui-primitive/button"
import { Card, CardBody } from "../../tiptap-ui-primitive/card"
import { Popover, PopoverContent, PopoverTrigger } from "../../tiptap-ui-primitive/popover"

const choiceClass = (active: boolean) =>
  `h-7 flex-1 rounded-md border px-2 text-xs ${
    active ? "border-zinc-900 bg-zinc-900 text-white" : "border-zinc-300 text-zinc-700 hover:bg-zinc-50"
  }`

type ImageLayout = { width: ImgWidth; height: ImgHeight; align: ImgAlign }

function imageSelection(editor: Editor | null): ({ pos: number } & ImageLayout) | null {
  if (!editor) return null
  const { selection } = editor.state
  if (!(selection instanceof NodeSelection) || selection.node.type.name !== "image") return null
  const attrs = selection.node.attrs
  return {
    pos: selection.from,
    width: normalizeImgWidth(attrs.width),
    height: normalizeImgHeight(attrs.height),
    align: normalizeImgAlign(attrs.align),
  }
}

export interface ImageLayoutButtonProps extends Omit<ButtonProps, "type"> {
  editor?: Editor | null
}

export const ImageLayoutButton = forwardRef<HTMLButtonElement, ImageLayoutButtonProps>(
  ({ editor: providedEditor, ...buttonProps }, ref) => {
    const { editor } = useTiptapEditor(providedEditor)
    const [open, setOpen] = useState(false)
    const [layout, setLayout] = useState<ImageLayout | null>(null)
    const imagePos = useRef<number | null>(null)

    const sync = useCallback(() => {
      const selected = imageSelection(editor)
      if (selected) {
        imagePos.current = selected.pos
        setLayout({ width: selected.width, height: selected.height, align: selected.align })
        return
      }
      if (!open) {
        imagePos.current = null
        setLayout(null)
      }
    }, [editor, open])

    useEffect(() => {
      if (!editor) return
      sync()
      editor.on("selectionUpdate", sync)
      editor.on("transaction", sync)
      return () => {
        editor.off("selectionUpdate", sync)
        editor.off("transaction", sync)
      }
    }, [editor, sync])

    const applyAttrs = useCallback(
      (patch: Partial<ImageLayout>) => {
        if (!editor) return
        const pos = imagePos.current
        if (pos == null) return
        const node = editor.state.doc.nodeAt(pos)
        if (!node || node.type.name !== "image") return
        const next: ImageLayout = {
          width: patch.width ?? normalizeImgWidth(node.attrs.width),
          height: patch.height ?? normalizeImgHeight(node.attrs.height),
          align: patch.align ?? normalizeImgAlign(node.attrs.align),
        }
        const { tr } = editor.state
        tr.setNodeMarkup(pos, undefined, { ...node.attrs, ...next })
        tr.setSelection(NodeSelection.create(tr.doc, pos))
        editor.view.dispatch(tr)
        editor.view.focus()
        setLayout(next)
      },
      [editor],
    )

    if (!layout && !open) return null
    const shown =
      layout ??
      ({
        width: IMG_DEFAULT_WIDTH,
        height: IMG_DEFAULT_HEIGHT,
        align: "left",
      } as ImageLayout)

    return (
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            ref={ref}
            data-active-state="on"
            data-testid="image-layout-button"
            aria-label="Resize image"
            tooltip="Resize image"
            onMouseDown={(event) => event.preventDefault()}
            {...buttonProps}
          >
            <span className="tiptap-button-text">Resize</span>
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-64 p-0" onOpenAutoFocus={(event) => event.preventDefault()}>
          <Card>
            <CardBody className="flex flex-col gap-3 p-3" data-testid="image-layout-panel">
              <div>
                <p className="mb-1 text-xs font-semibold text-zinc-900">Width</p>
                <div className="flex gap-1">
                  {IMG_WIDTHS.map((width) => (
                    <button
                      key={width}
                      type="button"
                      className={choiceClass(shown.width === width)}
                      data-testid={`image-width-${width}`}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => applyAttrs({ width })}
                    >
                      {width}%
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <p className="mb-1 text-xs font-semibold text-zinc-900">Height</p>
                <div className="flex gap-1">
                  {IMG_HEIGHTS.map((height) => (
                    <button
                      key={height}
                      type="button"
                      className={choiceClass(shown.height === height)}
                      data-testid={`image-height-${height}`}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => applyAttrs({ height })}
                    >
                      {height}%
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <p className="mb-1 text-xs font-semibold text-zinc-900">Align</p>
                <div className="flex gap-1">
                  {IMG_ALIGNS.map((align) => (
                    <button
                      key={align}
                      type="button"
                      className={choiceClass(shown.align === align)}
                      data-testid={`image-align-${align}`}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => applyAttrs({ align })}
                    >
                      {align === "left" ? "Left" : align === "center" ? "Center" : "Right"}
                    </button>
                  ))}
                </div>
              </div>
            </CardBody>
          </Card>
        </PopoverContent>
      </Popover>
    )
  },
)

ImageLayoutButton.displayName = "ImageLayoutButton"
