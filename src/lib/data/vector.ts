/**
 * pgvector accepts a bracketed literal ("[0.1,0.2,...]") which we bind as a
 * normal text parameter and cast with `::vector` at the call site. Keeping the
 * conversion here means the query builders never hand-roll it.
 */
export function toVectorLiteral(embedding: number[]): string {
  return `[${embedding.join(",")}]`;
}

/**
 * Cosine similarity below this is treated as "not actually related" — pgvector
 * will happily return the least-bad match otherwise.
 */
export const MIN_SIMILARITY = 0.2;
