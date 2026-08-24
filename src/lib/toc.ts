import GithubSlugger from "github-slugger";

/**
 * Table of contents, read straight out of the markdown source.
 *
 * The anchors have to match the `id`s that `rehype-slug` puts on the rendered
 * headings, or every link in the contents is dead. That is why this uses the
 * same `github-slugger` the plugin does, and why it walks *every* heading even
 * though only the top levels are displayed: the slugger de-duplicates by
 * counting repeats ("overview", "overview-1"), so skipping a heading here
 * would shift every slug after it out of step with the rendered page.
 *
 * Scope: ATX headings (`## Like this`). Setext headings (underlined with `===`
 * or `---`) are not listed — the editor's toolbar only ever writes ATX, and
 * recognising setext reliably means disambiguating it from thematic breaks and
 * table delimiter rows. A setext heading still renders and still gets an id;
 * it just doesn't appear in the contents.
 */

export type TocHeading = {
  /** 1 for `#`, 6 for `######`. */
  level: number;
  text: string;
  /** Matches the rendered heading's `id`. */
  slug: string;
};

/** An opening or closing code fence, ``` or ~~~, indented up to 3 spaces. */
const FENCE = /^ {0,3}(`{3,}|~{3,})/;

/**
 * CommonMark ATX: up to 3 spaces of indent, 1-6 hashes, then whitespace before
 * the text. The whitespace is required, which is what keeps `#hashtag` from
 * being read as a heading.
 */
const ATX = /^ {0,3}(#{1,6})(?:[ \t]+(.*?))?[ \t]*$/;

/** `## Heading ##` — the trailing run of hashes is decoration, not content. */
const CLOSING_HASHES = /[ \t]+#+[ \t]*$/;

/**
 * Reduce inline markdown to the text a reader sees, because that is what the
 * heading's id is derived from: `## The **fast** path` is rendered as "The
 * fast path" and slugged from that, not from the asterisks.
 */
function stripInlineMarkdown(text: string): string {
  return text
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1") // image, keep alt text
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1") // link, keep label
    .replace(/`+([^`]*)`+/g, "$1") // inline code
    .replace(/(\*\*|__)(.*?)\1/g, "$2") // bold
    .replace(/(\*|_)(.*?)\1/g, "$2") // italic
    .replace(/~~(.*?)~~/g, "$1") // strikethrough
    .trim();
}

/** Every ATX heading in the document, in order, with its anchor. */
export function extractHeadings(markdown: string): TocHeading[] {
  const slugger = new GithubSlugger();
  const headings: TocHeading[] = [];

  // Which fence character opened the current code block, or null outside one.
  // Headings inside fenced code are shell comments and CSS ids, not headings.
  let openFence: string | null = null;

  for (const line of markdown.split("\n")) {
    const fence = line.match(FENCE);
    if (fence) {
      const marker = fence[1][0];
      if (openFence === null) openFence = marker;
      else if (openFence === marker) openFence = null;
      continue;
    }
    if (openFence !== null) continue;

    const atx = line.match(ATX);
    if (!atx) continue;

    const text = stripInlineMarkdown(
      (atx[2] ?? "").replace(CLOSING_HASHES, ""),
    );
    if (!text) continue;

    headings.push({ level: atx[1].length, text, slug: slugger.slug(text) });
  }

  return headings;
}

/**
 * Headings worth listing. Anything deeper than h3 makes the contents longer
 * than the article it describes, and a single heading is not a contents page.
 */
export function tocHeadings(markdown: string, maxLevel = 3): TocHeading[] {
  const listed = extractHeadings(markdown).filter((h) => h.level <= maxLevel);
  return listed.length > 1 ? listed : [];
}
