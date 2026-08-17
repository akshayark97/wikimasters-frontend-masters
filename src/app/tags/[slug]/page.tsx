import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import SearchBar from "@/components/search/search-bar";
import { WikiCard } from "@/components/ui/wiki-card";
import { getArticlesByTagSlug, getTagBySlug } from "@/lib/data/tags";

interface TagPageProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({
  params,
}: TagPageProps): Promise<Metadata> {
  const { slug } = await params;
  const tag = await getTagBySlug(slug);

  return {
    title: tag ? `${tag.name} | Wikimasters` : "Tag | Wikimasters",
    description: tag
      ? `Articles tagged “${tag.name}”`
      : "Browse articles by tag",
  };
}

export default async function TagPage({ params }: TagPageProps) {
  const { slug } = await params;

  const tag = await getTagBySlug(slug);
  if (!tag) notFound();

  const articles = await getArticlesByTagSlug(slug);

  return (
    <main className="container mx-auto max-w-2xl px-4 py-10">
      <nav className="mb-6 text-sm text-muted-foreground">
        <Link href="/tags" className="hover:text-foreground">
          All tags
        </Link>
      </nav>

      <h1 className="mb-2 text-3xl font-bold">{tag.name}</h1>
      <p className="mb-6 text-muted-foreground">
        {articles.length} article{articles.length === 1 ? "" : "s"} tagged with
        this topic.
      </p>

      <SearchBar tag={tag.slug} className="mb-8" />

      <div className="flex flex-col gap-6">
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
      </div>
    </main>
  );
}
