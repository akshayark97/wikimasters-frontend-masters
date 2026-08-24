import { describe, expect, it, vi } from "vitest";
import {
  parseGrammarResponse,
  parseSuggestions,
  unwrapFencedBlock,
} from "@/ai/assistant";

/**
 * What a small local model actually sends back, rather than what it was asked
 * for: fences around the answer, a chatty preamble, JSON in the wrong shape.
 * Each of these once produced a broken result in the editor, so they are all
 * handled deliberately.
 */

const ARTICLE = [
  "# Caching",
  "",
  "Teh cache stores responses so the server dont have to recompute them.",
  "",
  "## When to use it",
  "",
  "Use it for data that changes rarely.",
].join("\n");

describe("unwrapFencedBlock", () => {
  it("removes a fence the model wrapped the whole answer in", () => {
    expect(unwrapFencedBlock("```markdown\n# Title\n\nBody.\n```")).toBe(
      "# Title\n\nBody.",
    );
  });

  it("leaves an unfenced answer alone", () => {
    expect(unwrapFencedBlock("  # Title\n\nBody.  ")).toBe("# Title\n\nBody.");
  });

  it("does not strip a fence that is part of the article", () => {
    // The opening fence isn't at the start, so this is content, not a wrapper.
    const withCode = "# Title\n\n```ts\nconst a = 1;\n```";
    expect(unwrapFencedBlock(withCode)).toBe(withCode);
  });
});

describe("parseGrammarResponse", () => {
  it("accepts a correction of comparable length", () => {
    const corrected = ARTICLE.replace("Teh", "The").replace("dont", "doesn't");
    expect(parseGrammarResponse(corrected, ARTICLE)).toBe(corrected);
  });

  it("unwraps a fenced correction", () => {
    const corrected = ARTICLE.replace("Teh", "The");
    expect(
      parseGrammarResponse(`\`\`\`markdown\n${corrected}\n\`\`\``, ARTICLE),
    ).toBe(corrected);
  });

  it("rejects a conversational answer instead of showing it as a diff", () => {
    // The failure this exists for: applying this would delete the article and
    // replace it with the model's chatter.
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(
      parseGrammarResponse(
        "Sure! I fixed two typos for you. Let me know if you'd like anything else.",
        ARTICLE,
      ),
    ).toBeNull();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it("rejects an answer that ballooned", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(parseGrammarResponse(ARTICLE.repeat(3), ARTICLE)).toBeNull();
    warn.mockRestore();
  });

  it("rejects a rewrite that threw the headings away", () => {
    // Same words, same length, no structure — the article would silently lose
    // its sections, and with them the table of contents.
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const flattened = ARTICLE.replace(/^#+ /gm, "");
    expect(parseGrammarResponse(flattened, ARTICLE)).toBeNull();
    warn.mockRestore();
  });

  it("allows a correction to a typo inside a heading", () => {
    const withTypo = "# Cacheing\n\nSome text about caches.";
    const fixed = "# Caching\n\nSome text about caches.";
    expect(parseGrammarResponse(fixed, withTypo)).toBe(fixed);
  });

  it("rejects an empty answer", () => {
    expect(parseGrammarResponse("   ", ARTICLE)).toBeNull();
  });
});

describe("parseSuggestions", () => {
  it("reads the documented shape", () => {
    const raw = JSON.stringify({
      suggestions: [
        { title: "Add an example", detail: "Show a cache hit and a miss." },
      ],
    });
    expect(parseSuggestions(raw)).toEqual([
      { title: "Add an example", detail: "Show a cache hit and a miss." },
    ]);
  });

  it("accepts a bare array, which models return about as often", () => {
    const raw = JSON.stringify([{ title: "Define the terms", detail: "" }]);
    expect(parseSuggestions(raw)).toEqual([
      { title: "Define the terms", detail: "" },
    ]);
  });

  it("tolerates a missing detail", () => {
    const raw = JSON.stringify({ suggestions: [{ title: "Split section 2" }] });
    expect(parseSuggestions(raw)).toEqual([
      { title: "Split section 2", detail: "" },
    ]);
  });

  it("drops entries with no usable title", () => {
    const raw = JSON.stringify({
      suggestions: [
        { detail: "orphaned detail" },
        { title: "   " },
        { title: "Keep me", detail: "yes" },
        "not an object",
      ],
    });
    expect(parseSuggestions(raw)).toEqual([
      { title: "Keep me", detail: "yes" },
    ]);
  });

  it("caps a runaway list", () => {
    const raw = JSON.stringify({
      suggestions: Array.from({ length: 20 }, (_, i) => ({
        title: `Suggestion ${i}`,
        detail: "…",
      })),
    });
    expect(parseSuggestions(raw)).toHaveLength(6);
  });

  it("returns nothing when the answer isn't JSON at all", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(
      parseSuggestions("Here are my thoughts: the article is fine."),
    ).toEqual([]);
    warn.mockRestore();
  });
});
