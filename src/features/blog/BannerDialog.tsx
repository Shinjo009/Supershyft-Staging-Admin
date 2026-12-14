import { useEffect, useState, type ReactNode } from "react";
import { Modal } from "../../shared/ui/Modal";
import { BlogBanner } from "./BlogBanner";
import { normalizeHex } from "./kit/lib/storyBlocks";
import {
  BANNER_BUTTON_TEXT_MAX,
  BANNER_HEADING_MAX,
  BANNER_LABEL_MAX,
  BANNER_POINT_MAX,
  BANNER_POINTS_MAX,
  BANNER_TEXT_MAX,
  bannerProblem,
  type BannerData,
  type BannerStyle,
} from "./kit/lib/storyBanner";

type Props = {
  open: boolean;
  initial: BannerData;
  /** "Add banner" or "Edit banner". */
  title: string;
  /** True when another banner in the post already uses the top placement. */
  topTaken: boolean;
  uploadImage?: (file: File) => Promise<string>;
  onSave: (banner: BannerData) => void;
  onClose: () => void;
};

const field =
  "mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-zinc-900";

const COLOR_FIELDS: Array<{ key: keyof BannerStyle; label: string }> = [
  { key: "backgroundColor", label: "Background" },
  { key: "color", label: "Text" },
  { key: "buttonColor", label: "Button" },
  { key: "buttonTextColor", label: "Button text" },
];

function Choice({
  active,
  onClick,
  children,
  testId,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
  testId?: string;
}) {
  return (
    <button
      type="button"
      data-testid={testId}
      className={`h-8 rounded-full border px-3 text-xs ${
        active ? "border-zinc-900 bg-zinc-900 text-white" : "border-zinc-300 text-zinc-700 hover:bg-zinc-50"
      }`}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

export function BannerDialog({ open, initial, title, topTaken, uploadImage, onSave, onClose }: Props) {
  const [banner, setBanner] = useState<BannerData>(initial);
  const [error, setError] = useState("");
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    if (!open) return;
    setBanner(initial);
    setError("");
    setUploading(false);
  }, [open, initial]);

  const update = (patch: Partial<BannerData>) => {
    setBanner((current) => ({ ...current, ...patch }));
    setError("");
  };

  const points = Array.from({ length: BANNER_POINTS_MAX }, (_, index) => banner.points[index] || "");

  async function onPickImage(file: File | undefined) {
    if (!file || !uploadImage) return;
    setUploading(true);
    setError("");
    try {
      const src = await uploadImage(file);
      update({ image: { src, alt: banner.image?.alt || "" } });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
    }
  }

  function save() {
    if (banner.placement === "top" && topTaken) {
      setError("This post already has a top banner. Choose “Inside the article”, or change the other banner first.");
      return;
    }
    const problem = bannerProblem(banner);
    if (problem) {
      setError(problem);
      return;
    }
    onSave(banner);
  }

  return (
    <Modal open={open} onClose={onClose} title={title} maxWidthClassName="max-w-3xl" zIndexClassName="z-[70]">
      <div className="space-y-5" data-testid="blog-banner-dialog">
        <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3">
          <p className="mb-2 text-xs font-medium uppercase tracking-wide text-zinc-500">Preview</p>
          <BlogBanner banner={banner} linkable={false} />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <p className="text-sm font-medium text-zinc-700">Where</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <Choice
                testId="blog-banner-placement-top"
                active={banner.placement === "top"}
                onClick={() => update({ placement: "top" })}
              >
                Under the title
              </Choice>
              <Choice
                testId="blog-banner-placement-inline"
                active={banner.placement === "inline"}
                onClick={() => update({ placement: "inline" })}
              >
                Inside the article
              </Choice>
            </div>
            {topTaken && banner.placement === "top" ? (
              <p className="mt-1 text-xs text-amber-700">Another banner is already under the title.</p>
            ) : null}
          </div>
          <div>
            <p className="text-sm font-medium text-zinc-700">Layout</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <Choice active={banner.layout === "strip"} onClick={() => update({ layout: "strip" })}>
                Strip (compact)
              </Choice>
              <Choice active={banner.layout === "card"} onClick={() => update({ layout: "card" })}>
                Card (with points)
              </Choice>
            </div>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block text-sm font-medium text-zinc-700">
            Label
            <input
              className={field}
              value={banner.label}
              maxLength={BANNER_LABEL_MAX}
              placeholder="FREE HEALTH CHECK"
              onChange={(event) => update({ label: event.target.value })}
            />
          </label>
          <label className="block text-sm font-medium text-zinc-700">
            Heading <span className="text-red-600">*</span>
            <input
              className={field}
              value={banner.heading}
              maxLength={BANNER_HEADING_MAX}
              placeholder="Know your body in 69 parameters"
              data-testid="blog-banner-heading-input"
              onChange={(event) => update({ heading: event.target.value })}
            />
          </label>
        </div>

        <label className="block text-sm font-medium text-zinc-700">
          Text
          <textarea
            className={field}
            rows={2}
            value={banner.text}
            maxLength={BANNER_TEXT_MAX}
            placeholder="Book a full-body test with home sample collection."
            onChange={(event) => update({ text: event.target.value })}
          />
        </label>

        {banner.layout === "card" ? (
          <div>
            <p className="text-sm font-medium text-zinc-700">Points (shown with ✓, up to {BANNER_POINTS_MAX})</p>
            <div className="mt-1 grid gap-2 sm:grid-cols-2">
              {points.map((point, index) => (
                <input
                  key={index}
                  className={field}
                  value={point}
                  maxLength={BANNER_POINT_MAX}
                  placeholder={`Point ${index + 1}`}
                  onChange={(event) => {
                    const next = [...points];
                    next[index] = event.target.value;
                    update({ points: next });
                  }}
                />
              ))}
            </div>
          </div>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <p className="text-sm font-medium text-zinc-700">Image</p>
            <input
              className="mt-1 block w-full text-sm"
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              disabled={!uploadImage || uploading}
              onChange={(event) => void onPickImage(event.target.files?.[0])}
            />
            {uploading ? <p className="mt-1 text-xs text-zinc-500">Uploading…</p> : null}
            {banner.image ? (
              <div className="mt-2 space-y-2">
                <input
                  className={field}
                  value={banner.image.alt}
                  maxLength={300}
                  placeholder="Describe the image (alt text)"
                  onChange={(event) =>
                    update({ image: banner.image ? { ...banner.image, alt: event.target.value } : null })
                  }
                />
                <button
                  type="button"
                  className="text-xs text-zinc-600 hover:text-zinc-900"
                  onClick={() => update({ image: null })}
                >
                  Remove image
                </button>
              </div>
            ) : null}
          </div>
          <div className="space-y-3">
            <label className="block text-sm font-medium text-zinc-700">
              Button text
              <input
                className={field}
                value={banner.button?.text || ""}
                maxLength={BANNER_BUTTON_TEXT_MAX}
                placeholder="Book now"
                data-testid="blog-banner-button-text"
                onChange={(event) =>
                  update({ button: { text: event.target.value, href: banner.button?.href || "" } })
                }
              />
            </label>
            <label className="block text-sm font-medium text-zinc-700">
              Button link
              <input
                className={field}
                value={banner.button?.href || ""}
                placeholder="https://www.supershyft.com/gifting"
                data-testid="blog-banner-button-href"
                onChange={(event) =>
                  update({ button: { text: banner.button?.text || "", href: event.target.value } })
                }
              />
            </label>
          </div>
        </div>

        <div>
          <p className="text-sm font-medium text-zinc-700">Colours</p>
          <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {COLOR_FIELDS.map(({ key, label }) => (
              <label key={key} className="flex items-center gap-2 text-xs text-zinc-600">
                <input
                  type="color"
                  className="h-8 w-10 cursor-pointer rounded border border-zinc-300 bg-white p-0.5"
                  value={normalizeHex(banner.style[key]) || "#000000"}
                  onChange={(event) => update({ style: { ...banner.style, [key]: event.target.value } })}
                />
                {label}
              </label>
            ))}
          </div>
        </div>

        {error ? (
          <p className="text-sm text-red-600" role="alert">
            {error}
          </p>
        ) : null}

        <div className="flex flex-col-reverse gap-3 border-t border-zinc-200 pt-4 sm:flex-row sm:justify-end">
          <button
            type="button"
            className="w-full rounded-lg border border-zinc-300 px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50 sm:w-auto"
            onClick={onClose}
          >
            Cancel
          </button>
          <button
            type="button"
            data-testid="blog-banner-save"
            className="w-full rounded-lg bg-zinc-900 px-4 py-2 text-sm font-semibold text-white hover:bg-zinc-800 disabled:opacity-60 sm:w-auto"
            disabled={uploading}
            onClick={save}
          >
            Save banner
          </button>
        </div>
      </div>
    </Modal>
  );
}
