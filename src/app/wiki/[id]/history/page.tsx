import Link from "next/link";
import { notFound } from "next/navigation";
import RevertButton from "@/components/revisions/revert-button";
import { getArticleById } from "@/lib/data/articles";
import { getRevisions } from "@/lib/data/revisions";
import { diffLines, diffStat } from "@/lib/diff";
import { stackServerApp } from "@/stack/server";

interface HistoryPageProps {
  params: Promise<{ id: string }>;
}

/**
 * Revision history. Each stored revision is the article *before* one edit, so
 * pairing each with whatever came after it (the next revision, or the current
 * article for the newest) gives the change that edit made.
 */
export default async function HistoryPage({ params }: HistoryPageProps) {
  const { id } = await params;
  if (Number.isNaN(Number(id))) notFound();

  const article = await getArticleById(+id);
  if (!article) notFound();

  // Restoring is an edit, so it needs the same sign-in that editing does.
  const [revisions, user] = await Promise.all([
    getRevisions(+id),
    stackServerApp.getUser(),
  ]);

  // versions[0] is current, then progressively older.
  const versions = [
    { title: article.title, content: article.content },
    ...revisions.map((r) => ({ title: r.title, content: r.content })),
  ];

  return (
    <main className="container mx-auto max-w-4xl px-4 py-10">
      <Link
        href={`/wiki/${id}`}
        className="text-sm text-muted-foreground hover:underline"
      >
        ← Back to article
      </Link>

      <h1 className="mt-2 text-3xl font-bold">History</h1>
      <p className="text-muted-foreground">{article.title}</p>

      {revisions.length === 0 ? (
        <p className="mt-8 text-sm text-muted-foreground">
          No edits yet — this article is still on its first version.
        </p>
      ) : (
        <ol className="mt-8 flex flex-col gap-8">
          {revisions.map((revision, index) => {
            // The version this edit produced.
            const after = versions[index];
            const lines = diffLines(revision.content, after.content);
            const stat = diffStat(lines);
            const changed = lines.filter((l) => l.type !== "unchanged");
            const label =
              index === 0 ? "Latest edit" : `Edit ${revisions.length - index}`;

            return (
              <li key={revision.id}>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="text-sm font-medium">
                    {label}
                    {revision.author && (
                      <span className="ml-2 font-normal text-muted-foreground">
                        by {revision.author}
                      </span>
                    )}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    <span className="text-emerald-600 dark:text-emerald-400">
                      +{stat.added}
                    </span>{" "}
                    <span className="text-red-600 dark:text-red-400">
                      −{stat.removed}
                    </span>{" "}
                    · {new Date(revision.createdAt).toLocaleString()}
                  </p>
                </div>

                {user && (
                  <div className="mt-1">
                    <RevertButton
                      articleId={article.id}
                      revisionId={revision.id}
                      label={label}
                    />
                  </div>
                )}

                {revision.title !== after.title && (
                  <p className="mt-2 text-xs text-muted-foreground">
                    Title: <s>{revision.title}</s> → {after.title}
                  </p>
                )}

                {changed.length === 0 ? (
                  <p className="mt-2 text-xs text-muted-foreground">
                    No changes to the body.
                  </p>
                ) : (
                  <pre className="mt-2 overflow-x-auto rounded-md border bg-muted/30 p-3 text-xs leading-relaxed">
                    <code>
                      {lines.map((line, i) => (
                        <span
                          key={`${revision.id}-${i}`}
                          className={
                            line.type === "added"
                              ? "block bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                              : line.type === "removed"
                                ? "block bg-red-500/10 text-red-700 dark:text-red-400"
                                : "block text-muted-foreground"
                          }
                        >
                          {line.type === "added"
                            ? "+ "
                            : line.type === "removed"
                              ? "− "
                              : "  "}
                          {line.text || " "}
                        </span>
                      ))}
                    </code>
                  </pre>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </main>
  );
}
