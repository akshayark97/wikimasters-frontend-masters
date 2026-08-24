import { describe, expect, it } from "vitest";
import { extractHeadings, tocHeadings } from "@/lib/toc";

describe("extractHeadings", () => {
  it("reads level and text from ATX headings", () => {
    const headings = extractHeadings("# One\n\ntext\n\n## Two\n\n### Three");
    expect(headings).toEqual([
      { level: 1, text: "One", slug: "one" },
      { level: 2, text: "Two", slug: "two" },
      { level: 3, text: "Three", slug: "three" },
    ]);
  });

  it("ignores headings inside fenced code blocks", () => {
    // The reference template ships a ```ts block; a shell comment in one would
    // otherwise show up in the contents.
    const markdown = [
      "## Real heading",
      "",
      "```bash",
      "# not a heading, it's a comment",
      "```",
      "",
      "## After the fence",
    ].join("\n");

    expect(extractHeadings(markdown).map((h) => h.text)).toEqual([
      "Real heading",
      "After the fence",
    ]);
  });

  it("handles tilde fences and fences with an info string", () => {
    const markdown = [
      "~~~python",
      "# comment",
      "~~~",
      '```js title="x"',
      "# another",
      "```",
      "## Only me",
    ].join("\n");

    expect(extractHeadings(markdown).map((h) => h.text)).toEqual(["Only me"]);
  });

  it("does not treat a hash without a space as a heading", () => {
    expect(extractHeadings("#hashtag\n\n#### Real")).toEqual([
      { level: 4, text: "Real", slug: "real" },
    ]);
  });

  it("drops a closing run of hashes", () => {
    expect(extractHeadings("## Heading ##")[0]).toEqual({
      level: 2,
      text: "Heading",
      slug: "heading",
    });
  });

  it("slugs the text a reader sees, not the markup around it", () => {
    const headings = extractHeadings(
      "## The **fast** path\n## Use `useMemo`\n## See [the docs](https://example.com)",
    );
    expect(headings.map((h) => h.text)).toEqual([
      "The fast path",
      "Use useMemo",
      "See the docs",
    ]);
    expect(headings.map((h) => h.slug)).toEqual([
      "the-fast-path",
      "use-usememo",
      "see-the-docs",
    ]);
  });

  it("de-duplicates repeated headings the way rehype-slug does", () => {
    // Both must agree or the second link in the contents goes to the first
    // section.
    const headings = extractHeadings("## Example\n## Example\n## Example");
    expect(headings.map((h) => h.slug)).toEqual([
      "example",
      "example-1",
      "example-2",
    ]);
  });

  it("keeps de-duplication in step even across headings that aren't listed", () => {
    // The h4 is not displayed, but it still consumes "notes", so the later h2
    // has to be "notes-1".
    const markdown = "#### Notes\n\n## Notes";
    const all = extractHeadings(markdown);
    expect(all.map((h) => h.slug)).toEqual(["notes", "notes-1"]);
    expect(tocHeadings(`${markdown}\n## Другое`)[0].slug).toBe("notes-1");
  });

  it("skips empty headings and returns nothing for prose", () => {
    expect(extractHeadings("#\n\nJust a paragraph.")).toEqual([]);
  });
});

describe("tocHeadings", () => {
  it("omits headings deeper than the cap", () => {
    const markdown = "# A\n## B\n### C\n#### D";
    expect(tocHeadings(markdown).map((h) => h.text)).toEqual(["A", "B", "C"]);
  });

  it("returns nothing when there is only one heading to list", () => {
    // A contents page with a single entry is noise.
    expect(tocHeadings("# Only heading\n\nSome prose.")).toEqual([]);
  });
});
