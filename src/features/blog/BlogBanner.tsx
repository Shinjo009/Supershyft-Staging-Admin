import { mediaUrl, safeHref } from "./kit/lib/storyBlocks";
import type { BannerData } from "./kit/lib/storyBanner";
import "./blogArticle.css";

type Props = {
  banner: BannerData;
  /** In the editor the button is shown but does not navigate. */
  linkable?: boolean;
};

/** Promo banner: "strip" (compact row) or "card" (image, heading, ✓ points, button). */
export function BlogBanner({ banner, linkable = true }: Props) {
  const image = banner.image?.src ? mediaUrl(banner.image.src) : null;
  const href = banner.button ? safeHref(banner.button.href) : null;
  const points = banner.points.map((point) => point.trim()).filter(Boolean);
  const buttonStyle = {
    backgroundColor: banner.style.buttonColor,
    color: banner.style.buttonTextColor,
  };

  const button =
    banner.button?.text.trim() && href ? (
      linkable ? (
        <a
          className="blog-banner-button"
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          style={buttonStyle}
          data-testid="blog-banner-button"
        >
          {banner.button.text}
        </a>
      ) : (
        <span className="blog-banner-button" style={buttonStyle} role="link" aria-disabled="true">
          {banner.button.text}
        </span>
      )
    ) : null;

  return (
    <aside
      className={`blog-banner blog-banner--${banner.layout}`}
      style={{ backgroundColor: banner.style.backgroundColor, color: banner.style.color }}
      aria-label={banner.heading || "Banner"}
      data-testid={`blog-banner-${banner.placement}`}
    >
      <div className="blog-banner-inner">
        {image ? (
          <div className="blog-banner-media">
            <img src={image} alt={banner.image?.alt || ""} />
          </div>
        ) : null}
        <div className="blog-banner-body">
          {banner.label.trim() ? <div className="blog-banner-label">{banner.label}</div> : null}
          <div className="blog-banner-heading" role="heading" aria-level={2}>
            {banner.heading || "Banner heading"}
          </div>
          {banner.text.trim() ? <div className="blog-banner-text">{banner.text}</div> : null}
          {banner.layout === "card" && points.length ? (
            <div className="blog-banner-points" role="list">
              {points.map((point, index) => (
                <div key={index} role="listitem">
                  <span aria-hidden="true">✓</span> {point}
                </div>
              ))}
            </div>
          ) : null}
          {banner.layout === "card" ? button : null}
        </div>
        {banner.layout === "strip" && button ? <div className="blog-banner-action">{button}</div> : null}
      </div>
    </aside>
  );
}
