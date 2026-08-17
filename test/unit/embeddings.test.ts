import { describe, expect, it } from "vitest";
import {
  buildEmbeddingInput,
  embeddingsEnabled,
  generateArticleEmbedding,
} from "@/ai/embeddings";

describe("buildEmbeddingInput", () => {
  it("leads with the title and tags so they survive truncation", () => {
    const input = buildEmbeddingInput({
      title: "Caching in Next.js",
      content: "Body text",
      summary: "A summary",
      tags: ["Caching", "Next.js"],
    });

    expect(input.startsWith("Caching in Next.js")).toBe(true);
    expect(input).toContain("Tags: Caching, Next.js");
    expect(input).toContain("A summary");
    expect(input).toContain("Body text");
  });

  it("omits optional sections when absent", () => {
    const input = buildEmbeddingInput({ title: "Title", content: "Body" });
    expect(input).toBe("Title\n\nBody");
  });

  it("truncates very long articles", () => {
    const input = buildEmbeddingInput({
      title: "Title",
      content: "x".repeat(20000),
    });
    expect(input.length).toBeLessThanOrEqual(8000);
  });
});

describe("embeddingsEnabled", () => {
  it("is off under test so no model calls are made from the suite", () => {
    expect(embeddingsEnabled()).toBe(false);
  });
});

describe("generateArticleEmbedding", () => {
  it("returns null rather than throwing when embeddings are unavailable", async () => {
    await expect(
      generateArticleEmbedding({ title: "Title", content: "Body" }),
    ).resolves.toBeNull();
  });
});
