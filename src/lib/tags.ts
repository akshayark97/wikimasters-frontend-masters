/**
 * Pure tag helpers — no DB imports, so the editor (a client component) and the
 * unit tests can use them too.
 */

export const MAX_TAGS_PER_ARTICLE = 8;

export type ParsedTag = {
  /** Display name, e.g. "Server Components" */
  name: string;
  /** URL-safe identity, e.g. "server-components" */
  slug: string;
};

/** Collapse whitespace, keeping the author's casing. */
export function normalizeTagName(value: string): string {
  return value.trim().replace(/\s+/g, " ").slice(0, 32);
}

/** "Café & Résumé!" -> "cafe-resume" */
export function slugifyTag(value: string): string {
  return (
    value
      .toLowerCase()
      // Split accented letters into base + combining mark, then drop the marks,
      // so "é" folds to "e" instead of being stripped as a non-ASCII character.
      .normalize("NFD")
      .replace(/\p{Diacritic}/gu, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
  );
}

/**
 * Turn the editor's comma-separated field into unique tags. Entries that
 * slugify to nothing ("!!!") are dropped, duplicates keep their first
 * spelling, and the list is capped at MAX_TAGS_PER_ARTICLE.
 */
export function parseTagInput(input: string | undefined | null): ParsedTag[] {
  if (!input) return [];

  const bySlug = new Map<string, ParsedTag>();

  for (const raw of input.split(",")) {
    const name = normalizeTagName(raw);
    const slug = slugifyTag(name);
    if (!slug || bySlug.has(slug)) continue;

    bySlug.set(slug, { name, slug });
    if (bySlug.size === MAX_TAGS_PER_ARTICLE) break;
  }

  return [...bySlug.values()];
}

/** Inverse of parseTagInput, for pre-filling the editor. */
export function formatTagInput(tags: { name: string }[]): string {
  return tags.map((tag) => tag.name).join(", ");
}
