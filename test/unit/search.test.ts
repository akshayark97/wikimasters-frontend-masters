import { describe, expect, it } from "vitest";
import { isMissingSchemaError } from "@/lib/data/resilience";
import { toVectorLiteral } from "@/lib/data/vector";
import {
  SEARCH_HIGHLIGHT_END,
  SEARCH_HIGHLIGHT_START,
  splitHighlights,
} from "@/lib/search-markers";

const hl = (text: string) =>
  `${SEARCH_HIGHLIGHT_START}${text}${SEARCH_HIGHLIGHT_END}`;

describe("splitHighlights", () => {
  it("returns a single plain segment when nothing is highlighted", () => {
    expect(splitHighlights("no markers here")).toEqual([
      { text: "no markers here", highlighted: false },
    ]);
  });

  it("splits highlighted words out of the snippet", () => {
    expect(splitHighlights(`a ${hl("bee")} c`)).toEqual([
      { text: "a ", highlighted: false },
      { text: "bee", highlighted: true },
      { text: " c", highlighted: false },
    ]);
  });

  it("handles several highlights", () => {
    const segments = splitHighlights(`${hl("one")} and ${hl("two")}`);
    expect(segments.filter((segment) => segment.highlighted)).toEqual([
      { text: "one", highlighted: true },
      { text: "two", highlighted: true },
    ]);
  });

  it("leaves an unterminated marker as plain text rather than dropping it", () => {
    const snippet = `dangling ${SEARCH_HIGHLIGHT_START}tail`;
    expect(splitHighlights(snippet)).toEqual([
      { text: snippet, highlighted: false },
    ]);
  });
});

describe("toVectorLiteral", () => {
  it("formats an embedding as a pgvector literal", () => {
    expect(toVectorLiteral([0.1, -0.2, 3])).toBe("[0.1,-0.2,3]");
  });
});

describe("isMissingSchemaError", () => {
  it("recognises undefined_table by SQLSTATE code", () => {
    expect(isMissingSchemaError({ code: "42P01" })).toBe(true);
  });

  it("recognises the message on a wrapped driver error", () => {
    const wrapped = new Error("query failed", {
      cause: new Error('relation "article_tags" does not exist'),
    });
    expect(isMissingSchemaError(wrapped)).toBe(true);
  });

  it("does not swallow unrelated errors", () => {
    expect(isMissingSchemaError(new Error("connection terminated"))).toBe(false);
    expect(isMissingSchemaError({ code: "23505" })).toBe(false);
  });
});
