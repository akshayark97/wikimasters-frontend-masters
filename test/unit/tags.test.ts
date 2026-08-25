import { describe, expect, it } from "vitest";
import {
  formatTagInput,
  MAX_TAGS_PER_ARTICLE,
  normalizeTagName,
  parseTagInput,
  slugifyTag,
} from "@/lib/tags";

describe("slugifyTag", () => {
  it("lowercases and hyphenates", () => {
    expect(slugifyTag("Server Components")).toBe("server-components");
  });

  it("strips punctuation and accents", () => {
    expect(slugifyTag("Café & Résumé!")).toBe("cafe-resume");
  });

  it("returns an empty slug for input with no word characters", () => {
    expect(slugifyTag("!!!")).toBe("");
  });

  it("never leaves a trailing hyphen after truncation", () => {
    expect(slugifyTag(`${"a".repeat(31)} b`)).not.toMatch(/-$/);
  });
});

describe("normalizeTagName", () => {
  it("collapses whitespace", () => {
    expect(normalizeTagName("  Server   Components  ")).toBe(
      "Server Components",
    );
  });
});

describe("parseTagInput", () => {
  it("returns an empty list for empty input", () => {
    expect(parseTagInput("")).toEqual([]);
    expect(parseTagInput(undefined)).toEqual([]);
  });

  it("splits on commas and keeps display casing", () => {
    expect(parseTagInput("React, Server Components")).toEqual([
      { name: "React", slug: "react" },
      { name: "Server Components", slug: "server-components" },
    ]);
  });

  it("dedupes tags that share a slug, keeping the first spelling", () => {
    expect(parseTagInput("React, react, REACT")).toEqual([
      { name: "React", slug: "react" },
    ]);
  });

  it("drops entries that slugify to nothing", () => {
    expect(parseTagInput("React, !!!, ,")).toEqual([
      { name: "React", slug: "react" },
    ]);
  });

  it("caps the number of tags", () => {
    const input = Array.from({ length: 20 }, (_, i) => `tag${i}`).join(",");
    expect(parseTagInput(input)).toHaveLength(MAX_TAGS_PER_ARTICLE);
  });
});

describe("formatTagInput", () => {
  it("round-trips through parseTagInput", () => {
    const tags = parseTagInput("React, Server Components");
    expect(formatTagInput(tags)).toBe("React, Server Components");
    expect(parseTagInput(formatTagInput(tags))).toEqual(tags);
  });
});
