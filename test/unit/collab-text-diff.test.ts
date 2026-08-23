import { describe, expect, it } from "vitest";
import { fromBase64, toBase64 } from "@/lib/collab/encoding";
import { adjustCursor, diffText } from "@/lib/collab/text-diff";

describe("diffText", () => {
  it("returns null when nothing changed", () => {
    expect(diffText("same", "same")).toBeNull();
  });

  it("describes an insertion at the caret", () => {
    expect(diffText("Hello world", "Hello brave world")).toEqual({
      index: 6,
      remove: 0,
      insert: "brave ",
    });
  });

  it("describes a deletion", () => {
    expect(diffText("Hello brave world", "Hello world")).toEqual({
      index: 6,
      remove: 6,
      insert: "",
    });
  });

  it("describes a replacement, as a paste over a selection would make", () => {
    expect(diffText("Hello world", "Hello there")).toEqual({
      index: 6,
      remove: 5,
      insert: "there",
    });
  });

  it("handles typing into an empty field and clearing it again", () => {
    expect(diffText("", "hi")).toEqual({ index: 0, remove: 0, insert: "hi" });
    expect(diffText("hi", "")).toEqual({ index: 0, remove: 2, insert: "" });
  });

  it("does not count a character as both prefix and suffix", () => {
    // The naive version reports remove:-1 here by walking the suffix back
    // past the prefix it already matched.
    const change = diffText("aa", "aaa");
    expect(change).toEqual({ index: 2, remove: 0, insert: "a" });
  });

  it("survives a round trip through the text it describes", () => {
    const before = "## Steps\n\n1. First\n2. Second\n";
    const after = "## Steps\n\n1. First\n1b. Inserted\n2. Second\n";
    const change = diffText(before, after);
    if (!change) throw new Error("expected a change");

    const rebuilt =
      before.slice(0, change.index) +
      change.insert +
      before.slice(change.index + change.remove);
    expect(rebuilt).toBe(after);
  });
});

describe("adjustCursor", () => {
  const change = { index: 5, remove: 3, insert: "abcdef" };

  it("leaves a caret before the change alone", () => {
    expect(adjustCursor(2, change)).toBe(2);
    expect(adjustCursor(5, change)).toBe(5);
  });

  it("shifts a caret after the change by the net length", () => {
    // Removed 3, inserted 6 — everything downstream moves right by 3.
    expect(adjustCursor(8, change)).toBe(11);
    expect(adjustCursor(20, change)).toBe(23);
  });

  it("moves a caret inside the replaced span to the end of the new text", () => {
    expect(adjustCursor(6, change)).toBe(11);
  });

  it("keeps a caret put when someone else types further down the document", () => {
    const later = { index: 100, remove: 0, insert: "typing down here" };
    expect(adjustCursor(10, later)).toBe(10);
  });
});

describe("base64 encoding", () => {
  it("round-trips binary that isn't valid text", () => {
    const bytes = new Uint8Array([0, 1, 250, 255, 128, 66, 0]);
    expect(Array.from(fromBase64(toBase64(bytes)))).toEqual(Array.from(bytes));
  });

  it("round-trips a payload larger than one chunk", () => {
    const bytes = new Uint8Array(0x8000 * 2 + 17).map((_, i) => i % 256);
    expect(fromBase64(toBase64(bytes))).toEqual(bytes);
  });
});
