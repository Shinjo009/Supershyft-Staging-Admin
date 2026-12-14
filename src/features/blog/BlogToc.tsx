import { jumpToHeading, type ArticleToc } from "./blogTocContext";
import "./blogArticle.css";

function TocList({ toc }: { toc: ArticleToc }) {
  return (
    <ol className="blog-toc-list">
      {toc.entries.map((entry) => (
        <li key={entry.id} className={entry.level === 2 ? "is-sub" : undefined}>
          <a
            href={`#${entry.id}`}
            className={toc.activeId === entry.id ? "is-active" : undefined}
            aria-current={toc.activeId === entry.id ? "location" : undefined}
            onClick={(event) => {
              event.preventDefault();
              jumpToHeading(event.currentTarget, entry.id);
            }}
          >
            {entry.label}
          </a>
        </li>
      ))}
    </ol>
  );
}

/** Desktop: stays in view beside the article while scrolling. */
export function TocSidebar({ toc }: { toc: ArticleToc }) {
  return (
    <nav className="blog-toc blog-toc-sidebar" aria-label={toc.title} data-testid="blog-toc-sidebar">
      <p className="blog-toc-title">{toc.title}</p>
      <TocList toc={toc} />
    </nav>
  );
}

/** Mobile and tablet: a box that opens and closes, placed where the toc block is. */
export function TocInline({ toc }: { toc: ArticleToc }) {
  return (
    <details className="blog-toc blog-toc-inline" data-testid="blog-toc-inline">
      <summary className="blog-toc-title">{toc.title}</summary>
      <TocList toc={toc} />
    </details>
  );
}
