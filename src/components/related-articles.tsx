import { Sparkles, Tags } from "lucide-react";
import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import { getRelatedArticles } from "@/lib/data/related";

interface RelatedArticlesProps {
  articleId: number;
  limit?: number;
}

/**
 * Server component: fetches and renders "you might also like". Rendered inside
 * a Suspense boundary on the article page so the vector query never delays the
 * article itself.
 */
export default async function RelatedArticles({
  articleId,
  limit,
}: RelatedArticlesProps) {
  const { strategy, articles } = await getRelatedArticles(articleId, limit);

  if (articles.length === 0) return null;

  return (
    <section className="mt-10" aria-labelledby="related-articles-heading">
      <div className="mb-4 flex items-center gap-2">
        {strategy === "embedding" ? (
          <Sparkles className="h-4 w-4 text-muted-foreground" />
        ) : (
          <Tags className="h-4 w-4 text-muted-foreground" />
        )}
        <h2 id="related-articles-heading" className="text-xl font-semibold">
          Related articles
        </h2>
        <span className="text-xs text-muted-foreground">
          {strategy === "embedding"
            ? "by meaning"
            : "by shared tags and keywords"}
        </span>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        {articles.map((article) => (
          <Card
            key={article.id}
            className="transition-colors hover:bg-muted/40"
          >
            <CardContent className="pt-6">
              <Link href={`/wiki/${article.id}`} className="block">
                <h3 className="font-medium leading-snug">{article.title}</h3>
                {article.summary && (
                  <p className="mt-2 line-clamp-3 text-sm text-muted-foreground">
                    {article.summary}
                  </p>
                )}
                <p className="mt-3 text-xs text-muted-foreground">
                  By {article.author ?? "Unknown"}
                </p>
              </Link>
            </CardContent>
          </Card>
        ))}
      </div>
    </section>
  );
}
