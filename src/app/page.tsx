import { WikiCard } from "@/components/ui/wiki-card";

import { getArticles } from "@/lib/data/articles";
import { getTagsForArticles } from "@/lib/data/tags";

export default async function Home() {
  const articles = await getArticles();
  const tagsByArticle = await getTagsForArticles(articles.map((a) => a.id));
  return (
    <div>
      <main className="max-w-2xl mx-auto mt-10 flex flex-col gap-6">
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
