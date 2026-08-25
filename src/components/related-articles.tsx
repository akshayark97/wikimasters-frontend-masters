import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import { getRelatedArticles } from "@/lib/data/related";

/** "You might also like", ranked by embedding similarity. */
export default async function RelatedArticles({
  articleId,
}: {
  articleId: number;
}) {
  const related = await getRelatedArticles(articleId);

  if (related.length === 0) return null;

  return (
    <section className="mt-10">
      <h2 className="mb-4 text-xl font-semibold">Related articles</h2>

      <div className="grid gap-4 sm:grid-cols-2">
        {related.map((article) => (
          <Card key={article.id}>
            <CardContent className="pt-6">
              <Link href={`/wiki/${article.id}`}>
                <h3 className="font-medium">{article.title}</h3>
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
