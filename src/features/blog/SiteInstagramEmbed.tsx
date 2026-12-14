import { instagramEmbedUrl, normalizeInstagramUrl } from "./kit/lib/storyBlocks";

/**
 * Instagram post exactly as the website shows it (SupershyftNew InstagramEmbed): iframe with an
 * "Open on Instagram" link, or a small card when the link cannot be embedded.
 */
export function SiteInstagramEmbed({ src }: { src: string }) {
  const permalink = normalizeInstagramUrl(src) || src.trim();
  const embedSrc = instagramEmbedUrl(src);

  if (!permalink) return null;

  if (!embedSrc) {
    return (
      <div className="blog-instagram blog-instagram-card" data-testid="blog-instagram-embed">
        <div className="blog-instagram-card-head">
          <span className="blog-instagram-badge" aria-hidden="true" />
          <div>
            <strong>Instagram post</strong>
            <p>{permalink}</p>
          </div>
        </div>
        <p className="blog-instagram-fallback" style={{ padding: "1rem" }}>
          <a href={permalink} target="_blank" rel="noopener noreferrer">
            Open on Instagram
          </a>
        </p>
      </div>
    );
  }

  return (
    <div className="blog-instagram" data-testid="blog-instagram-embed">
      <iframe
        key={embedSrc}
        className="blog-instagram-iframe"
        src={`${embedSrc}/captioned`}
        title="Instagram post"
        loading="lazy"
        allow="encrypted-media; clipboard-write; web-share"
        allowFullScreen
        scrolling="no"
      />
      <p className="blog-instagram-fallback">
        <a href={permalink} target="_blank" rel="noopener noreferrer">
          Open on Instagram
        </a>
      </p>
    </div>
  );
}
