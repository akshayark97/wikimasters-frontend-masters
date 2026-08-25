import { tocHeadings } from "@/lib/toc";

/**
 * "On this page", generated from the article's own markdown.
 *
 * Renders nothing for an article with fewer than two listed headings, so short
 * pages look exactly as they did before. Links point at the ids `rehype-slug`
 * puts on the rendered headings — see src/lib/toc.ts for why the two agree.
 */
export default function TableOfContents({ content }: { content: string }) {
  const headings = tocHeadings(content);
  if (headings.length === 0) return null;

  // Indent relative to the shallowest heading present, so an article that
  // starts at h2 doesn't render its whole contents pushed one level in.
  const base = Math.min(...headings.map((heading) => heading.level));

  return (
    <nav
      aria-label="Table of contents"
      className="mb-8 rounded-lg border bg-muted/30 p-4"
    >
      <p className="mb-2 text-sm font-semibold text-foreground">On this page</p>
      <ol className="flex flex-col gap-1">
        {headings.map((heading) => (
          <li
            key={heading.slug}
            style={{ paddingLeft: `${(heading.level - base) * 0.875}rem` }}
          >
            <a
              href={`#${heading.slug}`}
              className="text-sm text-muted-foreground hover:text-foreground hover:underline"
            >
              {heading.text}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}
