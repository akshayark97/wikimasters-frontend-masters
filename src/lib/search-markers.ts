/**
 * Delimiters Postgres' ts_headline wraps around matched words. Kept in their
 * own dependency-free module so client components and tests can import them
 * without pulling in the database layer.
 */
export const SEARCH_HIGHLIGHT_START = "[[hl]]";
export const SEARCH_HIGHLIGHT_END = "[[/hl]]";

export type SearchSegment = { text: string; highlighted: boolean };

/** "a [[hl]]b[[/hl]] c" -> [{a}, {b, highlighted}, { c}] */
export function splitHighlights(snippet: string): SearchSegment[] {
  const segments: SearchSegment[] = [];
  let rest = snippet;

  while (rest.length > 0) {
    const start = rest.indexOf(SEARCH_HIGHLIGHT_START);
    if (start === -1) break;

    const end = rest.indexOf(SEARCH_HIGHLIGHT_END, start);
    if (end === -1) break;

    if (start > 0) {
      segments.push({ text: rest.slice(0, start), highlighted: false });
    }
    segments.push({
      text: rest.slice(start + SEARCH_HIGHLIGHT_START.length, end),
      highlighted: true,
    });
    rest = rest.slice(end + SEARCH_HIGHLIGHT_END.length);
  }

  if (rest.length > 0) segments.push({ text: rest, highlighted: false });
  return segments;
}
