import Link from "next/link";
import SearchBar from "@/components/search/search-bar";
import { WikiCard } from "@/components/ui/wiki-card";

import { getArticles } from "@/lib/data/articles";
import { getAllTags, getTagsForArticles } from "@/lib/data/tags";

/** Tags shown on the home page before "browse all". */
const FEATURED_TAG_COUNT = 12;

export default async function Home() {
  const articles = await getArticles();
  const [tagsByArticle, allTags] = await Promise.all([
    getTagsForArticles(articles.map((article) => article.id)),
    getAllTags(),
  ]);

  return (
    <div>
      <main className="max-w-2xl mx-auto mt-10 flex flex-col gap-6">
        <SearchBar />

        {allTags.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            {allTags.slice(0, FEATURED_TAG_COUNT).map((tag) => (
              <Link
                key={tag.slug}
                href={`/tags/${tag.slug}`}
                className="rounded-full border px-3 py-1 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                {tag.name}
              </Link>
            ))}
            <Link
              href="/tags"
              className="text-xs text-blue-600 hover:underline"
            >
              All tags →
            </Link>
          </div>
        )}

        {articles.map(({ title, id, createdAt, author, summary }) => (
          <WikiCard
            title={title}
            author={author ? author : "Unknown"}
            date={createdAt}
            summary={summary ?? ""}
            href={`/wiki/${id}`}
            tags={tagsByArticle.get(id) ?? []}
            key={id}
          />
        ))}
      </main>
    </div>
  );
}
