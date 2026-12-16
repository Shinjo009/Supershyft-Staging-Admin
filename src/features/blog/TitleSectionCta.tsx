import type { CSSProperties } from "react";
import { ctaBorderCss, normalizeCtaUrl, safeHref } from "./kit/lib/storyBlocks";
import type { HeaderCta } from "./kit/lib/storyHeader";

/** The title section's button as the editor shows it (inside the coloured band, under the description). */
export function TitleSectionCta({ cta }: { cta: HeaderCta }) {
  const label = cta.text.trim() || "Button name";
  const href = safeHref(normalizeCtaUrl(cta.href));
  const style: CSSProperties = {
    display: "inline-block",
    backgroundColor: cta.backgroundColor,
    color: cta.color,
    fontSize: cta.fontSize,
    fontWeight: cta.fontWeight as CSSProperties["fontWeight"],
    borderRadius: cta.borderRadius,
    padding: cta.padding,
    border: ctaBorderCss(cta),
    textDecoration: "none",
    lineHeight: 1.2,
    opacity: cta.text.trim() && href ? 1 : 0.6,
  };
  return (
    <div
      className="writer-title-section-cta"
      data-testid="writer-title-section-cta"
      style={{ textAlign: cta.alignment, margin: "16px 0 4px" }}
    >
      <a
        href={href || undefined}
        style={style}
        target="_blank"
        rel="noopener noreferrer"
        onClick={(event) => event.preventDefault()}
        title={href || "Add a link in Title section"}
      >
        {label}
      </a>
    </div>
  );
}
