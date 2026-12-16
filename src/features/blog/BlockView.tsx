/**
 * Story block renderer for View Blog and the editor preview.
 *
 * Mirrors the website (SupershyftNew src/components/BlogPage/BlockView.tsx): same markup and
 * class names, styled by siteArticle.css, so the admin shows a post the way the site does.
 * Admin additions: heading link names (for the contents), the contents box and banners.
 */
import type { CSSProperties } from "react";
import {
  blockText,
  codeLanguage,
  fontSizeCss,
  fontWeightCss,
  headingTag,
  isTaskList,
  listTag,
  mediaAlign,
  mediaAlt,
  mediaHeight,
  mediaSrc,
  mediaUrl,
  mediaWidth,
  normalizeHex,
  paintFillStyle,
  safeHref,
  sectionBackground,
  sectionChildren,
  sectionImage,
  vimeoId,
  youtubeId,
  type Mark,
  type RichCell,
  type StoryBlock,
} from "./kit/lib/storyBlocks";
import { FaqAccordion } from "./FaqAccordion";
import { RichText } from "./RichText";
import { BlogBanner } from "./BlogBanner";
import { TocInline } from "./BlogToc";
import { SiteInstagramEmbed } from "./SiteInstagramEmbed";
import { useArticleToc } from "./blogTocContext";
import { bannerFromBlock } from "./kit/lib/storyBanner";
import { cleanAnchor } from "./kit/lib/storyToc";
import "./siteArticle.css";

export { RichText } from "./RichText";

type Align = "center" | "right" | "justify";

function cellParts(value: RichCell | undefined): { text: string; marks: Mark[] } {
  if (value && typeof value === "object") return { text: value.text || "", marks: value.marks || [] };
  return { text: "", marks: [] };
}

function RichCellView({ value }: { value: RichCell }) {
  const { text, marks } = cellParts(value);
  return <RichText text={text} marks={marks} />;
}

/** Website rule: `alignment` (CTA buttons) or the text-align style. */
function siteAlign(block: StoryBlock): Align | undefined {
  const raw = String(block?.alignment || block?.attributes?.style?.textAlign || "")
    .trim()
    .toLowerCase();
  return raw === "center" || raw === "right" || raw === "justify" ? raw : undefined;
}

function alignStyle(block: StoryBlock): CSSProperties | undefined {
  const align = siteAlign(block);
  return align ? { textAlign: align } : undefined;
}

/** Website rule for CTA buttons: only the styles set on the block override the site's red button. */
function buttonStyle(block: StoryBlock): CSSProperties | undefined {
  const style = block?.attributes?.style as Record<string, unknown> | undefined;
  if (!style || typeof style !== "object") return undefined;
  const next: CSSProperties = {};
  const bg = normalizeHex(String(style.backgroundColor ?? ""));
  if (bg) next.backgroundColor = bg;
  const color = normalizeHex(String(style.color ?? ""));
  if (color) next.color = color;
  const size = fontSizeCss(String(style.fontSize ?? ""));
  if (size) next.fontSize = size;
  const weight = String(style.fontWeight ?? "").trim();
  if (weight) {
    const named = fontWeightCss(weight);
    next.fontWeight = (named || weight) as CSSProperties["fontWeight"];
  }
  const radius = String(style.borderRadius || "").trim();
  if (/^\d{1,3}px$/i.test(radius)) next.borderRadius = radius;
  const padding = String(style.padding || "").trim();
  if (/^(\d{1,3}px)(\s+\d{1,3}px){0,3}$/i.test(padding)) next.padding = padding;
  return Object.keys(next).length ? next : undefined;
}

export function BlockView({ block }: { block: StoryBlock }) {
  const tag = (block.tag || "").trim().toLowerCase();

  if (tag === "section") {
    const children = sectionChildren(block);
    if (!children.length) return null;
    const image = sectionImage(block);
    const imageSrc = image ? mediaUrl(image.src) : null;
    if (image && imageSrc) {
      return (
        <section
          className={`blog-section blog-section--with-image blog-section--image-${image.position}${
            block.attributes?.fullWidth === true ? " blog-section--full" : ""
          }`}
          style={{
            ...paintFillStyle(sectionBackground(block) || "#eff6ff"),
            ["--blog-section-image-width" as string]: `${image.width}%`,
          }}
        >
          <div className="blog-section-grid">
            <figure className="blog-section-media">
              <img src={imageSrc} alt={image.alt} />
            </figure>
            <div className="blog-section-body">
              {children.map((child, index) => (
                <BlockView key={index} block={child} />
              ))}
            </div>
          </div>
        </section>
      );
    }
    return (
      <section
        className={`blog-section${block.attributes?.fullWidth === true ? " blog-section--full" : ""}`}
        style={paintFillStyle(sectionBackground(block) || "#eff6ff")}
      >
        {children.map((child, index) => (
          <BlockView key={index} block={child} />
        ))}
      </section>
    );
  }
  if (tag === "p") {
    return (
      <p className="blog-p" style={alignStyle(block)}>
        <RichText text={blockText(block)} marks={block.marks} />
      </p>
    );
  }
  if (/^h[1-6]$/.test(tag)) {
    const original = headingTag(block);
    // The website shows the post title as the page's h1, so editor H1s become h2 there.
    const Tag = (original === "h1" ? "h2" : original) as "h2" | "h3" | "h4" | "h5" | "h6";
    return (
      <Tag
        id={cleanAnchor(block.attributes?.anchor) || undefined}
        className={`blog-heading blog-heading-${Tag}`}
        style={alignStyle(block)}
      >
        <RichText text={blockText(block)} marks={block.marks} />
      </Tag>
    );
  }
  if (tag === "blockquote") {
    return (
      <blockquote className="blog-quote">
        <p style={alignStyle(block)}>
          <RichText text={blockText(block)} marks={block.marks} />
        </p>
      </blockquote>
    );
  }
  if ((tag === "ul" || tag === "ol") && isTaskList(block)) {
    const legacyChecked = block.checked || [];
    return (
      <ul className="blog-task-list">
        {(block.items || []).map((item, index) => {
          const done = typeof item?.checked === "boolean" ? item.checked : Boolean(legacyChecked[index]);
          return (
            <li key={index} className={`blog-task-item${done ? " is-done" : ""}`}>
              <input type="checkbox" checked={done} readOnly disabled aria-label={done ? "Done" : "Not done"} />
              <span>
                <RichCellView value={item} />
              </span>
            </li>
          );
        })}
      </ul>
    );
  }
  if (tag === "ul" || tag === "ol") {
    const items = (block.items || []).map((item, index) => (
      <li key={index}>
        <RichCellView value={item} />
      </li>
    ));
    return listTag(block) === "ol" ? (
      <ol className="blog-list blog-list-ol">{items}</ol>
    ) : (
      <ul className="blog-list blog-list-ul">{items}</ul>
    );
  }
  if (tag === "table") {
    return (
      <div className="blog-table-wrap">
        <table className="blog-table">
          {(block.headers || []).length ? (
            <thead>
              <tr>
                {(block.headers || []).map((cell, index) => (
                  <th key={index}>
                    <RichCellView value={cell} />
                  </th>
                ))}
              </tr>
            </thead>
          ) : null}
          <tbody>
            {(block.rows || []).map((row, rowIndex) => (
              <tr key={rowIndex}>
                {(row || []).map((cell, cellIndex) => (
                  <td key={cellIndex}>
                    <RichCellView value={cell} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }
  if (tag === "img") {
    const src = mediaUrl(mediaSrc(block));
    if (!src) return null;
    const width = mediaWidth(block);
    const height = mediaHeight(block);
    const align = mediaAlign(block);
    return (
      <figure
        className={`blog-media blog-media--w${width} blog-media--h${height} blog-media--${align}`}
        style={{
          ["--blog-img-width" as string]: `${width}%`,
          ["--blog-img-height" as string]: String(height),
        }}
        data-width={width}
        data-height={height}
        data-align={align}
      >
        <img src={src} alt={mediaAlt(block)} />
      </figure>
    );
  }
  if (tag === "audio") {
    const src = mediaUrl(mediaSrc(block));
    if (!src) return null;
    return (
      <figure className="blog-media">
        <audio controls src={src} />
      </figure>
    );
  }
  if (tag === "video") {
    const src = mediaUrl(mediaSrc(block));
    if (!src) return null;
    const youtube = youtubeId(src);
    if (youtube) {
      return (
        <figure className="blog-video">
          <iframe src={`https://www.youtube-nocookie.com/embed/${youtube}`} title="Video" allowFullScreen />
        </figure>
      );
    }
    const vimeo = vimeoId(src);
    if (vimeo) {
      return (
        <figure className="blog-video">
          <iframe src={`https://player.vimeo.com/video/${vimeo}`} title="Video" allowFullScreen />
        </figure>
      );
    }
    return (
      <figure className="blog-media">
        <video controls src={src} />
      </figure>
    );
  }
  if (tag === "instagram") {
    const src = mediaSrc(block);
    if (!src) return null;
    return (
      <figure className="blog-media blog-instagram-wrap">
        <SiteInstagramEmbed src={src} />
      </figure>
    );
  }
  if (tag === "faq") {
    return <FaqAccordion block={block} />;
  }
  if (tag === "pre") {
    return (
      <pre className="blog-code">
        <code data-language={codeLanguage(block)}>{blockText(block)}</code>
      </pre>
    );
  }
  if (tag === "hr") return <hr className="blog-hr" />;
  if (tag === "toc") return <TocBlock />;
  if (tag === "banner") {
    const banner = bannerFromBlock(block);
    // The top banner is shown under the title by BlogArticleBody.
    if (!banner.heading.trim() || banner.placement === "top") return null;
    return <BlogBanner banner={banner} />;
  }
  if (tag === "a") {
    const href = safeHref(String(block.attributes?.href || "").trim());
    const label = blockText(block).trim();
    if (!href || !label) return null;
    const target = String(block.attributes?.target || "").trim();
    const align = siteAlign(block);
    const link = (
      <a
        className="blog-cta"
        href={href}
        style={buttonStyle(block)}
        target={target === "_blank" || target === "_self" ? target : undefined}
        rel={target === "_blank" ? "noopener noreferrer" : undefined}
      >
        {label}
      </a>
    );
    if (align) {
      return (
        <p className="blog-cta-wrap" style={{ textAlign: align }}>
          {link}
        </p>
      );
    }
    return link;
  }
  return null;
}

/** Where the contents block sits: the opening "Contents" box on narrow screens. */
function TocBlock() {
  const toc = useArticleToc();
  if (!toc || !toc.entries.length) return null;
  return <TocInline toc={toc} />;
}
