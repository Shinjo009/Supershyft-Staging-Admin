import { useRef, useState } from "react";
import { PaintPicker } from "./kit/components/tiptap-ui/paint-picker/paint-picker";
import { Card, CardBody } from "./kit/components/tiptap-ui-primitive/card";
import { Popover, PopoverContent, PopoverTrigger } from "./kit/components/tiptap-ui-primitive/popover";
import { SECTION_BG_PRESETS } from "./kit/components/tiptap-extension/section-node-extension";
import { CTA_DEFAULT_STYLE, mediaUrl, normalizeHex } from "./kit/lib/storyBlocks";
import {
  emptyHeaderSection,
  HEADER_IMAGE_WIDTHS,
  type HeaderCta,
  type HeaderSection,
} from "./kit/lib/storyHeader";

type Props = {
  value: HeaderSection | null;
  onChange: (next: HeaderSection | null) => void;
  uploadImage: (file: File) => Promise<string>;
  onError?: (message: string) => void;
};

const PRESETS = [...SECTION_BG_PRESETS, "#0B2C2A", "#1E3A8A", "#111827"] as const;

const choiceClass = (active: boolean) =>
  `h-7 flex-1 rounded-md border px-2 text-xs ${
    active ? "border-zinc-900 bg-zinc-900 text-white" : "border-zinc-300 text-zinc-700 hover:bg-zinc-50"
  }`;

function emptyHeaderCta(): HeaderCta {
  return { text: "", href: "", alignment: "left", ...CTA_DEFAULT_STYLE };
}

/** Button above the title: turns the coloured title section on, picks its colour and side image. */
export function TitleSectionControl({ value, onChange, uploadImage, onError }: Props) {
  const [open, setOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileInput = useRef<HTMLInputElement | null>(null);

  const update = (patch: Partial<HeaderSection>) => onChange({ ...(value || emptyHeaderSection()), ...patch });
  const updateCta = (patch: Partial<HeaderCta>) => {
    const current = value?.cta || emptyHeaderCta();
    update({ cta: { ...current, ...patch } });
  };

  async function pickImage(file: File | undefined) {
    if (!file) return;
    setUploading(true);
    try {
      const src = await uploadImage(file);
      update({ image: { src, alt: value?.image?.alt || "" } });
    } catch (err) {
      onError?.(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="writer-title-section-toggle"
          data-testid="title-section-button"
          aria-label="Title section"
        >
          <span
            aria-hidden
            className="writer-title-section-swatch"
            style={value ? { background: value.backgroundColor } : undefined}
          />
          {value ? "Title section" : "Add title section"}
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        sideOffset={8}
        style={{ zIndex: 80 }}
        onOpenAutoFocus={(event) => event.preventDefault()}
      >
        <Card style={{ minWidth: 270, maxWidth: 310, alignItems: "stretch" }}>
          <CardBody>
            <div className="flex flex-col gap-2" data-testid="title-section-panel">
              <p className="text-sm font-semibold text-zinc-900">Title section</p>
              <p className="text-xs text-zinc-500">
                A coloured band across the whole page behind the title, with an optional image beside it.
              </p>
              {!value ? (
                <button
                  type="button"
                  data-testid="title-section-on"
                  className="rounded-md bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-zinc-800"
                  onClick={() => onChange(emptyHeaderSection())}
                >
                  Turn on
                </button>
              ) : (
                <>
                  <p className="text-xs font-medium text-zinc-700">Background</p>
                  <PaintPicker
                    value={value.backgroundColor}
                    onChange={(paint) => update({ backgroundColor: paint })}
                    presets={PRESETS}
                  />

                  <div className="flex flex-col gap-2 border-t border-zinc-200 pt-2">
                    <p className="text-xs font-medium text-zinc-700">Image beside the title</p>
                    <input
                      ref={fileInput}
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/gif"
                      className="hidden"
                      data-testid="title-section-image-input"
                      onChange={(event) => void pickImage(event.target.files?.[0])}
                    />
                    {value.image ? (
                      <>
                        <div className="flex items-center gap-2">
                          <img
                            src={mediaUrl(value.image.src) || ""}
                            alt=""
                            className="h-12 w-12 rounded border border-zinc-200 object-cover"
                          />
                          <button
                            type="button"
                            disabled={uploading}
                            onClick={() => fileInput.current?.click()}
                            className="rounded-md px-2 py-1 text-xs text-zinc-800 hover:bg-zinc-100 disabled:opacity-50"
                          >
                            {uploading ? "Uploading…" : "Replace"}
                          </button>
                          <button
                            type="button"
                            onClick={() => update({ image: null })}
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
                                className={choiceClass(value.imagePosition === side)}
                                data-testid={`title-section-image-${side}`}
                                onClick={() => update({ imagePosition: side })}
                              >
                                {side === "left" ? "Left" : "Right"}
                              </button>
                            ))}
                          </div>
                        </div>
                        <div>
                          <p className="mb-1 text-xs text-zinc-600">Image width</p>
                          <div className="flex gap-1">
                            {HEADER_IMAGE_WIDTHS.map((width) => (
                              <button
                                key={width}
                                type="button"
                                className={choiceClass(value.imageWidth === width)}
                                onClick={() => update({ imageWidth: width })}
                              >
                                {width}%
                              </button>
                            ))}
                          </div>
                        </div>
                        <input
                          className="w-full rounded-md border border-zinc-300 px-2 py-1 text-xs"
                          value={value.image.alt}
                          maxLength={300}
                          placeholder="Describe the image (alt text)"
                          onChange={(event) =>
                            update({ image: value.image ? { ...value.image, alt: event.target.value } : null })
                          }
                        />
                      </>
                    ) : (
                      <button
                        type="button"
                        disabled={uploading}
                        data-testid="title-section-add-image"
                        onClick={() => fileInput.current?.click()}
                        className="flex w-full items-center rounded-md border border-dashed border-zinc-300 px-2.5 py-1.5 text-left text-sm text-zinc-800 hover:bg-zinc-50 disabled:opacity-50"
                      >
                        {uploading ? "Uploading…" : "Add image beside the title"}
                      </button>
                    )}
                  </div>

                  <div className="flex flex-col gap-2 border-t border-zinc-200 pt-2">
                    <p className="text-xs font-medium text-zinc-700">Button (CTA) in the title section</p>
                    {value.cta ? (
                      <>
                        <input
                          className="w-full rounded-md border border-zinc-300 px-2 py-1 text-xs"
                          data-testid="title-section-cta-text"
                          value={value.cta.text}
                          maxLength={200}
                          placeholder="Button name"
                          onChange={(event) => updateCta({ text: event.target.value })}
                        />
                        <input
                          className="w-full rounded-md border border-zinc-300 px-2 py-1 text-xs"
                          data-testid="title-section-cta-href"
                          type="url"
                          value={value.cta.href}
                          placeholder="https://example.com"
                          onChange={(event) => updateCta({ href: event.target.value })}
                        />
                        <div>
                          <p className="mb-1 text-xs text-zinc-600">Alignment</p>
                          <div className="flex gap-1">
                            {(["left", "center", "right"] as const).map((align) => (
                              <button
                                key={align}
                                type="button"
                                className={choiceClass(value.cta?.alignment === align)}
                                data-testid={`title-section-cta-align-${align}`}
                                onClick={() => updateCta({ alignment: align })}
                              >
                                {align[0].toUpperCase() + align.slice(1)}
                              </button>
                            ))}
                          </div>
                        </div>
                        <p className="text-xs text-zinc-600">Button colour</p>
                        <PaintPicker
                          value={value.cta.backgroundColor}
                          onChange={(paint) =>
                            updateCta({ backgroundColor: normalizeHex(paint) || value.cta?.backgroundColor })
                          }
                          allowGradient={false}
                        />
                        <p className="text-xs text-zinc-600">Text colour</p>
                        <PaintPicker
                          value={value.cta.color}
                          onChange={(paint) => updateCta({ color: normalizeHex(paint) || value.cta?.color })}
                          allowGradient={false}
                        />
                        <button
                          type="button"
                          data-testid="title-section-cta-remove"
                          onClick={() => update({ cta: null })}
                          className="flex w-full items-center rounded-md px-2.5 py-1.5 text-left text-xs text-red-700 hover:bg-red-50"
                        >
                          Remove button
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        data-testid="title-section-add-cta"
                        onClick={() => update({ cta: emptyHeaderCta() })}
                        className="flex w-full items-center rounded-md border border-dashed border-zinc-300 px-2.5 py-1.5 text-left text-sm text-zinc-800 hover:bg-zinc-50"
                      >
                        Add button (CTA)
                      </button>
                    )}
                  </div>

                  <div className="border-t border-zinc-200 pt-2">
                    <button
                      type="button"
                      data-testid="title-section-off"
                      onClick={() => {
                        onChange(null);
                        setOpen(false);
                      }}
                      className="flex w-full items-center rounded-md px-2.5 py-1.5 text-left text-sm text-red-700 hover:bg-red-50"
                    >
                      Turn off title section
                    </button>
                  </div>
                </>
              )}
            </div>
          </CardBody>
        </Card>
      </PopoverContent>
    </Popover>
  );
}
