/**
 * Search, tags and related-articles all depend on schema added by the
 * `0002`–`0004` migrations. Until those are applied the tables/columns simply
 * don't exist, and a raw failure would take down pages that worked before.
 *
 * These helpers turn "schema not migrated yet" into an empty result plus a
 * one-time hint, so the feature stays dormant instead of breaking the app.
 * Any other database error is re-thrown untouched.
 */

/** undefined_table, undefined_column, undefined_object (e.g. the vector type). */
const MISSING_SCHEMA_CODES = new Set(["42P01", "42703", "42704"]);

const MISSING_SCHEMA_PATTERNS = [
  /relation ".+" does not exist/i,
  /column .+ does not exist/i,
  /type "vector" does not exist/i,
];

const warned = new Set<string>();

export function isMissingSchemaError(error: unknown): boolean {
  let current: unknown = error;

  // Drizzle wraps driver errors, so walk the cause chain.
  for (let depth = 0; current && depth < 5; depth += 1) {
    const candidate = current as {
      code?: unknown;
      message?: unknown;
      cause?: unknown;
    };

    if (
      typeof candidate.code === "string" &&
      MISSING_SCHEMA_CODES.has(candidate.code)
    ) {
      return true;
    }
    if (
      typeof candidate.message === "string" &&
      MISSING_SCHEMA_PATTERNS.some((pattern) =>
        pattern.test(candidate.message as string),
      )
    ) {
      return true;
    }

    current = candidate.cause;
  }

  return false;
}

/**
 * Run a query that needs the discovery schema, falling back to `fallback` when
 * the migration hasn't been applied yet.
 */
export async function withDiscoverySchema<T>(
  label: string,
  fallback: T,
  run: () => Promise<T>,
): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (!isMissingSchemaError(error)) throw error;

    if (!warned.has(label)) {
      warned.add(label);
      console.warn(
        `⚠️ ${label}: search/tags schema is missing. Run \`npm run db:migrate\` to enable search & discovery.`,
      );
    }
    return fallback;
  }
}
