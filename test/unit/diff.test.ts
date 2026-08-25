import { describe, expect, it } from "vitest";
import { diffLines, diffStat } from "@/lib/diff";

const texts = (lines: ReturnType<typeof diffLines>, type: string) =>
  lines.filter((l) => l.type === type).map((l) => l.text);

describe("diffLines", () => {
  it("reports no changes for identical text", () => {
    const lines = diffLines("a\nb", "a\nb");
    expect(lines.every((l) => l.type === "unchanged")).toBe(true);
    expect(diffStat(lines)).toEqual({ added: 0, removed: 0 });
  });

  it("detects an inserted line while keeping the rest unchanged", () => {
    const lines = diffLines("a\nc", "a\nb\nc");
    expect(texts(lines, "added")).toEqual(["b"]);
    expect(texts(lines, "removed")).toEqual([]);
    expect(texts(lines, "unchanged")).toEqual(["a", "c"]);
  });

  it("detects a deleted line", () => {
    const lines = diffLines("a\nb\nc", "a\nc");
    expect(texts(lines, "removed")).toEqual(["b"]);
    expect(texts(lines, "added")).toEqual([]);
  });

  it("reports a modified line as one removal plus one addition", () => {
    const lines = diffLines("a\nb\nc", "a\nB\nc");
    expect(texts(lines, "removed")).toEqual(["b"]);
    expect(texts(lines, "added")).toEqual(["B"]);
    expect(diffStat(lines)).toEqual({ added: 1, removed: 1 });
  });

  it("handles going from empty to content and back", () => {
    expect(diffStat(diffLines("", "a\nb"))).toEqual({ added: 2, removed: 0 });
    expect(diffStat(diffLines("a\nb", ""))).toEqual({ added: 0, removed: 2 });
  });

  it("ignores a trailing newline rather than reporting a blank line", () => {
    expect(diffStat(diffLines("a\nb\n", "a\nb"))).toEqual({
      added: 0,
      removed: 0,
    });
  });

  it("keeps every line of the new text somewhere in the diff", () => {
    const before = "intro\nold body\nshared footer";
    const after = "intro\nnew body\nextra\nshared footer";
    const lines = diffLines(before, after);
    const reconstructed = lines
      .filter((l) => l.type !== "removed")
      .map((l) => l.text)
      .join("\n");
    expect(reconstructed).toBe(after);
  });
});
