import { describe, expect, it } from "vitest";
import { ARTICLE_TEMPLATES, getTemplate } from "@/lib/templates";

describe("article templates", () => {
  it("exposes templates with unique slugs", () => {
    const slugs = ARTICLE_TEMPLATES.map((t) => t.slug);
    expect(slugs.length).toBeGreaterThan(0);
    expect(new Set(slugs).size).toBe(slugs.length);
  });

  it("gives every template a name, description and body", () => {
    for (const template of ARTICLE_TEMPLATES) {
      expect(template.name).not.toBe("");
      expect(template.description).not.toBe("");
      expect(template.content.trim()).not.toBe("");
    }
  });

  it("looks a template up by slug", () => {
    expect(getTemplate("how-to")?.name).toBe("How-to guide");
  });

  it("returns null for an unknown or missing slug", () => {
    expect(getTemplate("nope")).toBeNull();
    expect(getTemplate(undefined)).toBeNull();
  });
});
