import type { Metadata } from "next";
import SearchBar from "@/components/search/search-bar";
import { WikiCard } from "@/components/ui/wiki-card";
import { searchArticles } from "@/lib/data/search";

export const metadata: Metadata = {
  title: "Search | Wikimasters",
};

interface SearchPageProps {
  searchParams: Promise<{ q?: string }>;
}

export default async function SearchPage({ searchParams }: SearchPageProps) {
  const { q = "" } = await searchParams;
  const results = await searchArticles(q);

  return (
    <main className="max-w-2xl mx-auto mt-10 flex flex-col gap-6 px-4">
      <h1 className="text-3xl font-bold">Search</h1>

      <SearchBar initialQuery={q} />

      {q.trim() && (
        <p className="text-sm text-muted-foreground">
          {results.length} result{results.length === 1 ? "" : "s"} for “{q}”
        </p>
      )}

      {results.map((article) => (
        <WikiCard
          key={article.id}
          title={article.title}
          author={article.author ?? "Unknown"}
          date={article.createdAt}
          summary={article.summary ?? ""}
          href={`/wiki/${article.id}`}
        />
      ))}
    </main>
  );
}
