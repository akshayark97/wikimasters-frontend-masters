import type { Metadata } from "next";
import Link from "next/link";
import SearchBar from "@/components/search/search-bar";
import { SearchSnippet } from "@/components/search/search-snippet";
import { TagChips } from "@/components/tags/tag-chips";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { type SearchStrategy, searchArticles } from "@/lib/data/search";
import { getAllTags, getTagBySlug } from "@/lib/data/tags";

export const metadata: Metadata = {
  title: "Search | Wikimasters",
  description: "Search across every Wikimasters article",
};

interface SearchPageProps {
  searchParams: Promise<{ q?: string; tag?: string }>;
}

const STRATEGY_LABEL: Record<SearchStrategy, string> = {
  fulltext: "Full-text matches",
  title: "Partial title matches",
  semantic: "Similar in meaning",
};

export default async function SearchPage({ searchParams }: SearchPageProps) {
  const { q = "", tag = "" } = await searchParams;
  const tagSlug = tag.trim() || null;

  const [{ results, strategy }, allTags, activeTag] = await Promise.all([
    searchArticles(q, { tag: tagSlug }),
    getAllTags(),
    tagSlug ? getTagBySlug(tagSlug) : Promise.resolve(null),
  ]);

  const hasQuery = q.trim().length > 0;

  return (
    <main className="container mx-auto max-w-3xl px-4 py-10">
      <h1 className="mb-6 text-3xl font-bold">Search</h1>

      <SearchBar initialQuery={q} tag={tagSlug} autoFocus className="mb-6" />

      {allTags.length > 0 && (
        <div className="mb-8">
          <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Filter by tag
          </p>
          <TagChips tags={allTags} activeSlug={tagSlug} />
          {activeTag && (
            <p className="mt-3 text-sm text-muted-foreground">
              Filtering by <strong>{activeTag.name}</strong>.{" "}
              <Link
                href={`/search?q=${encodeURIComponent(q)}`}
                className="text-blue-600 hover:underline"
              >
                Clear filter
              </Link>
            </p>
          )}
        </div>
      )}

      {!hasQuery && (
        <p className="text-muted-foreground">
          Type a query above to search titles, summaries and article bodies.
        </p>
      )}

      {hasQuery && results.length === 0 && (
        <div className="rounded-lg border border-dashed p-8 text-center">
          <p className="font-medium">No articles matched “{q}”.</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Try fewer words, or browse{" "}
            <Link href="/tags" className="text-blue-600 hover:underline">
              all tags
            </Link>
            .
          </p>
        </div>
      )}

      {hasQuery && results.length > 0 && (
        <>
          <div className="mb-4 flex items-center gap-3">
            <p className="text-sm text-muted-foreground">
              {results.length} result{results.length === 1 ? "" : "s"} for “{q}”
            </p>
            {strategy && (
              <Badge variant="outline">{STRATEGY_LABEL[strategy]}</Badge>
            )}
          </div>

          <ul className="flex flex-col gap-4">
            {results.map((result) => (
              <li key={result.id}>
                <Card>
                  <CardHeader className="pb-2">
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                      <span>{result.author ?? "Unknown"}</span>
                      <span>•</span>
                      <span>{result.createdAt}</span>
                    </div>
                    <CardTitle className="text-lg">
                      <Link
                        href={`/wiki/${result.id}`}
                        className="hover:underline"
                      >
                        {result.title}
                      </Link>
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <SearchSnippet snippet={result.snippet} />
                  </CardContent>
                </Card>
              </li>
            ))}
          </ul>
        </>
      )}
    </main>
  );
}
