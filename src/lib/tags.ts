/**
 * Pure tag helpers. No DB or server-only imports so these can be used from
 * client components (the editor) and unit tests alike.
 */

export const MAX_TAGS_PER_ARTICLE = 8;
export const MAX_TAG_NAME_LENGTH = 32;

export type ParsedTag = {
  /** Display name, e.g. "Server Components" */
  name: string;
  /** URL-safe identity, e.g. "server-components" */
  slug: string;
};

/** Collapse whitespace and clamp length, keeping the author's casing. */
export function normalizeTagName(value: string): string {
  return value.trim().replace(/\s+/g, " ").slice(0, MAX_TAG_NAME_LENGTH);
}

/** "Server Components!" -> "server-components" */
export function slugifyTag(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/\p{M}/gu, "") // drop combining accents left by NFKD
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, MAX_TAG_NAME_LENGTH)
    .replace(/-+$/g, "");
}

/**
 * Parse the comma-separated tag field from the editor into unique tags.
 * Entries that slugify to nothing (e.g. "!!!") are dropped, duplicates keep
 * their first spelling, and the list is capped at MAX_TAGS_PER_ARTICLE.
 */
export function parseTagInput(input: string | undefined | null): ParsedTag[] {
  if (!input) return [];

  const seen = new Set<string>();
  const parsed: ParsedTag[] = [];

  for (const raw of input.split(",")) {
    const name = normalizeTagName(raw);
    const slug = slugifyTag(name);
    if (!slug || seen.has(slug)) continue;

    seen.add(slug);
    parsed.push({ name, slug });
    if (parsed.length === MAX_TAGS_PER_ARTICLE) break;
  }

  return parsed;
}

/** Inverse of parseTagInput, for pre-filling the editor. */
export function formatTagInput(tags: { name: string }[]): string {
  return tags.map((tag) => tag.name).join(", ");
}
