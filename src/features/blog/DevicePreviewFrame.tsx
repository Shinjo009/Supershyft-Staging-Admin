import { useMemo, useRef } from "react";
import { BlockView } from "./BlockView";
import { BlogBanner } from "./BlogBanner";
import { TocSidebar } from "./BlogToc";
import { ArticleTocContext, useActiveHeading, type ArticleToc } from "./blogTocContext";
import { bannerFromBlock } from "./kit/lib/storyBanner";
import { assignHeadingAnchors, buildToc, findTocBlock, tocTitle } from "./kit/lib/storyToc";
import { formatSiteDate } from "./blogMeta";
import { pageBackgroundStyle } from "./pageBackgroundStyle";
import { mediaUrl, type StoryBlock } from "./kit/lib/storyBlocks";
import { headerCtaBlock, titleSectionClass, titleSectionStyle, type HeaderSection } from "./kit/lib/storyHeader";
import "./siteArticle.css";

export type { DeviceMode } from "../../shared/ui/DevicePreviewFrame";
export { DevicePreviewFrame } from "../../shared/ui/DevicePreviewFrame";

type ArticleProps = {
  title: string;
  description?: string;
  content: StoryBlock[];
  backgroundColor?: string | null;
  backgroundImageUrl?: string | null;
  /** Coloured, full-width title area with an optional side image. */
  headerSection?: HeaderSection | null;
  authorName?: string | null;
  /** Author photo, shown beside the name like on the website. */
  avatarUrl?: string | null;
  /** Category name, shown above the title like on the website. */
  category?: string | null;
  readTime?: number | null;
  publishedAt?: string | null;
};

/**
 * A post as www.supershyft.com/blog/<slug> shows it (SupershyftNew BlogPostPage + BlogArticle),
 * plus the table of contents and banners. Used by View Blog and the editor preview.
 */
export function BlogArticleBody({
  title,
  description,
  content,
  backgroundColor,
  backgroundImageUrl,
  headerSection = null,
  authorName,
  avatarUrl,
  category,
  readTime,
  publishedAt,
}: ArticleProps) {
  const bg = pageBackgroundStyle(backgroundColor, backgroundImageUrl);
  const mins = Math.max(1, Number(readTime) || 1);
  const date = formatSiteDate(publishedAt);
  const avatar = mediaUrl(avatarUrl || "") || "";
  const headerImage = headerSection?.image ? mediaUrl(headerSection.image.src) : null;
  const headerCta = useMemo(() => (headerSection ? headerCtaBlock(headerSection.cta) : null), [headerSection]);

  // Headings get link names (same rule as the API), so contents links work in unsaved previews too.
  const blocks = useMemo(() => assignHeadingAnchors(content || []), [content]);
  const entries = useMemo(() => buildToc(blocks), [blocks]);
  const tocHeading = tocTitle(findTocBlock(blocks));
  const topBanner = useMemo(() => {
    const block = blocks.find((item) => item?.tag === "banner" && item.attributes?.placement === "top");
    const banner = block ? bannerFromBlock(block) : null;
    return banner?.heading.trim() ? banner : null;
  }, [blocks]);

  const shellRef = useRef<HTMLDivElement>(null);
  const ids = useMemo(() => entries.map((entry) => entry.id), [entries]);
  const activeId = useActiveHeading(ids, shellRef);
  const toc: ArticleToc | null = entries.length ? { title: tocHeading, entries, activeId } : null;

  return (
    <div ref={shellRef} className="blog-article-shell site-blog" style={bg || { backgroundColor: "#ffffff" }}>
      <ArticleTocContext.Provider value={toc}>
        <div className="site-container">
          <div className={`blog-article-layout${toc ? " has-toc" : ""}`}>
            <article className="blog-article blog-article-main">
              <header
                className={`blog-article-header ${titleSectionClass(headerSection, "blog-title-section")}`}
                style={titleSectionStyle(headerSection)}
                data-testid="blog-title-section"
              >
                <div className="blog-title-section-text">
                {category?.trim() ? <p className="blog-article-kicker">{category.trim()}</p> : null}
                <h1 className="blog-article-title">{title || "Untitled"}</h1>
                {description ? <p className="blog-article-dek">{description}</p> : null}
                {headerCta ? (
                  <div className="blog-title-section-cta" data-testid="blog-title-section-cta">
                    <BlockView block={headerCta} />
                  </div>
                ) : null}
                <div className="blog-byline">
                  {avatar ? <img className="blog-avatar" src={avatar} alt="" /> : null}
                  <div>
                    {authorName?.trim() ? <p className="blog-byline-name">{authorName.trim()}</p> : null}
                    <p className="blog-byline-meta">
                      {mins} min read
                      {date ? ` · ${date}` : ""}
                    </p>
                  </div>
                </div>
                {/* Like the website: the top banner sits inside the title section when there is one. */}
                {headerSection && topBanner ? <BlogBanner banner={topBanner} /> : null}
                </div>
                {headerImage ? (
                  <figure className="blog-title-section-media">
                    <img src={headerImage} alt={headerSection?.image?.alt || ""} />
                  </figure>
                ) : null}
              </header>
              {!headerSection && topBanner ? <BlogBanner banner={topBanner} /> : null}
              <div className="blog-article-body">
                {blocks.map((block, index) => (
                  <BlockView key={index} block={block} />
                ))}
              </div>
            </article>
            {toc ? <TocSidebar toc={toc} /> : null}
          </div>
        </div>
      </ArticleTocContext.Provider>
    </div>
  );
}
