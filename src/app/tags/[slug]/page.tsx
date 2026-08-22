import Link from "next/link";
import { notFound } from "next/navigation";
import { WikiCard } from "@/components/ui/wiki-card";
import { getArticlesByTagSlug, getTagBySlug } from "@/lib/data/tags";

interface TagPageProps {
  params: Promise<{ slug: string }>;
}

export default async function TagPage({ params }: TagPageProps) {
  const { slug } = await params;

  const tag = await getTagBySlug(slug);
  if (!tag) notFound();

  const articles = await getArticlesByTagSlug(slug);

  return (
    <main className="max-w-2xl mx-auto mt-10 flex flex-col gap-6 px-4">
      <div>
        <Link href="/tags" className="text-sm text-muted-foreground">
          ← All tags
        </Link>
        <h1 className="mt-2 text-3xl font-bold">{tag.name}</h1>
        <p className="text-muted-foreground">
          {articles.length} article{articles.length === 1 ? "" : "s"} tagged
          with this topic.
        </p>
      </div>

      {articles.map((article) => (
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
